import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, LifeTrackDB, setDB, SCHEMA_V1, SCHEMA_VERSION } from '../../src/db/db';
import { collectPayload, createEncryptedBackup, restorePayload, validatePayload } from '../../src/core/backup';
import { decryptBackup, encryptBackup, parseEnvelope, BackupError } from '../../src/core/crypto';

const PASS = 'correct horse battery';
const ITER = 100_000;

beforeEach(async () => {
  setDB(new LifeTrackDB('test-' + Math.random()));
  await db.open();
});

async function seed() {
  await db.accounts.add({ id: 'a', name: 'Bank', type: 'bank', currency: 'USD', openingMinor: 100, order: 0, createdAt: '' });
  await db.transactions.add({ id: 't', type: 'expense', accountId: 'a', amountMinor: 1250, currency: 'USD', date: '2026-12-01', tags: [], createdAt: '', updatedAt: '' });
  await db.habits.add({ id: 'h', name: 'Read', kind: 'check', target: 1, startDate: '2026-12-01', schedules: [{ from: '2026-12-01', schedule: { type: 'days', days: [1] } }], color: '#000', order: 1, createdAt: '' });
  await db.guests.add({ id: 'g', weddingId: 'w', name: 'جميلة', rsvp: {} });
  await db.groceryLists.add({ id: 'l', name: '買い物', kind: 'week', country: 'JP', currency: 'JPY', order: 1, createdAt: '' });
}

describe('encrypted backup', () => {
  it('round-trips into a fresh profile', async () => {
    await seed();
    const { json } = await createEncryptedBackup(PASS, ITER);
    expect(json).not.toContain('Bank');
    expect(json).not.toContain('جميلة');
    setDB(new LifeTrackDB('fresh-' + Math.random()));
    await db.open();
    const v = await validatePayload(await decryptBackup(parseEnvelope(json), PASS));
    await restorePayload(v, 'replace');
    expect(await db.transactions.get('t')).toMatchObject({ amountMinor: 1250 });
    expect((await db.guests.get('g'))?.name).toBe('جميلة');
    expect((await db.groceryLists.get('l'))?.name).toBe('買い物');
  });
  it('rejects a wrong passphrase without touching data', async () => {
    await seed();
    const { json } = await createEncryptedBackup(PASS, ITER);
    await expect(decryptBackup(parseEnvelope(json), 'wrong passphrase!')).rejects.toMatchObject({ code: 'wrong_passphrase_or_corrupt' });
    expect(await db.transactions.count()).toBe(1);
  });
  it('detects tampering and corrupt files', async () => {
    const env = await encryptBackup('{"x":1}', PASS, ITER);
    const tampered = { ...env, createdAt: '2020-01-01T00:00:00Z' };
    await expect(decryptBackup(tampered, PASS)).rejects.toBeInstanceOf(BackupError);
    const flipped = { ...env, ciphertext: env.ciphertext.slice(0, -4) + 'AAAA' };
    await expect(decryptBackup(flipped, PASS)).rejects.toMatchObject({ code: 'wrong_passphrase_or_corrupt' });
    expect(() => parseEnvelope('not json')).toThrow(BackupError);
    expect(() => parseEnvelope('{"format":"other"}')).toThrow(BackupError);
    expect(() => parseEnvelope(JSON.stringify({ ...env, version: 99 }))).toThrow(/unsupported_version/);
    expect(() => parseEnvelope(JSON.stringify({ ...env, kdf: { ...env.kdf, iterations: 10 } }))).toThrow(BackupError);
  });
  it('refuses short passphrases', async () => {
    await expect(encryptBackup('x', 'short')).rejects.toMatchObject({ code: 'weak_passphrase' });
  });
  it('validates records and drops malicious ones', async () => {
    const payload = await collectPayload();
    payload.tables.transactions = [
      { id: 'ok', type: 'expense', accountId: 'a', amountMinor: 5, currency: 'USD', date: '2026-01-01', tags: [] },
      { id: 'bad1', type: 'expense', accountId: 'a', amountMinor: 1.5, currency: 'USD', date: '2026-01-01', tags: [] },
      { id: 'bad2', type: 'expense', accountId: 'a', amountMinor: 5, currency: 'XXXX', date: '2026-01-01', tags: [] },
      { id: 'bad3', type: 'expense', accountId: 'a', amountMinor: 5, currency: 'USD', date: '2026-02-31', tags: [] },
    ];
    const v = await validatePayload(JSON.stringify(payload).replace('"ok"', '"ok","__proto__":{"polluted":true}'));
    expect(v.counts.transactions).toBe(1);
    expect(v.rejected.transactions).toBe(3);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    await expect(validatePayload(JSON.stringify({ ...payload, schemaVersion: 999 }))).rejects.toMatchObject({ code: 'unsupported_version' });
  });
  it('merge skips duplicates and flags a repeated import', async () => {
    await seed();
    const payload = await collectPayload();
    const v = await validatePayload(JSON.stringify(payload));
    await db.transactions.update('t', { note: 'edited locally' });
    const r = await restorePayload(v, 'merge');
    expect(r.written).toBe(0);
    expect((await db.transactions.get('t'))?.note).toBe('edited locally');
    expect((await validatePayload(JSON.stringify(payload))).alreadyImported).toBe(true);
  });
  it('an interrupted restore leaves existing records untouched', async () => {
    await seed();
    const payload = await collectPayload();
    payload.tables.transactions = [{ ...payload.tables.transactions![0]!, id: 'new1' }, { ...payload.tables.transactions![0]!, id: 'new2' }];
    const v = await validatePayload(JSON.stringify(payload));
    await expect(restorePayload(v, 'replace', 3)).rejects.toThrow(/interruption/);
    expect(await db.transactions.get('t')).toBeTruthy();
    expect(await db.transactions.get('new1')).toBeUndefined();
    expect(await db.habits.count()).toBe(1);
  });
});

describe('schema migration', () => {
  it('upgrades a v1 database with legacy habits', async () => {
    const name = 'legacy-' + Math.random();
    const old = new Dexie(name);
    old.version(1).stores(SCHEMA_V1);
    await old.open();
    await old.table('habits').add({ id: 'h', name: 'Old habit', kind: 'check', target: 1, schedule: { type: 'days', days: [1, 3] }, color: '#000', order: 1, createdAt: '2025-05-01T10:00:00Z' });
    await old.table('transactions').add({ id: 't', type: 'income', accountId: 'a', amountMinor: 1, currency: 'USD', date: '2025-05-01', tags: [] });
    old.close();
    const next = new LifeTrackDB(name);
    await next.open();
    const h = await next.habits.get('h');
    expect(h?.schedules).toEqual([{ from: '2025-05-01', schedule: { type: 'days', days: [1, 3] } }]);
    expect(h?.startDate).toBe('2025-05-01');
    expect(await next.transactions.count()).toBe(1);
    expect(next.verno).toBe(SCHEMA_VERSION);
    expect(await next.prices.count()).toBe(0);
  });
  it('restores a v1 backup payload into the v2 schema', async () => {
    const payload = { app: 'lifetrack', schemaVersion: 1, backupId: 'b1', exportedAt: '', tables: { habits: [{ id: 'h', name: 'x', kind: 'check', target: 1, schedule: { type: 'weekly', perWeek: 3 }, createdAt: '2025-01-01T00:00:00Z', order: 1, color: '#000' }] } };
    const v = await validatePayload(JSON.stringify(payload));
    await restorePayload(v, 'merge');
    expect((await db.habits.get('h'))?.schedules[0]?.schedule).toEqual({ type: 'weekly', perWeek: 3 });
  });
});
