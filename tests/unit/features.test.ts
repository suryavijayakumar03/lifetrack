import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import jsQR from 'jsqr';
import { db, LifeTrackDB, setDB, SCHEMA_V2, SCHEMA_VERSION } from '../../src/db/db';
import { collectPayload, validatePayload } from '../../src/core/backup';
import type { Budget, Contact, Gift, GroceryItem, GroceryList, Milestone, Transaction } from '../../src/db/types';
import { spendingPace, PACE_MIN_DAYS } from '../../src/modules/finance/domain';
import { nextOccurrence, reciprocity, roundGift, suggestGift, upcomingEvents } from '../../src/features/shagun/domain';
import { buildTimeline, nextMilestone, savingsProgress } from '../../src/features/timeline/domain';
import { comparePrice, completeTrip, monthOverMonth, previousPrice, priceHistory, recordPrice } from '../../src/modules/grocery/repo';
import { applyPacket, buildPacket, decodePacket, encodePacket, FamilyError, packText, QRCollector, saveFamilySettings, splitForQR, unpackText, parseQRPart } from '../../src/features/family/packet';
import { qrMatrix, qrPixels } from '../../src/features/family/qrcodes';

const freshDB = async () => {
  setDB(new LifeTrackDB('test-' + Math.random()));
  await db.open();
};
beforeEach(freshDB);

const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(36), type: 'expense', accountId: 'a', amountMinor: 0, currency: 'INR', date: '2026-11-01', tags: [], createdAt: '', updatedAt: '', ...p });

describe('schema v3', () => {
  it('upgrades a v2 database without touching existing records', async () => {
    const name = 'upgrade-' + Math.random();
    const old = new Dexie(name);
    old.version(2).stores(SCHEMA_V2);
    await old.open();
    await old.table('accounts').add({ id: 'a', name: 'Bank', type: 'bank', currency: 'INR', openingMinor: 5, order: 0, createdAt: '' });
    await old.table('prices').add({ id: 'p', key: 'k', currency: 'INR', minor: 100, qty: 1, unit: 'kg', date: '2026-01-01' });
    old.close();
    const next = new LifeTrackDB(name);
    await next.open();
    expect(next.verno).toBe(SCHEMA_VERSION);
    expect(await next.accounts.get('a')).toMatchObject({ openingMinor: 5 });
    expect((await next.prices.get('p'))?.store).toBeUndefined();
    await next.milestones.add({ id: 'm', title: 'Trip', kind: 'travel', habitIds: [], order: 1, createdAt: '', updatedAt: '' });
    expect(await next.milestones.count()).toBe(1);
    next.close();
  });
  it('backs up and validates the new tables', async () => {
    await db.milestones.add({ id: 'm', title: 'Home', kind: 'home', habitIds: ['h'], savings: { targetMinor: 100, currency: 'USD' }, order: 1, createdAt: '', updatedAt: '' });
    await db.contacts.add({ id: 'c', name: 'Asha', dates: [{ id: 'd', kind: 'birthday', month: 2, day: 29 }], createdAt: '', updatedAt: '' });
    await db.gifts.add({ id: 'g', contactId: 'c', direction: 'given', amountMinor: 50100, currency: 'INR', occasion: 'Wedding', date: '2026-01-01', createdAt: '' });
    const p = await collectPayload();
    p.tables.gifts!.push({ id: 'bad', contactId: 'c', direction: 'stolen', amountMinor: 1, currency: 'INR', occasion: 'x', date: '2026-01-01' });
    p.tables.contacts!.push({ id: 'bad', name: 'X', dates: [{ month: 13, day: 1 }] });
    const v = await validatePayload(JSON.stringify(p));
    expect(v.counts).toMatchObject({ milestones: 1, contacts: 1, gifts: 1 });
    expect(v.rejected).toMatchObject({ gifts: 1, contacts: 1 });
  });
});

