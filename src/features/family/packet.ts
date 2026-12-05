/**
 * Family mode: two people share one "family" by exchanging encrypted sync packets —
 * as a file or as a sequence of QR codes. There is no server.
 *
 * Packet = JSON → gzip (when CompressionStream exists) → AES-256-GCM via the same
 * PBKDF2 + AES-GCM envelope as encrypted backups (src/core/crypto.ts), keyed by a
 * family passphrase both people know. The passphrase is never stored.
 *
 * Shared: grocery lists + items, wedding plans + vendors (the wedding budget), and —
 * only if the sender switches it on — a read-only snapshot of their habits.
 * Merge rule: records are matched by ID and the incoming copy wins. Deletions are not
 * propagated (a deleted list comes back if the other person still has it).
 */
import { db } from '../../db/db';
import { cleanRows } from '../../core/backup';
import { b64decode, b64encode, BackupError, decryptBackup, encryptBackup, parseEnvelope, DEFAULT_ITERATIONS } from '../../core/crypto';
import { addDays, isValidISODate, type ISODate } from '../../core/dates';
import { newId, nowISO } from '../../core/ids';
import { cleanText } from '../../core/text';
import type { Habit, HabitLog, Partner, PartnerHabit } from '../../db/types';
import { completionRate, computeStreak, toLogMap } from '../../modules/habits/domain';

export const FAMILY_APP = 'lifetrack-family';
export const FAMILY_VERSION = 1;
export const FAMILY_TABLES = ['groceryLists', 'groceryItems', 'weddings', 'vendors'] as const;
type SharedTable = (typeof FAMILY_TABLES)[number];

export interface FamilySettings {
  memberId: string;
  name: string;
  shareGroceries: boolean;
  shareWedding: boolean;
  shareHabits: boolean;
  showPartnerHabits: boolean;
  lastSentAt?: string;
  lastReceivedAt?: string;
}

export interface FamilyPacket {
  app: typeof FAMILY_APP;
  v: number;
  member: { id: string; name: string };
  createdAt: string;
  tables: Partial<Record<SharedTable, Record<string, unknown>[]>>;
  habits?: PartnerHabit[];
}

export class FamilyError extends Error {
  constructor(public code: 'not_packet' | 'own_packet' | 'incomplete' | 'newer_version' | 'mixed_parts') {
    super(code);
  }
}

export async function getFamilySettings(): Promise<FamilySettings> {
  const v = (await db.kv.get('family'))?.value as Partial<FamilySettings> | undefined;
  return { memberId: v?.memberId ?? '', name: v?.name ?? '', shareGroceries: v?.shareGroceries ?? true, shareWedding: v?.shareWedding ?? true, shareHabits: v?.shareHabits ?? false, showPartnerHabits: v?.showPartnerHabits ?? true, lastSentAt: v?.lastSentAt, lastReceivedAt: v?.lastReceivedAt };
}

export async function saveFamilySettings(patch: Partial<FamilySettings>): Promise<FamilySettings> {
  return db.transaction('rw', db.kv, async () => {
    const cur = await getFamilySettings();
    const next = { ...cur, ...patch, memberId: cur.memberId || patch.memberId || newId() };
    await db.kv.put({ key: 'family', value: next });
    return next;
  });
}

/** Read-only habit summary for the other person: names, streaks and the last 14 days. */
export function habitSnapshot(habits: Habit[], logs: HabitLog[], today: ISODate, weekStart: number): PartnerHabit[] {
  const by = new Map<string, HabitLog[]>();
  for (const l of logs) by.set(l.habitId, [...(by.get(l.habitId) ?? []), l]);
  return habits
    .filter((h) => !h.archivedAt)
    .map((h) => {
      const map = toLogMap(by.get(h.id) ?? []);
      const recent: Record<string, number> = {};
      for (let i = 0; i < 14; i++) {
        const d = addDays(today, -i);
        const v = map.get(d);
        if (v !== undefined) recent[d] = v;
      }
      return { name: h.name, emoji: h.emoji, color: h.color, kind: h.kind, target: h.target, unit: h.unit, streak: computeStreak(h, map, today, weekStart).current, rate30: Math.round(completionRate(h, map, today, 30) * 100) / 100, recent };
    });
}

