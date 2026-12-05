import { describe, expect, it } from 'vitest';
import { convertMinor, currencyDigits, formatMoney, parseMoney, toDecimalString, totalsByCurrency } from '../../src/core/money';

describe('money', () => {
  it('knows zero-, two- and three-decimal currencies', () => {
    expect(currencyDigits('JPY')).toBe(0);
    expect(currencyDigits('USD')).toBe(2);
    expect(currencyDigits('INR')).toBe(2);
    expect(currencyDigits('KWD')).toBe(3);
    expect(currencyDigits('BHD')).toBe(3);
  });
  it('parses exactly without floating point drift', () => {
    expect(parseMoney('0.1', 'USD')).toEqual({ ok: true, minor: 10 });
    expect(parseMoney('0.2', 'USD')).toEqual({ ok: true, minor: 20 });
    expect(parseMoney('1,234.56', 'USD')).toEqual({ ok: true, minor: 123456 });
    expect(parseMoney('1.234,56', 'EUR', ',')).toEqual({ ok: true, minor: 123456 });
    expect(parseMoney('1 234,5', 'EUR', ',')).toEqual({ ok: true, minor: 123450 });
    expect(parseMoney('1500', 'JPY')).toEqual({ ok: true, minor: 1500 });
    expect(parseMoney('1.5', 'JPY')).toEqual({ ok: false, error: 'precision' });
    expect(parseMoney('1.234', 'KWD')).toEqual({ ok: true, minor: 1234 });
    expect(parseMoney('1.2345', 'KWD')).toEqual({ ok: false, error: 'precision' });
    expect(parseMoney('12.50', 'USD')).toEqual({ ok: true, minor: 1250 });
    expect(parseMoney('abc', 'USD').ok).toBe(false);
    expect(parseMoney('', 'USD')).toEqual({ ok: false, error: 'empty' });
    expect(parseMoney('-5', 'USD')).toEqual({ ok: true, minor: -500 });
    expect(parseMoney('99999999999999999999', 'USD')).toEqual({ ok: false, error: 'range' });
    expect(parseMoney('=1+2', 'USD').ok).toBe(false);
  });
  it('sums 0.1 + 0.2 exactly', () => {
    const a = (parseMoney('0.1', 'USD') as { minor: number }).minor;
    const b = (parseMoney('0.2', 'USD') as { minor: number }).minor;
    expect(toDecimalString(a + b, 'USD')).toBe('0.30');
  });
  it('formats with locale and currency precision', () => {
    expect(toDecimalString(1234, 'KWD')).toBe('1.234');
    expect(toDecimalString(5, 'USD')).toBe('0.05');
    expect(toDecimalString(-5, 'USD')).toBe('-0.05');
    expect(toDecimalString(1500, 'JPY')).toBe('1500');
    expect(formatMoney(123456, 'USD', 'en-US')).toBe('$1,234.56');
    expect(formatMoney(12345678, 'INR', 'en-IN')).toBe('₹1,23,456.78');
    expect(formatMoney(1500, 'JPY', 'ja-JP')).toMatch(/1,500/);
    expect(formatMoney(123456, 'EUR', 'de-DE')).toMatch(/1\.234,56/);
  });
  it('groups totals by currency and never mixes them', () => {
    const m = totalsByCurrency([{ minor: 100, currency: 'USD' }, { minor: 250, currency: 'USD' }, { minor: 900, currency: 'JPY' }]);
    expect(m.get('USD')).toBe(350);
    expect(m.get('JPY')).toBe(900);
  });
  it('converts with user rates and rounds half away from zero', () => {
    expect(convertMinor(10000, 'USD', 'INR', '83.25')).toBe(832500);
    expect(convertMinor(1000, 'JPY', 'USD', '0.0067')).toBe(670);
    expect(convertMinor(100, 'USD', 'JPY', '150.5')).toBe(151); // 150.5 -> 151
    expect(convertMinor(1000, 'USD', 'KWD', '0.307')).toBe(3070);
    expect(convertMinor(100, 'USD', 'EUR', 'abc')).toBeNull();
  });
});
