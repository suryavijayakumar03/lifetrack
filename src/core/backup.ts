/**
 * Full backup / restore. The payload is validated as untrusted input before anything
 * is written, and restores run inside a single IndexedDB transaction: either every
 * record is written or nothing changes.
 */
import { db, ALL_TABLES, SCHEMA_VERSION } from '../db/db';
import { newId } from './ids';
import { isValidISODate } from './dates';
import { isCurrencyCode } from './money';
import { decryptBackup, encryptBackup, parseEnvelope, BackupError, MAX_BACKUP_BYTES } from './crypto';

export interface BackupPayload {
  app: 'lifetrack';
  schemaVersion: number;
  backupId: string;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export async function collectPayload(): Promise<BackupPayload> {
  const tables: Record<string, Record<string, unknown>[]> = {};
  await db.transaction('r', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) tables[t] = await db.table(t).toArray();
  });
  return { app: 'lifetrack', schemaVersion: SCHEMA_VERSION, backupId: newId(), exportedAt: new Date().toISOString(), tables };
}

export async function createEncryptedBackup(passphrase: string, iterations?: number): Promise<{ json: string; payload: BackupPayload }> {
  const payload = await collectPayload();
  const env = await encryptBackup(JSON.stringify(payload), passphrase, iterations);
  return { json: JSON.stringify(env), payload };
}

const isStr = (v: unknown, max = 2000) => typeof v === 'string' && v.length <= max;
const isOptStr = (v: unknown, max = 2000) => v === undefined || v === null || isStr(v, max);
const isMinor = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v);
const isOptMinor = (v: unknown) => v === undefined || v === null || isMinor(v);
const isOptDate = (v: unknown) => v === undefined || v === null || isValidISODate(v);

type Check = (r: Record<string, unknown>) => boolean;
export const CHECKS: Record<string, Check> = {
  kv: (r) => isStr(r.key, 100),
  modules: (r) => ['habits', 'finance', 'wedding', 'grocery'].includes(r.id as string) && ['inactive', 'active', 'hidden'].includes(r.status as string),
  habits: (r) => isStr(r.name, 200) && (r.kind === 'check' || r.kind === 'numeric') && typeof r.target === 'number' && (Array.isArray(r.schedules) || typeof r.schedule === 'object'),
  habitLogs: (r) => isStr(r.habitId, 100) && isValidISODate(r.date) && typeof r.value === 'number' && Number.isFinite(r.value),
  accounts: (r) => isStr(r.name, 200) && isCurrencyCode(String(r.currency)) && isMinor(r.openingMinor),
  categories: (r) => isStr(r.name, 200) && (r.kind === 'income' || r.kind === 'expense'),
  transactions: (r) => ['income', 'expense', 'transfer'].includes(r.type as string) && isMinor(r.amountMinor) && isOptMinor(r.toAmountMinor) && isCurrencyCode(String(r.currency)) && isValidISODate(r.date) && Array.isArray(r.tags) && isOptStr(r.note) && isOptStr(r.payee),
  budgets: (r) => isMinor(r.amountMinor) && isCurrencyCode(String(r.currency)),
  recurring: (r) => isMinor(r.amountMinor) && isValidISODate(r.startDate) && isOptDate(r.endDate) && Array.isArray(r.skipped),
  fxRates: (r) => isCurrencyCode(String(r.from)) && isCurrencyCode(String(r.to)) && typeof r.rate === 'string' && /^\d+(\.\d+)?$/.test(r.rate) && isValidISODate(r.effectiveDate),
  weddings: (r) => isStr(r.name, 200) && isCurrencyCode(String(r.currency)) && isOptDate(r.date),
  weddingEvents: (r) => isStr(r.name, 200) && isStr(r.weddingId, 100) && isOptDate(r.date),
  timeline: (r) => isStr(r.title, 300) && isStr(r.eventId, 100),
  weddingTasks: (r) => isStr(r.title, 300) && typeof r.done === 'boolean' && isOptDate(r.dueDate),
  households: (r) => isStr(r.name, 200),
  guests: (r) => isStr(r.name, 200) && typeof r.rsvp === 'object' && r.rsvp !== null && !Array.isArray(r.rsvp),
  vendors: (r) => isStr(r.name, 200) && isMinor(r.estimateMinor) && isOptMinor(r.contractMinor) && isOptMinor(r.quoteMinor) && Array.isArray(r.payments) && (r.payments as Record<string, unknown>[]).every((p) => isMinor(p.amountMinor) && isOptDate(p.dueDate) && isOptDate(p.paidDate)),
  groceryLists: (r) => isStr(r.name, 200) && isCurrencyCode(String(r.currency)) && isStr(r.country, 20),
  groceryItems: (r) => isStr(r.name, 300) && typeof r.qty === 'number' && r.qty > 0 && isStr(r.unit, 20) && isOptMinor(r.estMinor) && isOptMinor(r.actualMinor),
  groceryTrips: (r) => isValidISODate(r.date) && isMinor(r.estMinor) && isMinor(r.actualMinor) && Array.isArray(r.items),
  groceryCustom: (r) => isStr(r.name, 200) && Array.isArray(r.aliases),
  prices: (r) => isMinor(r.minor) && isValidISODate(r.date),
  milestones: (r) => isStr(r.title, 200) && isOptDate(r.date) && Array.isArray(r.habitIds) && (r.habitIds as unknown[]).every((x) => isStr(x, 100)) && (r.savings === undefined || r.savings === null || (typeof r.savings === 'object' && isMinor((r.savings as Record<string, unknown>).targetMinor) && isCurrencyCode(String((r.savings as Record<string, unknown>).currency)) && isOptMinor((r.savings as Record<string, unknown>).savedMinor))),
  contacts: (r) => isStr(r.name, 200) && Array.isArray(r.dates) && (r.dates as Record<string, unknown>[]).every((d) => !!d && typeof d === 'object' && Number.isInteger(d.month) && (d.month as number) >= 1 && (d.month as number) <= 12 && Number.isInteger(d.day) && (d.day as number) >= 1 && (d.day as number) <= 31),
  gifts: (r) => isStr(r.contactId, 100) && (r.direction === 'given' || r.direction === 'received') && isMinor(r.amountMinor) && (r.amountMinor as number) >= 0 && isCurrencyCode(String(r.currency)) && isValidISODate(r.date) && isStr(r.occasion, 200),
  partners: (r) => isStr(r.name, 100) && isStr(r.syncedAt, 40) && (r.habits === undefined || Array.isArray(r.habits)),
  customFields: (r) => isStr(r.label, 100) && ['text', 'number', 'date', 'boolean', 'select'].includes(r.type as string),
};

