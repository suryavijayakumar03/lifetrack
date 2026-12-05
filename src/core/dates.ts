/**
 * Date-only helpers. Calendar dates are stored as ISO strings ("YYYY-MM-DD")
 * with no time or zone attached, so DST transitions and timezone changes never
 * shift a recorded day. Arithmetic uses a UTC day number internally.
 */

export type ISODate = string;
const DAY_MS = 86_400_000;

export function isValidISODate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 30;
}

export function toDayNumber(iso: ISODate): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n: number): ISODate {
  const dt = new Date(n * DAY_MS);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function addDays(iso: ISODate, n: number): ISODate {
  return fromDayNumber(toDayNumber(iso) + n);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return toDayNumber(a) - toDayNumber(b);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(iso: ISODate): number {
  return (((toDayNumber(iso) + 4) % 7) + 7) % 7;
}

/** Add months, clamping to the end of month (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(iso: ISODate, n: number, anchorDay?: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function startOfWeek(iso: ISODate, weekStart: number): ISODate {
  const offset = (weekday(iso) - weekStart + 7) % 7;
  return addDays(iso, -offset);
}

export function monthKey(iso: ISODate): string {
  return iso.slice(0, 7);
}

/** Today's calendar date in an IANA timezone (falls back to the device zone). */
export function todayISO(timeZone?: string, now: Date = new Date()): ISODate {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return todayISO(undefined, now);
  }
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export type DateFormatPref = 'locale' | 'iso' | 'dmy' | 'mdy' | 'ymd';

/** Format a date-only value. Uses UTC internally so the day never shifts. */
export function formatDate(iso: ISODate, locale: string, pref: DateFormatPref = 'locale', style: 'short' | 'medium' | 'long' = 'medium'): string {
  if (!isValidISODate(iso)) return iso;
  const [y, m, d] = iso.split('-');
  switch (pref) {
    case 'iso':
    case 'ymd':
      return iso;
    case 'dmy':
      return `${d}/${m}/${y}`;
    case 'mdy':
      return `${m}/${d}/${y}`;
    default: {
      const dt = new Date(toDayNumber(iso) * DAY_MS);
      const opts: Intl.DateTimeFormatOptions =
        style === 'short' ? { day: 'numeric', month: 'short', timeZone: 'UTC' } : style === 'long' ? { dateStyle: 'full', timeZone: 'UTC' } : { dateStyle: 'medium', timeZone: 'UTC' };
      try {
        return new Intl.DateTimeFormat(locale, opts).format(dt);
      } catch {
        return iso;
      }
    }
  }
}

export function weekdayNames(locale: string, format: 'short' | 'narrow' | 'long' = 'short'): string[] {
  // 2023-01-01 was a Sunday
  return Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: format, timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + i))));
}

export function monthLabel(month: string, locale: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}