export async function buildPacket(today: ISODate, weekStart: number): Promise<FamilyPacket> {
  const s = await saveFamilySettings({});
  const tables: FamilyPacket['tables'] = {};
  if (s.shareGroceries) {
    const lists = (await db.groceryLists.toArray()).filter((l) => !l.archivedAt);
    const ids = new Set(lists.map((l) => l.id));
    tables.groceryLists = lists as unknown as Record<string, unknown>[];
    tables.groceryItems = (await db.groceryItems.toArray()).filter((i) => ids.has(i.listId)) as unknown as Record<string, unknown>[];
  }
  if (s.shareWedding) {
    tables.weddings = (await db.weddings.toArray()) as unknown as Record<string, unknown>[];
    tables.vendors = (await db.vendors.toArray()) as unknown as Record<string, unknown>[];
  }
  const packet: FamilyPacket = { app: FAMILY_APP, v: FAMILY_VERSION, member: { id: s.memberId, name: s.name || 'Family member' }, createdAt: nowISO(), tables };
  if (s.shareHabits) packet.habits = habitSnapshot(await db.habits.toArray(), await db.habitLogs.toArray(), today, weekStart);
  return packet;
}

// ---------- compression ----------

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const src = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });
  const reader = src.pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    // Cap output so a hostile packet cannot exhaust memory (zip bomb).
    if (total > 20 * 1024 * 1024) {
      await reader.cancel();
      throw new FamilyError('not_packet');
    }
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** "z:" + base64(gzip(json)) when the browser can compress, else "j:" + json. */
export async function packText(json: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') return 'j:' + json;
  return 'z:' + b64encode(await pipe(new TextEncoder().encode(json), new CompressionStream('gzip')));
}

