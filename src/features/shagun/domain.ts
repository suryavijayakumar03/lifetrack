/**
 * Shagun network: gift reciprocity and upcoming occasions. Pure functions, no I/O.
 */
import { addDays, daysInMonth, diffDays, isLeapYear, type ISODate } from '../../core/dates';
import { currencyDigits } from '../../core/money';
import type { Contact, ContactDate, Gift } from '../../db/types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Next date (today or later) on which a yearly date falls. 29 Feb is observed on 28 Feb in non-leap years. */
export function nextOccurrence(d: Pick<ContactDate, 'month' | 'day'>, today: ISODate): ISODate {
  const y = Number(today.slice(0, 4));
  const on = (year: number) => {
    const day = d.month === 2 && d.day === 29 && !isLeapYear(year) ? 28 : Math.min(d.day, daysInMonth(year, d.month));
    return `${year}-${pad(d.month)}-${pad(day)}`;
  };
  const thisYear = on(y);
  return thisYear >= today ? thisYear : on(y + 1);
}

export interface UpcomingEvent {
  contact: Contact;
  date: ContactDate;
  on: ISODate;
  days: number;
  /** Age or years married on that date, when the year is known. */
  years?: number;
}

/** Every birthday/anniversary within `withinDays` (inclusive), soonest first. */
export function upcomingEvents(contacts: Contact[], today: ISODate, withinDays = 30): UpcomingEvent[] {
  const limit = addDays(today, withinDays);
  const out: UpcomingEvent[] = [];
  for (const c of contacts)
    for (const d of c.dates) {
      const on = nextOccurrence(d, today);
      if (on > limit) continue;
      out.push({ contact: c, date: d, on, days: diffDays(on, today), years: d.year ? Number(on.slice(0, 4)) - d.year : undefined });
    }
  return out.sort((a, b) => a.days - b.days || a.contact.name.localeCompare(b.contact.name));
}

export interface Reciprocity {
  given: number;
  received: number;
  /** received − given: positive means you owe a return gift of about this much. */
  balance: number;
  lastGiven?: Gift;
  lastReceived?: Gift;
  count: number;
}

export function reciprocity(gifts: Gift[], currency: string): Reciprocity {
  const r: Reciprocity = { given: 0, received: 0, balance: 0, count: 0 };
  const sorted = gifts.filter((g) => g.currency === currency).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const g of sorted) {
    r.count++;
    if (g.direction === 'given') {
      r.given += g.amountMinor;
      r.lastGiven = g;
    } else {
      r.received += g.amountMinor;
      r.lastReceived = g;
    }
  }
  r.balance = r.received - r.given;
  return r;
}

/** Round up to a friendly amount: 10s under 100, 50s under 1,000, 100s under 10,000, then 500s. */
export function roundGift(minor: number, currency: string): number {
  const f = 10 ** currencyDigits(currency);
  const major = minor / f;
  const step = major < 100 ? 10 : major < 1000 ? 50 : major < 10000 ? 100 : 500;
  return Math.ceil(major / step) * step * f;
}

export type SuggestionBasis = 'return' | 'match' | 'none';
export interface GiftSuggestion {
  amountMinor: number;
  basis: SuggestionBasis;
  /** True when the Indian shagun custom of adding 1 (₹501, ₹1,101) was applied. */
  shagunOne: boolean;
}

/**
 * Suggested amount for the next gift to this contact.
 * - If their most recent gift came after yours, return at least what they gave (rounded up).
 * - Otherwise keep your own last amount, so the exchange stays balanced.
 * - INR amounts get the customary extra ₹1.
 */
export function suggestGift(gifts: Gift[], currency: string): GiftSuggestion {
  const r = reciprocity(gifts, currency);
  const lr = r.lastReceived;
  const lg = r.lastGiven;
  let base = 0;
  let basis: SuggestionBasis = 'none';
  if (lr && (!lg || lr.date > lg.date || (lr.date === lg.date && lr.createdAt > lg.createdAt))) {
    base = Math.max(lr.amountMinor, lg?.amountMinor ?? 0);
    basis = 'return';
  } else if (lg) {
    base = lg.amountMinor;
    basis = 'match';
  }
  if (!base) return { amountMinor: 0, basis: 'none', shagunOne: false };
  const f = 10 ** currencyDigits(currency);
  // Strip an existing trailing ₹1 before rounding so ₹501 → ₹501, not ₹551.
  const shagunOne = currency === 'INR';
  const core = shagunOne && base % (10 * f) === f ? base - f : base;
  const rounded = roundGift(core, currency);
  return { amountMinor: shagunOne ? rounded + f : rounded, basis, shagunOne };
}

export const OCCASIONS = ['Wedding', 'Birthday', 'Anniversary', 'Housewarming', 'Baby shower', 'Naming ceremony', 'Diwali', 'Eid', 'Christmas', 'Graduation', 'Other'];
