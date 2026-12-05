import { describe, expect, it } from 'vitest';
import { computeStreak, completionRate, toLogMap, withSchedule, isScheduled, reminderICS } from '../../src/modules/habits/domain';
import type { Habit, HabitLog } from '../../src/db/types';
import { addDays } from '../../src/core/dates';

const base = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1', name: 'Run', kind: 'check', target: 1, startDate: '2026-11-01', schedules: [{ from: '2026-11-01', schedule: { type: 'days', days: [0, 1, 2, 3, 4, 5, 6] } }],
  color: '#000', order: 1, createdAt: '2026-11-01T00:00:00Z', ...over,
});
const logs = (dates: string[], value = 1): Map<string, number> => toLogMap(dates.map((d): HabitLog => ({ id: d, habitId: 'h1', date: d, value, updatedAt: '' })));
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

describe('habit streaks', () => {
  it('counts consecutive days and keeps today pending', () => {
    const h = base();
    const l = logs(range('2026-12-01', 5)); // Dec 1..5
    expect(computeStreak(h, l, '2026-12-06', 1).current).toBe(5); // today (6th) not yet done
    expect(computeStreak(h, l, '2026-12-07', 1).current).toBe(0); // 6th missed
  });
  it('skips scheduled rest days (weekdays only)', () => {
    const h = base({ schedules: [{ from: '2026-11-01', schedule: { type: 'days', days: [1, 2, 3, 4, 5] } }] });
    // Mon Nov 30 .. Fri Dec 4 done, weekend rest, today Mon Dec 7 pending
    const l = logs(range('2026-11-30', 5));
    expect(computeStreak(h, l, '2026-12-07', 1).current).toBe(5);
  });
  it('a missed scheduled day breaks the streak; backfill repairs it', () => {
    const h = base();
    const dates = range('2026-12-01', 5).filter((d) => d !== '2026-12-03');
    expect(computeStreak(h, logs(dates), '2026-12-06', 1).current).toBe(2);
    expect(computeStreak(h, logs([...dates, '2026-12-03']), '2026-12-06', 1).current).toBe(5);
  });
  it('numeric habits need the target', () => {
    const h = base({ kind: 'numeric', target: 8, unit: 'glasses' });
    expect(computeStreak(h, logs(['2026-12-05'], 5), '2026-12-06', 1).current).toBe(0);
    expect(computeStreak(h, logs(['2026-12-05'], 8), '2026-12-06', 1).current).toBe(1);
  });
  it('schedule changes apply only from their effective date', () => {
    let h = base();
    // Daily until Dec 3, then Mon/Wed/Fri only (Dec 4 Fri, Dec 7 Mon)
    h = { ...h, schedules: withSchedule(h, '2026-12-04', { type: 'days', days: [1, 3, 5] }) };
    expect(isScheduled(h, '2026-12-02')).toBe(true); // Wed, old schedule
    expect(isScheduled(h, '2026-12-05')).toBe(false); // Sat, new schedule
    const l = logs(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(computeStreak(h, l, '2026-12-07', 1).current).toBe(4); // Sat/Sun rest, Mon pending
  });
  it('weekly goals count weeks', () => {
    const h = base({ schedules: [{ from: '2026-11-01', schedule: { type: 'weekly', perWeek: 3 } }] });
    // weeks starting Monday: Nov 23, Nov 30 each with 3 completions; current week (Dec 7) pending
    const l = logs(['2026-11-23', '2026-11-25', '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02']);
    const r = computeStreak(h, l, '2026-12-07', 1);
    expect(r.unit).toBe('weeks');
    expect(r.current).toBe(2);
  });
  it('is timezone independent: history is stored as calendar dates', () => {
    const h = base();
    const l = logs(range('2026-12-01', 5));
    // "today" for a user who flew from India to California differs, history does not
    expect(computeStreak(h, l, '2026-12-05', 1).current).toBe(5);
    expect(computeStreak(h, l, '2026-12-06', 1).current).toBe(5);
  });
  it('handles leap days', () => {
    const h = base({ startDate: '2024-02-27', schedules: [{ from: '2024-02-27', schedule: { type: 'days', days: [0, 1, 2, 3, 4, 5, 6] } }] });
    expect(computeStreak(h, logs(['2024-02-27', '2024-02-28', '2024-02-29', '2024-03-01']), '2024-03-01', 1).current).toBe(4);
  });
  it('tracks longest streak and completion rate', () => {
    const h = base();
    const l = logs([...range('2026-11-01', 10), ...range('2026-12-01', 3)]);
    const r = computeStreak(h, l, '2026-12-04', 1);
    expect(r.longest).toBe(10);
    expect(r.current).toBe(3);
    expect(completionRate(h, l, '2026-12-03', 3)).toBe(1);
  });
  it('builds a reminder calendar file', () => {
    const ics = reminderICS(base({ reminder: { enabled: true, time: '07:30' }, name: 'Run; fast' }), '2026-12-06');
    expect(ics).toContain('DTSTART:20261206T073000');
    expect(ics).toContain(String.raw`SUMMARY:Run\; fast`);
  });
});
