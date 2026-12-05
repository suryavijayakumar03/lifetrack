/**
 * Exact money handling. Amounts are stored as integer minor units (e.g. cents)
 * together with an explicit ISO 4217 currency code. Floating point is never used
 * for arithmetic; BigInt is used for parsing and conversion.
 */

export type Minor = number; // always a safe integer
export interface Money {
  minor: Minor;
  currency: string;
}

const digitsCache = new Map<string, number>();

export function isCurrencyCode(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: code });
    return true;
  } catch {
    return false;
  }
}

/** Number of minor-unit digits for a currency (JPY 0, USD 2, KWD 3). */
export function currencyDigits(code: string): number {
  const cached = digitsCache.get(code);
  if (cached !== undefined) return cached;
  let d: number;
  try {
    d = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    d = 2;
  }
  digitsCache.set(code, d);
  return d;
}

/** Decimal and group separators for a number locale. */
export function separators(locale: string): { decimal: string; group: string } {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  return {
    decimal: parts.find((p) => p.type === 'decimal')?.value ?? '.',
    group: parts.find((p) => p.type === 'group')?.value ?? ',',
  };
}

export type ParseResult = { ok: true; minor: Minor } | { ok: false; error: 'empty' | 'invalid' | 'precision' | 'range' };

/**
 * Parse a user-typed amount into minor units.
 * `decimalSep` is the separator of the user's number locale ("." or ",").
 * Grouping characters (the other separator, spaces, apostrophes) are tolerated.
 */
export function parseMoney(input: string, currency: string, decimalSep: string = '.'): ParseResult {
  let s = input.normalize('NFKC').trim();
  if (!s) return { ok: false, error: 'empty' };
  let negative = false;
  if (s.startsWith('-') || s.startsWith('−')) {
    negative = true;
    s = s.slice(1).trim();
  }
  const groupChars = decimalSep === ',' ? /[.\s'\u00a0\u202f]/g : /[,\s'\u00a0\u202f]/g;
  s = s.replace(groupChars, '');
  if (decimalSep === ',') s = s.replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return { ok: false, error: 'invalid' };
  const [intPart = '0', fracPart = ''] = s.split('.');
  const digits = currencyDigits(currency);
  const frac = fracPart.replace(/0+$/, '');
  if (frac.length > digits) return { ok: false, error: 'precision' };
  const big = BigInt(intPart || '0') * 10n ** BigInt(digits) + BigInt((frac.padEnd(digits, '0') || '0'));
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) return { ok: false, error: 'range' };
  const minor = Number(big);
  return { ok: true, minor: negative ? -minor : minor };
}

/** Exact decimal string for minor units, e.g. (12345, 'USD') -> "123.45". */
export function toDecimalString(minor: Minor, currency: string): string {
  const digits = currencyDigits(currency);
  const neg = minor < 0;
  const abs = BigInt(Math.abs(minor)).toString().padStart(digits + 1, '0');
  const int = digits === 0 ? abs : abs.slice(0, -digits);
  const frac = digits === 0 ? '' : abs.slice(-digits);
  return `${neg ? '-' : ''}${int}${frac ? '.' + frac : ''}`;
}

/** Format for display. Uses exact string input to Intl to avoid float rounding. */
export function formatMoney(minor: Minor, currency: string, locale: string, opts: { signDisplay?: 'auto' | 'always' | 'exceptZero' } = {}): string {
  try {
    const nf = new Intl.NumberFormat(locale, { style: 'currency', currency, signDisplay: opts.signDisplay ?? 'auto' });
    return nf.format(toDecimalString(minor, currency) as unknown as number);
  } catch {
    return `${toDecimalString(minor, currency)} ${currency}`;
  }
}

/** Plain number (no symbol) for input fields, in the locale's separators. */
export function formatMoneyInput(minor: Minor, currency: string, decimalSep = '.'): string {
  const s = toDecimalString(minor, currency);
  return decimalSep === ',' ? s.replace('.', ',') : s;
}

export function addMinor(a: Minor, b: Minor): Minor {
  const r = a + b;
  if (!Number.isSafeInteger(r)) throw new RangeError('Amount out of range');
  return r;
}

/** Sum amounts grouped by currency. Never mixes currencies. */
export function totalsByCurrency(items: Iterable<Money>): Map<string, Minor> {
  const out = new Map<string, Minor>();
  for (const m of items) out.set(m.currency, addMinor(out.get(m.currency) ?? 0, m.minor));
  return out;
}

/** Parse a positive decimal rate string into a fraction of BigInts. */
export function parseRate(rate: string): { num: bigint; den: bigint } | null {
  const s = rate.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [i = '0', f = ''] = s.split('.');
  const den = 10n ** BigInt(f.length);
  const num = BigInt(i + f);
  if (num === 0n) return null;
  return { num, den };
}

/** Round-half-away-from-zero division of BigInts. */
function divRound(n: bigint, d: bigint): bigint {
  const neg = n < 0n !== d < 0n;
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  const q = an / ad;
  const r = an % ad;
  const res = r * 2n >= ad ? q + 1n : q;
  return neg ? -res : res;
}

/**
 * Convert minor units with a user-entered rate (1 `from` = rate `to`).
 * Exact up to the final rounding to the target currency's minor unit.
 */
export function convertMinor(minor: Minor, from: string, to: string, rate: string): Minor | null {
  const r = parseRate(rate);
  if (!r) return null;
  const df = currencyDigits(from);
  const dt = currencyDigits(to);
  // value_to_minor = minor * rate * 10^(dt-df)
  let num = BigInt(minor) * r.num;
  let den = r.den;
  if (dt >= df) num *= 10n ** BigInt(dt - df);
  else den *= 10n ** BigInt(df - dt);
  const out = divRound(num, den);
  if (out > BigInt(Number.MAX_SAFE_INTEGER) || out < -BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(out);
}

export const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'AED', 'AUD', 'CAD', 'SGD', 'CHF', 'CNY', 'SAR', 'KWD', 'BHD', 'OMR', 'ZAR', 'NZD', 'MXN', 'BRL', 'KRW'];

export function allCurrencies(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('currency');
    if (list && list.length) return list;
  } catch {
    /* fall through */
  }
  return COMMON_CURRENCIES;
}
