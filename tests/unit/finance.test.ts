import { beforeEach, describe, expect, it } from 'vitest';
import { accountBalance, convertedTotal, occurrences, summarize, budgetStatus, filterTx } from '../../src/modules/finance/domain';
import { generateRecurring, saveRecurring, saveTransaction, deleteTransaction, transactionsCSV } from '../../src/modules/finance/repo';
import { db, LifeTrackDB, setDB } from '../../src/db/db';
import type { Account, Transaction } from '../../src/db/types';

const acc = (id: string, currency = 'USD', opening = 0): Account => ({ id, name: id, type: 'bank', currency, openingMinor: opening, order: 0, createdAt: '' });
const tx = (o: Partial<Transaction>): Transaction => ({ id: Math.random().toString(), type: 'expense', accountId: 'a', amountMinor: 100, currency: 'USD', date: '2026-12-01', tags: [], createdAt: '', updatedAt: '', ...o });

beforeEach(async () => {
  setDB(new LifeTrackDB('test-' + Math.random()));
  await db.open();
});

describe('finance domain', () => {
  it('transfers move balances but not income/expense totals', () => {
    const txs = [tx({ type: 'income', amountMinor: 100000 }), tx({ type: 'expense', amountMinor: 2550 }), tx({ type: 'transfer', amountMinor: 50000, toAccountId: 'b' })];
    expect(accountBalance(acc('a', 'USD', 1000), txs)).toBe(1000 + 100000 - 2550 - 50000);
    expect(accountBalance(acc('b'), txs)).toBe(50000);
    expect(summarize(txs)).toEqual([{ currency: 'USD', income: 100000, expense: 2550, net: 97450 }]);
  });
  it('cross-currency transfers use the received amount', () => {
    const t = tx({ type: 'transfer', amountMinor: 10000, toAccountId: 'j', toAmountMinor: 15000, currency: 'USD', toCurrency: 'JPY' });
    expect(accountBalance(acc('j', 'JPY'), [t])).toBe(15000);
  });
  it('keeps totals per currency and converts only with a user rate', () => {
    const totals = new Map([['USD', 10000], ['INR', 83250], ['EUR', 500]]);
    const r = convertedTotal(totals, 'USD', [{ id: '1', from: 'INR', to: 'USD', rate: '0.012', effectiveDate: '2026-12-01' }], '2026-12-05');
    expect(r.minor).toBe(10000 + 999);
    expect(r.missing).toEqual(['EUR']);
  });
  it('budget status', () => {
    expect(budgetStatus(10000, 12000).remaining).toBe(-2000);
  });
  it('monthly recurrence clamps to month end and keeps the anchor day', () => {
    expect(occurrences({ frequency: 'monthly', interval: 1, startDate: '2026-01-31' }, '2026-05-31')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(occurrences({ frequency: 'yearly', interval: 1, startDate: '2024-02-29' }, '2026-03-01')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28']);
    expect(occurrences({ frequency: 'weekly', interval: 2, startDate: '2026-12-01', endDate: '2026-12-31' }, '2027-01-31')).toHaveLength(3);
  });
  it('filters transactions', () => {
    const txs = [tx({ payee: 'Cafe', tags: ['work'] }), tx({ payee: 'Rent', date: '2026-11-01' })];
    expect(filterTx(txs, { q: 'caf' })).toHaveLength(1);
    expect(filterTx(txs, { from: '2026-11-15' })).toHaveLength(1);
    expect(filterTx(txs, { tag: 'work' })).toHaveLength(1);
  });
});

describe('finance persistence', () => {
  it('recurring generation is idempotent and respects deleted occurrences', async () => {
    await db.accounts.add(acc('a'));
    const rid = await saveRecurring({ name: 'Rent', type: 'expense', accountId: 'a', amountMinor: 150000, currency: 'USD', frequency: 'monthly', interval: 1, startDate: '2026-09-01' });
    expect(await generateRecurring('2026-12-06')).toBe(4);
    expect(await generateRecurring('2026-12-06')).toBe(0);
    await Promise.all([generateRecurring('2026-12-06'), generateRecurring('2026-12-06')]);
    expect(await db.transactions.count()).toBe(4);
    await deleteTransaction(`rec:${rid}:2026-10-01`);
    expect(await generateRecurring('2026-12-06')).toBe(0);
    expect(await db.transactions.count()).toBe(3);
  });
  it('validates transactions at the point of entry', async () => {
    await db.accounts.bulkAdd([acc('a'), acc('b', 'EUR')]);
    await expect(saveTransaction({ type: 'expense', accountId: 'a', amountMinor: 0, currency: 'USD', date: '2026-12-01', tags: [] })).rejects.toThrow(/amount/);
    await expect(saveTransaction({ type: 'expense', accountId: 'a', amountMinor: 100, currency: 'EUR', date: '2026-12-01', tags: [] })).rejects.toThrow(/currency/);
    await expect(saveTransaction({ type: 'transfer', accountId: 'a', toAccountId: 'b', amountMinor: 100, currency: 'USD', date: '2026-12-01', tags: [] })).rejects.toThrow(/toAmount/);
    await expect(saveTransaction({ type: 'expense', accountId: 'a', amountMinor: 100, currency: 'USD', date: '2026-02-30', tags: [] })).rejects.toThrow(/date/);
    const id = await saveTransaction({ type: 'transfer', accountId: 'a', toAccountId: 'b', amountMinor: 100, toAmountMinor: 92, currency: 'USD', date: '2026-12-01', tags: [], categoryId: 'x' });
    const saved = await db.transactions.get(id);
    expect(saved?.toCurrency).toBe('EUR');
    expect(saved?.categoryId).toBeUndefined();
  });
  it('exports CSV with formula protection', async () => {
    const csv = transactionsCSV([tx({ payee: '=cmd|calc', amountMinor: 1250 })], new Map([['a', acc('a')]]), new Map());
    expect(csv).toContain("'=cmd|calc");
    expect(csv).toContain('-12.50');
  });
});