export async function unpackText(s: string): Promise<string> {
  if (s.startsWith('j:')) return s.slice(2);
  if (!s.startsWith('z:') || typeof DecompressionStream === 'undefined') throw new FamilyError('not_packet');
  let bytes: Uint8Array;
  try {
    bytes = await pipe(b64decode(s.slice(2)), new DecompressionStream('gzip'));
  } catch (e) {
    if (e instanceof FamilyError) throw e;
    throw new FamilyError('not_packet');
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** Encrypted packet as the text that goes into a file or QR codes. */
export async function encodePacket(p: FamilyPacket, passphrase: string, iterations = DEFAULT_ITERATIONS): Promise<string> {
  const env = await encryptBackup(await packText(JSON.stringify(p)), passphrase, iterations);
  return JSON.stringify(env);
}

// ---------- QR chunking ----------

/** Characters of payload per QR code. ~800 base64 chars keeps codes scannable from a phone screen. */
export const QR_CHUNK = 800;
const QR_PREFIX = 'LTF1';

/** Split text into "LTF1|<set>|<index>|<total>|<data>" parts (1-based index). */
export function splitForQR(text: string, size = QR_CHUNK, setId = newId().slice(0, 8)): string[] {
  const data = b64encode(new TextEncoder().encode(text));
  const total = Math.max(1, Math.ceil(data.length / size));
  return Array.from({ length: total }, (_, i) => `${QR_PREFIX}|${setId}|${i + 1}|${total}|${data.slice(i * size, (i + 1) * size)}`);
}

export interface QRPart {
  set: string;
  index: number;
  total: number;
  data: string;
}

export function parseQRPart(s: string): QRPart | null {
  const m = /^LTF1\|([A-Za-z0-9-]{1,40})\|(\d{1,4})\|(\d{1,4})\|([A-Za-z0-9+/=]*)$/.exec(s.trim());
  if (!m) return null;
  const index = Number(m[2]);
  const total = Number(m[3]);
  if (index < 1 || total < 1 || index > total || total > 500) return null;
  return { set: m[1]!, index, total, data: m[4]! };
}

/** Collects scanned parts; `text` is set once every part of one set is present. */
export class QRCollector {
  parts = new Map<number, string>();
  set?: string;
  total = 0;
  add(raw: string): { accepted: boolean; done: boolean } {
    const p = parseQRPart(raw);
    if (!p) return { accepted: false, done: this.done };
    if (this.set && p.set !== this.set) {
      // A new set started: the sender regenerated the packet. Start over with it.
      this.parts.clear();
    }
    this.set = p.set;
    this.total = p.total;
    const isNew = !this.parts.has(p.index);
    this.parts.set(p.index, p.data);
    return { accepted: isNew, done: this.done };
  }
  get done(): boolean {
    return this.total > 0 && this.parts.size === this.total;
  }
  get missing(): number[] {
    return Array.from({ length: this.total }, (_, i) => i + 1).filter((i) => !this.parts.has(i));
  }
  text(): string {
    if (!this.done) throw new FamilyError('incomplete');
    const data = Array.from({ length: this.total }, (_, i) => this.parts.get(i + 1)!).join('');
    return new TextDecoder('utf-8', { fatal: true }).decode(b64decode(data));
  }
}

// ---------- receive ----------

function sanitizeHabits(v: unknown): PartnerHabit[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.slice(0, 200).flatMap((h): PartnerHabit[] => {
    if (!h || typeof h !== 'object') return [];
    const r = h as Record<string, unknown>;
    if (typeof r.name !== 'string' || (r.kind !== 'check' && r.kind !== 'numeric')) return [];
    const recent: Record<string, number> = {};
    if (r.recent && typeof r.recent === 'object')
      for (const [d, n] of Object.entries(r.recent as Record<string, unknown>).slice(0, 31)) if (isValidISODate(d) && typeof n === 'number' && Number.isFinite(n)) recent[d] = n;
    const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    return [{
      name: cleanText(r.name, 200), emoji: typeof r.emoji === 'string' ? cleanText(r.emoji, 8) : undefined,
      color: typeof r.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : '#3b82f6',
      kind: r.kind, target: num(r.target, 1), unit: typeof r.unit === 'string' ? cleanText(r.unit, 30) : undefined,
      streak: Math.max(0, Math.floor(num(r.streak))), rate30: Math.min(1, Math.max(0, num(r.rate30))), recent,
    }];
  });
}

export interface ReceivedPacket {
  packet: FamilyPacket;
  counts: Record<string, number>;
  rejected: number;
}

/** Decrypt and validate an incoming packet. Nothing is written. */
export async function decodePacket(text: string, passphrase: string): Promise<ReceivedPacket> {
  const env = parseEnvelope(text);
  const inner = await unpackText(await decryptBackup(env, passphrase));
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(inner);
  } catch {
    throw new FamilyError('not_packet');
  }
  if (!raw || raw.app !== FAMILY_APP) throw new FamilyError('not_packet');
  if (typeof raw.v !== 'number' || raw.v > FAMILY_VERSION) throw new FamilyError('newer_version');
  const member = raw.member as Record<string, unknown> | undefined;
  if (!member || typeof member.id !== 'string' || member.id.length > 100 || typeof member.name !== 'string') throw new FamilyError('not_packet');
  const own = await getFamilySettings();
  if (own.memberId && own.memberId === member.id) throw new FamilyError('own_packet');
  const tables: FamilyPacket['tables'] = {};
  const counts: Record<string, number> = {};
  let rejected = 0;
  const rawTables = (raw.tables ?? {}) as Record<string, unknown>;
  for (const t of FAMILY_TABLES) {
    const rows = rawTables[t];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new FamilyError('not_packet');
    const { ok, bad } = cleanRows(t, rows);
    tables[t] = ok;
    counts[t] = ok.length;
    rejected += bad;
  }
  const habits = sanitizeHabits(raw.habits);
  if (habits) counts.habits = habits.length;
  return { packet: { app: FAMILY_APP, v: raw.v, member: { id: member.id, name: cleanText(member.name, 60) || 'Family member' }, createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowISO(), tables, habits }, counts, rejected };
}

/** Apply a validated packet atomically: shared records upserted by ID, partner snapshot replaced. */
export async function applyPacket(r: ReceivedPacket): Promise<{ written: number }> {
  let written = 0;
  await db.transaction('rw', [db.groceryLists, db.groceryItems, db.weddings, db.vendors, db.partners, db.kv], async () => {
    for (const t of FAMILY_TABLES) {
      const rows = r.packet.tables[t];
      if (!rows?.length) continue;
      await db.table(t).bulkPut(rows);
      written += rows.length;
    }
    const prev = await db.partners.get(r.packet.member.id);
    const partner: Partner = { id: r.packet.member.id, name: r.packet.member.name, syncedAt: nowISO(), packetCreatedAt: r.packet.createdAt, habits: r.packet.habits };
    if (!prev || prev.packetCreatedAt <= r.packet.createdAt) await db.partners.put(partner);
    const v = (await db.kv.get('family'))?.value as Partial<FamilySettings> | undefined;
    await db.kv.put({ key: 'family', value: { ...(v ?? {}), memberId: v?.memberId || newId(), lastReceivedAt: nowISO() } });
  });
  return { written };
}

export function familyErrorKey(e: unknown): string {
  if (e instanceof FamilyError) return `family.err.${e.code}`;
  if (e instanceof BackupError) return e.code === 'wrong_passphrase_or_corrupt' ? 'family.err.passphrase' : e.code === 'weak_passphrase' ? 'backup.err.weak_passphrase' : 'family.err.not_packet';
  return 'backup.err.unknown';
}
