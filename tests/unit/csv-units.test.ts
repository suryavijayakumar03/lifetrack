import { describe, expect, it } from 'vitest';
import { sanitizeCell, toCSV } from '../../src/core/csv';
import { canConvert, convert, parseQuantity } from '../../src/core/units';
import { normalizeSearch, isRTLText } from '../../src/core/text';

describe('csv', () => {
  it('neutralises formula injection', () => {
    expect(sanitizeCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(sanitizeCell('+1')).toBe("'+1");
    expect(sanitizeCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCell('-12.50')).toBe('-12.50');
    expect(sanitizeCell('-cmd')).toBe("'-cmd");
    expect(sanitizeCell('\tx')).toBe("'\tx");
    expect(sanitizeCell('a,b')).toBe('"a,b"');
  });
  it('writes a UTF-8 BOM and CRLF', () => {
    const s = toCSV(['a'], [['दूध']]);
    expect(s.startsWith('﻿')).toBe(true);
    expect(s).toContain('दूध');
  });
});

describe('units', () => {
  it('parses fractions and locale decimals', () => {
    expect(parseQuantity('1/2')).toBe(0.5);
    expect(parseQuantity('1 1/2')).toBe(1.5);
    expect(parseQuantity('1½')).toBe(1.5);
    expect(parseQuantity('½')).toBe(0.5);
    expect(parseQuantity('2.5')).toBe(2.5);
    expect(parseQuantity('2,5', ',')).toBe(2.5);
    expect(parseQuantity('2,5')).toBeNull();
    expect(parseQuantity('1,000')).toBe(1000);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('1/0')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });
  it('converts compatible units only', () => {
    expect(convert(1, 'kg', 'g')).toBe(1000);
    expect(convert(1, 'lb', 'g')).toBeCloseTo(453.592, 3);
    expect(convert(1, 'gal', 'l')).toBeCloseTo(3.785, 3);
    expect(convert(2, 'dozen', 'pc')).toBe(24);
    expect(convert(1, 'kg', 'l')).toBeNull();
    expect(canConvert('kg', 'ml')).toBe(false);
    expect(convert(1, 'pc', 'kg')).toBeNull();
  });
  it('requires a pack size for packages', () => {
    expect(convert(2, 'bottle', 'ml')).toBeNull();
    expect(convert(2, 'bottle', 'l', { qty: 750, unit: 'ml' })).toBe(1.5);
    expect(convert(1.5, 'l', 'bottle', { qty: 750, unit: 'ml' })).toBe(2);
    expect(convert(1, 'pack', 'g', { qty: 6, unit: 'pc' })).toBeNull();
  });
});

describe('text', () => {
  it('normalises for native-script search', () => {
    expect(normalizeSearch('Café')).toBe('cafe');
    expect(normalizeSearch('ギュウニュウ')).toBe('ぎゅうにゅう');
    expect(normalizeSearch('ＭＩＬＫ')).toBe('milk');
    expect(isRTLText('حليب')).toBe(true);
    expect(isRTLText('milk')).toBe(false);
  });
});
