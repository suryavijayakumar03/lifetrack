/**
 * Finance rules (pure). Money is integer minor units with an explicit currency.
 * - Transfers move money between accounts and are never counted as income or expense.
 * - Totals are always grouped by currency; converted totals require a user-entered rate.
 * - Recurring occurrences have deterministic IDs so generation is idempotent.
 */
import { addDays, addMonths, monthKey, type ISODate } from '../../core/dates';
import { addMinor, convertMinor } from '../../core/money';
import type { Account, FxRate, Recurring, Transaction } from '../../db/types';

export function accountBalance(acc: Account, txs: Transaction[]): number {
  let bal = acc.openingMinor;
  for (const t of txs) {
    if (t.type === 'income' && t.accountId === acc.id) bal = addMinor(bal, t.amountMinor);
    else if (t.type === 'expense' && t.accountId === acc.id) bal = addMinor(bal, -t.amountMinor);
    else if (t.type === 'transfer') {
      if (t.accountId === acc.id) bal = addMinor(bal, -t.amountMinor);
      if (t.toAccountId === acc.id) bal = addMinor(bal, t.toAmountMinor ?? t.amountMinor);
    }
  }
  return bal;
}

export interface CurrencySummary {
  currency: string;
  income: number;
  expense: number;
  net: number;
}

/** Income/expense totals by currency. Transfers are excluded. */
export function summarize(txs: Transaction[]): CurrencySummary[] {
  const map = new Map<string, CurrencySummary>();
  for (const t of txs) {
    if (t.type === 'transfer') continue;
    const s = map.get(t.currency) ?? { currency: t.currency, income: 0, expense: 0, net: 0 };
    if (t.type === 'income') s.income = addMinor(s.income, t.amountMinor);
    else s.expense = addMinor(s.expense, t.amountMinor);
    s.net = s.income - s.expense;
    map.set(t.currency, s);
  }
  return [...map.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export function spendingByCategory(txs: Transaction[], currency: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txs) if (t.type === 'expense' && t.currency === currency) m.set(t.categoryId ?? '', addMinor(m.get(t.categoryId ?? '') ?? 0, t.amountMinor));
  return m;
}

export function inMonth(txs: Transaction[], month: string): Transaction[] {
  return txs.filter((t) => monthKey(t.date) === month);
}

export interface BudgetStatus {
  limit: number;
  spent: number;
  remaining: number;
  ratio: number;
}
export function budgetStatus(limit: number, spent: number): BudgetStatus {
  return { limit, spent, remaining: limit - spent, ratio: limit > 0 ? spent / limit : spent > 0 ? Infinity : 0 };
}

/** Pick the most recent user rate effective on/before `date` for from→to (or inverse). */
export function findRate(rates: FxRate[], from: string, to: string, date: ISODate): FxRate | undefined {
  return rates
    .filter((r) => r.from === from && r.to === to && r.effectiveDate <= date)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
}

export interface ConvertedTotal {
  target: string;
  minor: number;
  used: FxRate[];
  missing: string[];
}
/** Converted total — only for currencies with a user-entered rate. Always labelled "converted". */
export function convertedTotal(totals: Map<string, number>, target: string, rates: FxRate[], date: ISODate): ConvertedTotal {
  let sum = 0;
  const used: FxRate[] = [];
  const missing: string[] = [];
  for (const [cur, minor] of totals) {
    if (cur === target) {
      sum = addMinor(sum, minor);
      continue;
    }
    const r = findRate(rates, cur, target, date);
    const v = r ? convertMinor(minor, cur, target, r.rate) : null;
    if (r && v !== null) {
      sum = addMinor(sum, v);
      used.push(r);
    } else missing.push(cur);
  }
  return { target, minor: sum, used, missing };
}

/** All occurrence dates of a recurring rule from start through `until` (inclusive). */
export function occurrences(r: Pick<Recurring, 'frequency' | 'interval' | 'startDate' | 'endDate'>, until: ISODate, max = 2000): ISODate[] {
  const out: ISODate[] = [];
  const end = r.endDate && r.endDate < until ? r.endDate : until;
  const step = Math.max(1, Math.floor(r.interval || 1));
  const anchorDay = Number(r.startDate.slice(8, 10));
  for (let i = 0; out.length < max; i++) {
    let d: ISODate;
    switch (r.frequency) {
      case 'daily':
        d = addDays(r.startDate, i * step);
        break;
      case 'weekly':
        d = addDays(r.startDate, i * 7 * step);
        break;
      case 'monthly':
        d = addMonths(r.startDate, i * step, anchorDay);
        break;
      case 'yearly':
        d = addMonths(r.startDate, i * 12 * step, anchorDay);
        break;
    }
    if (d > end) break;
    out.push(d);
  }
  return out;
}

export function recurringTxId(recurringId: string, date: ISODate): string {
  return `rec:${recurringId}:${date}`;
}

export function groceryTxId(tripId: string): string {
  return `grocery:${tripId}`;
}

export type TxFilter = { q?: string; accountId?: string; categoryId?: string; type?: Transaction['type'] | ''; from?: ISODate; to?: ISODate; tag?: string };
export function filterTx(txs: Transaction[], f: TxFilter, categoryName: (id?: string) => string = () => ''): Transaction[] {
  const q = f.q?.trim().toLocaleLowerCase();
  return txs.filter((t) => {
    if (f.accountId && t.accountId !== f.accountId && t.toAccountId !== f.accountId) return false;
    if (f.categoryId && t.categoryId !== f.categoryId) return false;
    if (f.type && t.type !== f.type) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (f.tag && !t.tags.includes(f.tag)) return false;
    if (q) {
      const hay = [t.payee, t.note, categoryName(t.categoryId), ...t.tags].join(' ').toLocaleLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
