import { describe, expect, it } from 'vitest';
import { addDays, addMonths, isValidISODate, startOfWeek, todayISO, weekday, diffDays } from '../../src/core/dates';

describe('dates', () => {
  it('validates leap days', () => {
    expect(isValidISODate('2024-02-29')).toBe(true);
    expect(isValidISODate('2023-02-29')).toBe(false);
    expect(isValidISODate('2000-02-29')).toBe(true);
    expect(isValidISODate('1900-02-29')).toBe(false);
    expect(isValidISODate('2024-13-01')).toBe(false);
  });
  it('adds days across DST transitions without drifting', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // US DST start
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26'); // EU DST end
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(diffDays('2025-03-01', '2024-03-01')).toBe(365);
  });
  it('clamps month ends', () => {
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2023-01-31', 1)).toBe('2023-02-28');
    expect(addMonths('2024-01-31', 2, 31)).toBe('2024-03-31');
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
  });
  it('computes weekdays and week starts', () => {
    expect(weekday('2026-12-06')).toBe(0); // Sunday
    expect(startOfWeek('2026-12-06', 1)).toBe('2026-11-30');
    expect(startOfWeek('2026-12-06', 0)).toBe('2026-12-06');
    expect(startOfWeek('2026-12-06', 6)).toBe('2026-12-05');
  });
  it('resolves today per timezone', () => {
    const instant = new Date('2026-12-06T02:30:00Z');
    expect(todayISO('Asia/Kolkata', instant)).toBe('2026-12-06');
    expect(todayISO('America/Los_Angeles', instant)).toBe('2026-12-05');
    expect(todayISO('Pacific/Kiritimati', instant)).toBe('2026-12-06');
  });
});
