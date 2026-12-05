/**
 * Habit rules (pure functions, reusable by a native build).
 *
 * Streak rules
 * - "days" schedules: the streak counts consecutive *scheduled* days that were met.
 *   Unscheduled days are rest days: they never break a streak. A completion on a rest
 *   day is a bonus and adds to the streak.
 * - Today is "pending": if today is scheduled and not met yet, the streak is not broken.
 * - A scheduled day that is not met breaks the streak.
 * - Backfilled entries count exactly like on-time entries (logs are keyed by date).
 * - Schedule changes apply from their effective date; earlier days are judged by the
 *   schedule that was in effect on that day, so history never changes retroactively.
 * - "weekly" goals: the streak counts consecutive weeks (by the user's first day of week)
 *   with at least N completions. The current week is pending until it ends.
 * - Days before the habit's start date are ignored. Archiving freezes the habit but keeps logs.
 * - All dates are local calendar dates; changing timezone never rewrites history.
 */
import { addDays, diffDays, startOfWeek, weekday, type ISODate } from '../../core/dates';
import type { Habit, HabitLog, HabitSchedule } from '../../db/types';

export function scheduleOn(h: Pick<Habit, 'schedules'>, date: ISODate): HabitSchedule {
  let s = h.schedules[0]?.schedule ?? { type: 'days', days: [0, 1, 2, 3, 4, 5, 6] };
  for (const e of h.schedules) if (e.from <= date) s = e.schedule;
  return s;
}

export function isScheduled(h: Pick<Habit, 'schedules'>, date: ISODate): boolean {
  const s = scheduleOn(h, date);
  return s.type === 'days' ? s.days.includes(weekday(date)) : true;
}

export function isMet(h: Pick<Habit, 'kind' | 'target'>, value: number | undefined): boolean {
  if (value === undefined) return false;
  return h.kind === 'check' ? value >= 1 : value >= h.target;
}

export type LogMap = Map<ISODate, number>;
export function toLogMap(logs: HabitLog[]): LogMap {
  return new Map(logs.map((l) => [l.date, l.value]));
}

const MAX_LOOKBACK = 3660;

export interface StreakResult {
  current: number;
  longest: number;
  unit: 'days' | 'weeks';
}

function dailyRun(h: Habit, logs: LogMap, from: ISODate, start: ISODate, skipPendingToday: boolean): number {
  let n = 0;
  let d = from;
  for (let i = 0; i < MAX_LOOKBACK && d >= start; i++, d = addDays(d, -1)) {
    const sch = scheduleOn(h, d);
    if (sch.type === 'weekly') break;
    const met = isMet(h, logs.get(d));
    if (met) n++;
    else if (sch.days.includes(weekday(d))) {
      if (i === 0 && skipPendingToday) continue;
      break;
    }
  }
  return n;
}

function weekMet(h: Habit, logs: LogMap, weekStartDate: ISODate, perWeek: number, start: ISODate): boolean {
  let count = 0;
  for (let k = 0; k < 7; k++) {
    const d = addDays(weekStartDate, k);
    if (d >= start && isMet(h, logs.get(d))) count++;
  }
  return count >= perWeek;
}

export function computeStreak(h: Habit, logs: LogMap, today: ISODate, weekStart: number): StreakResult {
  const current = scheduleOn(h, today);
  const end = h.archivedAt ? (h.archivedAt.slice(0, 10) < today ? h.archivedAt.slice(0, 10) : today) : today;
  if (current.type === 'weekly') {
    let ws = startOfWeek(end, weekStart);
    let n = 0;
    const thisWeekMet = weekMet(h, logs, ws, current.perWeek, h.startDate);
    if (thisWeekMet) n++;
    ws = addDays(ws, -7);
    for (let i = 0; i < MAX_LOOKBACK / 7 && addDays(ws, 6) >= h.startDate; i++, ws = addDays(ws, -7)) {
      const sch = scheduleOn(h, ws);
      const per = sch.type === 'weekly' ? sch.perWeek : 7;
      if (weekMet(h, logs, ws, per, h.startDate)) n++;
      else break;
    }
    return { current: n, longest: Math.max(n, longestWeekly(h, logs, end, weekStart)), unit: 'weeks' };
  }
  const cur = dailyRun(h, logs, end, h.startDate, true);
  return { current: cur, longest: Math.max(cur, longestDaily(h, logs, end)), unit: 'days' };
}

function longestDaily(h: Habit, logs: LogMap, end: ISODate): number {
  let best = 0;
  let run = 0;
  const total = Math.min(diffDays(end, h.startDate), MAX_LOOKBACK);
  for (let i = total; i >= 0; i--) {
    const d = addDays(end, -i);
    const sch = scheduleOn(h, d);
    if (sch.type === 'weekly') {
      run = 0;
      continue;
    }
    if (isMet(h, logs.get(d))) run++;
    else if (sch.days.includes(weekday(d)) && d !== end) run = 0;
    best = Math.max(best, run);
  }
  return best;
}

function longestWeekly(h: Habit, logs: LogMap, end: ISODate, weekStart: number): number {
  let best = 0;
  let run = 0;
  let ws = startOfWeek(h.startDate, weekStart);
  const last = startOfWeek(end, weekStart);
  for (let i = 0; i < MAX_LOOKBACK / 7 && ws <= last; i++, ws = addDays(ws, 7)) {
    const sch = scheduleOn(h, ws);
    const per = sch.type === 'weekly' ? sch.perWeek : 7;
    if (weekMet(h, logs, ws, per, h.startDate)) run++;
    else if (ws !== last) run = 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Completion rate over the last `days` days (scheduled days only; weekly goals by week). */
export function completionRate(h: Habit, logs: LogMap, today: ISODate, days = 30): number {
  let due = 0;
  let met = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    if (d < h.startDate) break;
    const sch = scheduleOn(h, d);
    if (sch.type === 'weekly') {
      due += sch.perWeek / 7;
      if (isMet(h, logs.get(d))) met++;
    } else if (sch.days.includes(weekday(d))) {
      if (i === 0 && !isMet(h, logs.get(d))) continue;
      due++;
      if (isMet(h, logs.get(d))) met++;
    }
  }
  return due === 0 ? 0 : Math.min(1, met / due);
}

export function dueToday(h: Habit, today: ISODate): boolean {
  if (h.archivedAt || today < h.startDate) return false;
  return isScheduled(h, today);
}

/** Change the schedule from a given date without altering earlier history. */
export function withSchedule(h: Habit, from: ISODate, schedule: HabitSchedule): Habit['schedules'] {
  const kept = h.schedules.filter((e) => e.from < from);
  return [...kept, { from, schedule }];
}

/** ICS calendar file for a daily reminder — lets the OS calendar remind while the app is closed. */
export function reminderICS(h: Habit, today: ISODate, uidHost = 'lifetrack.local'): string {
  const time = (h.reminder?.time ?? '09:00').replace(':', '') + '00';
  const sch = scheduleOn(h, today);
  const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const byday = sch.type === 'days' ? `;BYDAY=${sch.days.map((d) => days[d]).join(',')}` : '';
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LifeTrack//Habits//EN', 'BEGIN:VEVENT',
    `UID:${h.id}@${uidHost}`, `DTSTAMP:${today.replace(/-/g, '')}T000000Z`, `DTSTART:${today.replace(/-/g, '')}T${time}`,
    `RRULE:FREQ=${sch.type === 'days' ? 'WEEKLY' : 'DAILY'}${byday}`, `SUMMARY:${esc(h.name)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(h.name)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