/** Validate untrusted rows for one table: strips prototype keys and drops rows that fail the shape check. */
export function cleanRows(table: string, rows: unknown[]): { ok: Record<string, unknown>[]; bad: number } {
  const check = CHECKS[table];
  if (!check) return { ok: [], bad: rows.length };
  const ok: Record<string, unknown>[] = [];
  let bad = 0;
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      bad++;
      continue;
    }
    const r = JSON.parse(JSON.stringify(raw), (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v)) as Record<string, unknown>;
    const idOk = table === 'kv' ? true : isStr(r.id, 200);
    if (idOk && check(r)) ok.push(r);
    else bad++;
  }
  return { ok, bad };
}

export interface ValidatedBackup {
  payload: BackupPayload;
  counts: Record<string, number>;
  rejected: Record<string, number>;
  alreadyImported: boolean;
}

/** Strip dangerous keys and enforce shape. Throws BackupError('corrupt') on structural problems. */
export async function validatePayload(json: string): Promise<ValidatedBackup> {
  let p: BackupPayload;
  try {
    p = JSON.parse(json);
  } catch {
    throw new BackupError('corrupt');
  }
  if (!p || p.app !== 'lifetrack' || typeof p.schemaVersion !== 'number' || typeof p.tables !== 'object' || !p.tables) throw new BackupError('corrupt');
  if (p.schemaVersion > SCHEMA_VERSION) throw new BackupError('unsupported_version', 'Backup is from a newer version of LifeTrack. Update the app first.');
  const counts: Record<string, number> = {};
  const rejected: Record<string, number> = {};
  const clean: Record<string, Record<string, unknown>[]> = {};
  for (const t of ALL_TABLES) {
    const rows = p.tables[t];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new BackupError('corrupt');
    const { ok, bad } = cleanRows(t, rows);
    if (bad) rejected[t] = bad;
    clean[t] = ok;
    counts[t] = ok.length;
  }
  if (p.schemaVersion < 2) for (const h of clean.habits ?? []) migrateHabitV1(h);
  const imported = ((await db.kv.get('importedBackups'))?.value as string[] | undefined) ?? [];
  return { payload: { ...p, tables: clean }, counts, rejected, alreadyImported: imported.includes(p.backupId) };
}

export function migrateHabitV1(h: Record<string, unknown>): void {
  if (Array.isArray(h.schedules)) return;
  const start = typeof h.startDate === 'string' ? h.startDate : String(h.createdAt ?? '2000-01-01').slice(0, 10);
  h.schedules = [{ from: start, schedule: h.schedule ?? { type: 'days', days: [0, 1, 2, 3, 4, 5, 6] } }];
  h.startDate = start;
  delete h.schedule;
}

export async function readBackupFile(file: File, passphrase: string): Promise<ValidatedBackup> {
  if (file.size > MAX_BACKUP_BYTES) throw new BackupError('too_large');
  const text = await file.text();
  return validatePayload(await decryptBackup(parseEnvelope(text), passphrase));
}

/**
 * Restore atomically.
 * - replace: clear every table, then write the backup.
 * - merge: add records whose IDs do not exist yet; existing records are kept untouched.
 * `failAfter` is a test hook that simulates an interruption mid-restore.
 */
export async function restorePayload(v: ValidatedBackup, mode: 'replace' | 'merge', failAfter?: number): Promise<{ written: number }> {
  let written = 0;
  await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
    if (mode === 'replace') for (const t of ALL_TABLES) await db.table(t).clear();
    for (const t of ALL_TABLES) {
      const rows = v.payload.tables[t] ?? [];
      if (!rows.length) continue;
      const table = db.table(t);
      let toWrite = rows;
      if (mode === 'merge') {
        const keyName = t === 'kv' ? 'key' : 'id';
        const keys = rows.map((r) => r[keyName] as string);
        const existing = await table.bulkGet(keys);
        toWrite = rows.filter((_, i) => !existing[i]);
        if (t === 'kv') toWrite = toWrite.filter((r) => r.key !== 'importedBackups');
      }
      for (const r of toWrite) {
        await table.put(r);
        written++;
        if (failAfter !== undefined && written >= failAfter) throw new Error('simulated interruption');
      }
    }
    const prev = ((await db.kv.get('importedBackups'))?.value as string[] | undefined) ?? [];
    await db.kv.put({ key: 'importedBackups', value: [...new Set([...prev, v.payload.backupId])].slice(-50) });
  });
  return { written };
}

/** Permanently delete every record in the app (used by Settings > Erase all data). */
export async function eraseAll(): Promise<void> {
  await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) await db.table(t).clear();
  });
}
