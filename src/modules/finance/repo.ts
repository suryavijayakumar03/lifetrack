import Dexie from 'dexie';
import { db } from '../../db/db';
import type { Account, Category, Recurring, Transaction } from '../../db/types';
import { newId, nowISO } from '../../core/ids';
import { isValidISODate, type ISODate } from '../../core/dates';
import { isCurrencyCode, toDecimalString } from '../../core/money';
import { cleanText } from '../../core/text';
import { toCSV } from '../../core/csv';
import { occurrences, recurringTxId } from './domain';

export const DEFAULT_CATEGORIES: { name: string; kind: Category['kind']; color: string }[] = [
  { name: 'Groceries', kind: 'expense', color: '#f59e0b' },
  { name: 'Dining', kind: 'expense', color: '#ef4444' },
  { name: 'Transport', kind: 'expense', color: '#3b82f6' },
  { name: 'Housing', kind: 'expense', color: '#8b5cf6' },
  { name: 'Utilities', kind: 'expense', color: '#06b6d4' },
  { name: 'Health', kind: 'expense', color: '#10b981' },
  { name: 'Shopping', kind: 'expense', color: '#ec4899' },
  { name: 'Entertainment', kind: 'expense', color: '#f97316' },
  { name: 'Other', kind: 'expense', color: '#71717a' },
  { name: 'Salary', kind: 'income', color: '#22c55e' },
  { name: 'Other income', kind: 'income', color: '#84cc16' },
];

export async function ensureFinanceSeed(currency: string): Promise<void> {
  await db.transaction('rw', db.categories, db.accounts, async () => {
    if ((await db.categories.count()) === 0)
      await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c, i) => ({ ...c, id: newId(), order: i })));
    if ((await db.accounts.count()) === 0)
      await db.accounts.add({ id: newId(), name: 'Cash', type: 'cash', currency, openingMinor: 0, order: 0, createdAt: nowISO() });
  });
}

export function validateTx(t: Partial<Transaction>, accounts: Map<string, Account>): string[] {
  const e: string[] = [];
  if (!t.type || !['income', 'expense', 'transfer'].includes(t.type)) e.push('type');
  const acc = t.accountId ? accounts.get(t.accountId) : undefined;
  if (!acc) e.push('account');
  if (!Number.isSafeInteger(t.amountMinor) || (t.amountMinor ?? 0) <= 0) e.push('amount');
  if (!t.currency || !isCurrencyCode(t.currency) || (acc && acc.currency !== t.currency)) e.push('currency');
  if (!isValidISODate(t.date)) e.push('date');
  if (t.type === 'transfer') {
    const to = t.toAccountId ? accounts.get(t.toAccountId) : undefined;
    if (!to || to.id === t.accountId) e.push('toAccount');
    if (to && to.currency !== t.currency && !(Number.isSafeInteger(t.toAmountMinor) && (t.toAmountMinor ?? 0) > 0)) e.push('toAmount');
  }
  return e;
}