describe('smart spending pace', () => {
  const budgets: Budget[] = [{ id: 'food:INR', categoryId: 'food', currency: 'INR', amountMinor: 2_000_000 }];
  it('waits for two weeks of history', () => {
    const txs = [tx({ date: '2026-11-10', categoryId: 'food', amountMinor: 1_900_000 })];
    expect(spendingPace(txs, budgets, '2026-11-18')).toEqual([]);
    expect(PACE_MIN_DAYS).toBe(14);
  });
  it('warns when 65% of the budget is gone with 40% of the month left', () => {
    const txs = [tx({ date: '2026-11-01', categoryId: 'food', amountMinor: 500_000 }), tx({ date: '2026-11-15', categoryId: 'food', amountMinor: 800_000 }), tx({ date: '2026-11-15', categoryId: 'rent', amountMinor: 9_000_000 }), tx({ date: '2026-11-16', type: 'transfer', amountMinor: 9_999_999 })];
    const [p] = spendingPace(txs, budgets, '2026-11-18');
    expect(Math.round(p!.spentRatio * 100)).toBe(65);
    expect(Math.round(p!.remainingRatio * 100)).toBe(40);
    expect(p!.overPace).toBe(true);
    expect(p!.projected).toBe(2_166_667);
    expect(p!.categories.map((c) => c.categoryId)).toEqual(['food']);
  });
  it('does not warn when on pace, and ignores other currencies', () => {
    const txs = [tx({ date: '2026-10-01' }), tx({ date: '2026-11-15', categoryId: 'food', amountMinor: 1_000_000 }), tx({ date: '2026-11-15', categoryId: 'food', currency: 'USD', amountMinor: 1_000_000 })];
    const [p] = spendingPace(txs, budgets, '2026-11-18');
    expect(p!.overPace).toBe(false);
  });
});

