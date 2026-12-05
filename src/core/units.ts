/**
 * Units and quantities for grocery items.
 * - Metric, US customary and count units.
 * - Only units of the same dimension convert.
 * - Package units (pack, bottle, can...) convert only through a user-defined pack size.
 */

export type Dimension = 'mass' | 'volume' | 'count' | 'package';

export interface UnitDef {
  id: string;
  dim: Dimension;
  /** factor to base unit (g, ml, piece). Undefined for packages. */
  toBase?: number;
  system: 'metric' | 'us' | 'count' | 'package';
}

export const UNITS: Record<string, UnitDef> = {
  g: { id: 'g', dim: 'mass', toBase: 1, system: 'metric' },
  kg: { id: 'kg', dim: 'mass', toBase: 1000, system: 'metric' },
  oz: { id: 'oz', dim: 'mass', toBase: 28.349523125, system: 'us' },
  lb: { id: 'lb', dim: 'mass', toBase: 453.59237, system: 'us' },
  ml: { id: 'ml', dim: 'volume', toBase: 1, system: 'metric' },
  l: { id: 'l', dim: 'volume', toBase: 1000, system: 'metric' },
  tsp: { id: 'tsp', dim: 'volume', toBase: 4.92892159375, system: 'us' },
  tbsp: { id: 'tbsp', dim: 'volume', toBase: 14.78676478125, system: 'us' },
  cup: { id: 'cup', dim: 'volume', toBase: 236.5882365, system: 'us' },
  fl_oz: { id: 'fl_oz', dim: 'volume', toBase: 29.5735295625, system: 'us' },
  gal: { id: 'gal', dim: 'volume', toBase: 3785.411784, system: 'us' },
  pc: { id: 'pc', dim: 'count', toBase: 1, system: 'count' },
  dozen: { id: 'dozen', dim: 'count', toBase: 12, system: 'count' },
  pack: { id: 'pack', dim: 'package', system: 'package' },
  bottle: { id: 'bottle', dim: 'package', system: 'package' },
  can: { id: 'can', dim: 'package', system: 'package' },
  bag: { id: 'bag', dim: 'package', system: 'package' },
  box: { id: 'box', dim: 'package', system: 'package' },
  bunch: { id: 'bunch', dim: 'package', system: 'package' },
  loaf: { id: 'loaf', dim: 'package', system: 'package' },
  jar: { id: 'jar', dim: 'package', system: 'package' },
  tray: { id: 'tray', dim: 'package', system: 'package' },
};

export const UNIT_IDS = Object.keys(UNITS);

export function isKnownUnit(u: string): boolean {
  return u in UNITS;
}

export function canConvert(from: string, to: string): boolean {
  const a = UNITS[from];
  const b = UNITS[to];
  return !!a && !!b && a.dim === b.dim && a.dim !== 'package';
}

export interface PackSize {
  qty: number;
  unit: string; // a non-package unit
}

/**
 * Convert a quantity. Returns null when units are incompatible.
 * Package units need `packSize` (e.g. 1 bottle = 750 ml).
 */
export function convert(qty: number, from: string, to: string, packSize?: PackSize): number | null {
  if (from === to) return qty;
  const a = UNITS[from];
  const b = UNITS[to];
  if (!a || !b) return null;
  if (a.dim === 'package' || b.dim === 'package') {
    if (!packSize || !UNITS[packSize.unit] || UNITS[packSize.unit]!.dim === 'package' || packSize.qty <= 0) return null;
    if (a.dim === 'package' && b.dim !== 'package') return convert(qty * packSize.qty, packSize.unit, to);
    if (b.dim === 'package' && a.dim !== 'package') {
      const inPackUnit = convert(qty, from, packSize.unit);
      return inPackUnit === null ? null : inPackUnit / packSize.qty;
    }
    return null;
  }
  if (a.dim !== b.dim) return null;
  return (qty * a.toBase!) / b.toBase!;
}

const VULGAR: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };

/**
 * Parse a quantity typed by the user: "2", "1.5", "1,5" (comma locales),
 * "1/2", "1 1/2", "1½", "½". Returns null when invalid or not positive.
 */
export function parseQuantity(input: string, decimalSep: string = '.'): number | null {
  let s = input.trim();
  if (!s) return null;
  // Vulgar fractions, possibly after a whole number ("1½")
  const vm = s.match(/^(\d+)?\s*([½⅓⅔¼¾⅕⅛⅜⅝⅞])$/);
  if (vm) {
    const whole = vm[1] ? Number(vm[1]) : 0;
    return whole + VULGAR[vm[2]!]!;
  }
  s = s.normalize('NFKC').replace(/⁄/g, '/');
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    if (!den) return null;
    return Number(mixed[1]) + Number(mixed[2]) / den;
  }
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    if (!den) return null;
    const v = Number(frac[1]) / den;
    return v > 0 ? v : null;
  }
  if (decimalSep === ',') {
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^\d+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else return null;
  } else {
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    if (!/^\d*\.?\d+$/.test(s) && !/^\d+\.$/.test(s)) return null;
  }
  const v = Number(s);
  return Number.isFinite(v) && v > 0 && v < 1e7 ? v : null;
}

export function formatQuantity(q: number, locale: string): string {
  const rounded = Math.round(q * 1000) / 1000;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(rounded);
}