export async function saveTransaction(input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<string> {
  const accounts = new Map((await db.accounts.toArray()).map((a) => [a.id, a]));
  const errs = validateTx(input, accounts);
  if (errs.length) throw new Error('invalid:' + errs.join(','));
  const now = nowISO();
  const existing = input.id ? await db.transactions.get(input.id) : undefined;
  const tx: Transaction = {
    ...input,
    id: input.id ?? newId(),
    payee: input.payee ? cleanText(input.payee, 120) : undefined,
    note: input.note ? cleanText(input.note, 500) : undefined,
    tags: [...new Set(input.tags.map((x) => cleanText(x, 40).trim()).filter(Boolean))],
    toCurrency: input.type === 'transfer' ? accounts.get(input.toAccountId!)!.currency : undefined,
    categoryId: input.type === 'transfer' ? undefined : input.categoryId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (tx.type !== 'transfer') {
    delete tx.toAccountId;
    delete tx.toAmountMinor;
  } else if (tx.toCurrency === tx.currency) tx.toAmountMinor = undefined;
  await db.transactions.put(tx);
  return tx.id;
}

/** Delete; a generated recurring occurrence is remembered so it is never regenerated. */
export async function deleteTransaction(id: string): Promise<Transaction | undefined> {
  return db.transaction('rw', db.transactions, db.recurring, async () => {
    const tx = await db.transactions.get(id);
    if (!tx) return undefined;
    if (tx.recurringId) {
      const r = await db.recurring.get(tx.recurringId);
      if (r && !r.skipped.includes(tx.date)) await db.recurring.put({ ...r, skipped: [...r.skipped, tx.date] });
    }
    await db.transactions.delete(id);
    return tx;
  });
}

export async function undoDeleteTransaction(tx: Transaction): Promise<void> {
  await db.transaction('rw', db.transactions, db.recurring, async () => {
    if (tx.recurringId) {
      const r = await db.recurring.get(tx.recurringId);
      if (r) await db.recurring.put({ ...r, skipped: r.skipped.filter((d) => d !== tx.date) });
    }
    await db.transactions.put(tx);
  });
}

/**
 * Create due recurring transactions up to `today`. Safe to run any number of times,
 * concurrently from several tabs: IDs are deterministic and existing ones are skipped.
 */
export async function generateRecurring(today: ISODate): Promise<number> {
  const rules = await db.recurring.toArray();
  let created = 0;
  for (const r of rules) {
    if (r.paused) continue;
    const dates = occurrences(r, today).filter((d) => !r.skipped.includes(d));
    if (!dates.length) continue;
    const ids = dates.map((d) => recurringTxId(r.id, d));
    await db.transaction('rw', db.transactions, db.accounts, async () => {
      if (!(await db.accounts.get(r.accountId))) return;
      const existing = new Set((await db.transactions.bulkGet(ids)).filter(Boolean).map((t) => t!.id));
      const now = nowISO();
      const fresh: Transaction[] = dates
        .filter((d) => !existing.has(recurringTxId(r.id, d)))
        .map((d) => ({
          id: recurringTxId(r.id, d), type: r.type, accountId: r.accountId, amountMinor: r.amountMinor, currency: r.currency, date: d,
          categoryId: r.categoryId, payee: r.payee ?? r.name, tags: [], recurringId: r.id, createdAt: now, updatedAt: now,
        }));
      if (!fresh.length) return;
      try {
        await db.transactions.bulkAdd(fresh);
        created += fresh.length;
      } catch (e) {
        // Another tab may have inserted some: ConstraintError on duplicates is expected and harmless.
        if (!(e instanceof Dexie.BulkError)) throw e;
        created += fresh.length - e.failures.length;
      }
    });
  }
  return created;
}

export async function saveRecurring(r: Omit<Recurring, 'id' | 'createdAt' | 'skipped'> & { id?: string; skipped?: string[] }): Promise<string> {
  if (!isValidISODate(r.startDate) || (r.endDate && !isValidISODate(r.endDate))) throw new Error('invalid:date');
  if (!Number.isSafeInteger(r.amountMinor) || r.amountMinor <= 0) throw new Error('invalid:amount');
  const id = r.id ?? newId();
  const cur = r.id ? await db.recurring.get(r.id) : undefined;
  await db.recurring.put({ ...r, name: cleanText(r.name, 80), id, skipped: r.skipped ?? cur?.skipped ?? [], createdAt: cur?.createdAt ?? nowISO() });
  return id;
}

export function transactionsCSV(txs: Transaction[], accounts: Map<string, Account>, cats: Map<string, Category>): string {
  return toCSV(
    ['Date', 'Type', 'Account', 'To account', 'Amount', 'Currency', 'To amount', 'To currency', 'Category', 'Payee', 'Note', 'Tags', 'ID'],
    txs.map((t) => [
      t.date, t.type, accounts.get(t.accountId)?.name ?? '', t.toAccountId ? accounts.get(t.toAccountId)?.name ?? '' : '',
      toDecimalString(t.type === 'expense' ? -t.amountMinor : t.amountMinor, t.currency), t.currency,
      t.toAmountMinor !== undefined && t.toCurrency ? toDecimalString(t.toAmountMinor, t.toCurrency) : '', t.toCurrency ?? '',
      t.categoryId ? cats.get(t.categoryId)?.name ?? '' : '', t.payee ?? '', t.note ?? '', t.tags.join(' '), t.id,
    ]),
  );
}