describe('shagun network', () => {
  const g = (p: Partial<Gift>): Gift => ({ id: Math.random().toString(36), contactId: 'c', direction: 'given', amountMinor: 0, currency: 'INR', occasion: 'Wedding', date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', ...p });
  it('finds the next occurrence, including 29 February', () => {
    expect(nextOccurrence({ month: 12, day: 10 }, '2026-12-06')).toBe('2026-12-10');
    expect(nextOccurrence({ month: 1, day: 2 }, '2026-12-06')).toBe('2027-01-02');
    expect(nextOccurrence({ month: 2, day: 29 }, '2026-12-06')).toBe('2027-02-28');
    expect(nextOccurrence({ month: 2, day: 29 }, '2027-03-01')).toBe('2028-02-29');
  });
  it('lists upcoming events with age, soonest first', () => {
    const contacts: Contact[] = [
      { id: 'a', name: 'Asha', dates: [{ id: '1', kind: 'birthday', month: 12, day: 12, year: 1990 }], createdAt: '', updatedAt: '' },
      { id: 'b', name: 'Bala', dates: [{ id: '2', kind: 'anniversary', month: 12, day: 6 }, { id: '3', kind: 'birthday', month: 6, day: 1 }], createdAt: '', updatedAt: '' },
    ];
    const ev = upcomingEvents(contacts, '2026-12-06', 7);
    expect(ev.map((e) => [e.contact.name, e.days, e.years])).toEqual([['Bala', 0, undefined], ['Asha', 6, 36]]);
  });
  it('suggests a reciprocal amount with the shagun +1', () => {
    expect(suggestGift([], 'INR').basis).toBe('none');
    expect(suggestGift([g({ amountMinor: 50100 })], 'INR')).toMatchObject({ amountMinor: 50100, basis: 'match', shagunOne: true });
    const hist = [g({ amountMinor: 50100, date: '2025-01-01' }), g({ direction: 'received', amountMinor: 110000, date: '2026-03-01' })];
    expect(suggestGift(hist, 'INR')).toMatchObject({ amountMinor: 110100, basis: 'return' });
    expect(suggestGift([g({ direction: 'received', amountMinor: 4500, currency: 'USD' })], 'USD')).toMatchObject({ amountMinor: 5000, shagunOne: false });
    expect(roundGift(123_400, 'JPY')).toBe(123_500);
    const r = reciprocity(hist, 'INR');
    expect(r).toMatchObject({ given: 50100, received: 110000, balance: 59900, count: 2 });
  });
});

describe('life timeline', () => {
  const m = (p: Partial<Milestone>): Milestone => ({ id: Math.random().toString(36), title: 'x', kind: 'custom', habitIds: [], order: 1, createdAt: '', updatedAt: '', ...p });
  it('tracks savings from a linked account or a manual amount', () => {
    const accounts = new Map([['s', { id: 's', name: 'Savings', type: 'savings' as const, currency: 'USD', openingMinor: 100_000, order: 0, createdAt: '' }]]);
    const txs = [tx({ accountId: 's', type: 'income', currency: 'USD', amountMinor: 50_000 })];
    const viaAccount = savingsProgress(m({ date: '2027-12-06', savings: { targetMinor: 600_000, currency: 'USD', accountId: 's' } }), accounts, txs, '2026-12-06')!;
    expect(viaAccount).toMatchObject({ saved: 150_000, remaining: 450_000, source: 'account', perMonth: 37_500 });
    const manual = savingsProgress(m({ savings: { targetMinor: 1000, currency: 'EUR', savedMinor: 1500 } }), accounts, [], '2026-12-06')!;
    expect(manual).toMatchObject({ ratio: 1, remaining: 0, perMonth: null, source: 'manual' });
  });
  it('merges unlinked weddings and sorts chronologically with undated last', () => {
    const ms = [m({ id: 'a', title: 'Japan', date: '2027-04-01' }), m({ id: 'b', title: 'Someday' }), m({ id: 'c', title: 'Old', date: '2025-01-01', doneAt: 'x' }), m({ id: 'd', title: 'Linked', date: '2027-02-14', weddingId: 'w1' })];
    const weddings = [{ id: 'w1', name: 'Our wedding', date: '2027-02-14', currency: 'INR', createdAt: '' }, { id: 'w2', name: 'Sis wedding', date: '2027-01-10', currency: 'INR', createdAt: '' }];
    const tl = buildTimeline(ms, weddings, '2026-12-06');
    expect(tl.map((e) => e.title)).toEqual(['Old', 'Sis wedding', 'Linked', 'Japan', 'Someday']);
    expect(nextMilestone(tl)?.title).toBe('Sis wedding');
    expect(tl[1]!.daysAway).toBe(35);
  });
});

describe('grocery price memory', () => {
  const list: GroceryList = { id: 'l', name: 'Weekly', kind: 'week', country: 'IN', currency: 'INR', store: 'DMart', order: 1, createdAt: '' };
  const item: GroceryItem = { id: 'i', listId: 'l', name: 'Onions', catalogueId: 'onion', qty: 1, unit: 'kg', category: 'veg', checked: true, actualMinor: 4000, order: 1, createdAt: '' };
  it('records one price per item per day with the store, and compares with the previous one', async () => {
    await db.groceryLists.add(list);
    await db.groceryItems.add(item);
    await recordPrice({ ...item, actualMinor: 3000 }, list, '2026-11-20');
    await recordPrice(item, list, '2026-12-06');
    await recordPrice({ ...item, actualMinor: 4200 }, list, '2026-12-06'); // edit same day → update
    const hist = await priceHistory(item, 'INR');
    expect(hist.map((h) => [h.date, h.minor, h.store])).toEqual([['2026-12-06', 4200, 'DMart'], ['2026-11-20', 3000, 'DMart']]);
    const prev = await previousPrice(item, 'INR', '2026-12-06');
    expect(prev?.minor).toBe(3000);
    expect(comparePrice(4200, 1, 'kg', prev!)).toMatchObject({ up: true, comparedPerUnit: false });
    // completing the trip the same day does not duplicate the record
    await db.groceryItems.update('i', { actualMinor: 4200 });
    await completeTrip('l', '2026-12-06');
    expect(await db.prices.count()).toBe(2);
  });
  it('compares per unit across pack sizes and refuses incompatible units', () => {
    expect(comparePrice(12000, 1, 'kg', { minor: 5000, qty: 500, unit: 'g' })).toMatchObject({ previousComparable: 10000, up: true, comparedPerUnit: true });
    expect(comparePrice(9000, 1, 'kg', { minor: 5000, qty: 500, unit: 'g' })!.up).toBe(false);
    expect(comparePrice(100, 1, 'kg', { minor: 50, qty: 2, unit: 'pc' })).toBeNull();
  });
  it('compares this month with last month per currency', () => {
    const rows = monthOverMonth([{ date: '2026-12-02', currency: 'INR', actualMinor: 120_00 }, { date: '2026-11-10', currency: 'INR', actualMinor: 100_00 }, { date: '2026-10-10', currency: 'INR', actualMinor: 999_00 }, { date: '2026-12-01', currency: 'USD', actualMinor: 5_00 }], '2026-12-06');
    expect(rows).toEqual([{ currency: 'INR', thisMonth: 120_00, lastMonth: 100_00, change: 0.2, trips: 1 }, { currency: 'USD', thisMonth: 500, lastMonth: 0, change: null, trips: 1 }]);
  });
});

describe('family mode', () => {
  const PASS = 'family river 2027';
  const ITER = 100_000;
  it('round-trips an encrypted packet into another device and merges shared records', async () => {
    await saveFamilySettings({ name: 'Asha', shareHabits: true });
    await db.groceryLists.add({ id: 'l1', name: 'Weekly', kind: 'week', country: 'IN', currency: 'INR', order: 1, createdAt: '' });
    await db.groceryItems.add({ id: 'i1', listId: 'l1', name: 'Milk', qty: 2, unit: 'l', category: 'dairy', checked: false, order: 1, createdAt: '' });
    await db.weddings.add({ id: 'w', name: 'Ours', currency: 'INR', createdAt: '' });
    await db.vendors.add({ id: 'v', weddingId: 'w', name: 'Caterer', category: 'food', estimateMinor: 100, contracted: false, payments: [] });
    await db.habits.add({ id: 'h', name: 'Walk', kind: 'check', target: 1, startDate: '2026-11-01', schedules: [{ from: '2026-11-01', schedule: { type: 'days', days: [0, 1, 2, 3, 4, 5, 6] } }], color: '#10b981', order: 1, createdAt: '' });
    await db.habitLogs.add({ id: 'h:2026-12-06', habitId: 'h', date: '2026-12-06', value: 1, updatedAt: '' });
    await db.accounts.add({ id: 'secret', name: 'Private bank', type: 'bank', currency: 'INR', openingMinor: 1, order: 0, createdAt: '' });
    const text = await encodePacket(await buildPacket('2026-12-06', 1), PASS, ITER);
    expect(text).not.toContain('Milk');
    expect(text).not.toContain('Private bank');
    await expect(decodePacket(text, PASS)).rejects.toBeInstanceOf(FamilyError); // own packet

    await freshDB();
    await db.groceryItems.add({ id: 'i1', listId: 'l1', name: 'Old milk', qty: 1, unit: 'l', category: 'dairy', checked: false, order: 1, createdAt: '' });
    await db.groceryItems.add({ id: 'mine', listId: 'l1', name: 'Bread', qty: 1, unit: 'pc', category: 'bakery', checked: false, order: 2, createdAt: '' });
    await expect(decodePacket(text, 'wrong passphrase!!')).rejects.toMatchObject({ code: 'wrong_passphrase_or_corrupt' });
    const r = await decodePacket(text, PASS);
    expect(r.packet.member.name).toBe('Asha');
    expect(r.counts).toMatchObject({ groceryLists: 1, groceryItems: 1, weddings: 1, vendors: 1, habits: 1 });
    expect(JSON.stringify(r.packet)).not.toContain('Private bank');
    await applyPacket(r);
    expect((await db.groceryItems.get('i1'))?.name).toBe('Milk');
    expect(await db.groceryItems.get('mine')).toBeTruthy(); // not deleted
    expect(await db.accounts.count()).toBe(0);
    const partner = (await db.partners.toArray())[0]!;
    expect(partner.habits?.[0]).toMatchObject({ name: 'Walk', streak: 1 });
    expect(partner.habits?.[0]?.recent['2026-12-06']).toBe(1);
  });
  it('omits habits unless sharing is switched on', async () => {
    await saveFamilySettings({ name: 'B' });
    const p = await buildPacket('2026-12-06', 1);
    expect(p.habits).toBeUndefined();
  });
  it('compresses and restores text', async () => {
    const s = JSON.stringify({ a: 'x'.repeat(5000) });
    const packed = await packText(s);
    expect(packed.length).toBeLessThan(500);
    expect(await unpackText(packed)).toBe(s);
  });
  it('splits into QR parts, collects them in any order, and real QR codes decode', () => {
    const text = 'é'.repeat(1500) + 'end';
    const parts = splitForQR(text, 800, 'abc');
    expect(parts.length).toBe(Math.ceil(Math.ceil((3003 / 3) * 4) / 800));
    const c = new QRCollector();
    for (const p of [...parts].reverse()) c.add(p);
    expect(c.add(parts[0]!).accepted).toBe(false); // duplicate scan
    expect(c.done).toBe(true);
    expect(c.text()).toBe(text);
    expect(parseQRPart('LTF1|x|3|2|AAAA')).toBeNull();
    expect(parseQRPart('https://evil.example')).toBeNull();
    const img = qrPixels(qrMatrix(parts[0]!));
    expect(jsQR(img.data, img.width, img.height)?.data).toBe(parts[0]);
  });
  it('restarts collection when a new packet set is scanned', () => {
    const c = new QRCollector();
    c.add(splitForQR('a'.repeat(2000), 800, 'one')[0]!);
    const two = splitForQR('b', 800, 'two');
    c.add(two[0]!);
    expect(c.done).toBe(true);
    expect(c.text()).toBe('b');
  });
});
