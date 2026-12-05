import { db } from '../../db/db';
import type { Habit, HabitLog } from '../../db/types';
import { newId, nowISO } from '../../core/ids';
import { isValidISODate, isValidTime, type ISODate } from '../../core/dates';
import { cleanText } from '../../core/text';

export type HabitInput = Omit<Habit, 'id' | 'createdAt' | 'order'>;

export function validateHabit(h: Partial<HabitInput>): string[] {
  const errs: string[] = [];
  if (!h.name || !cleanText(h.name, 80).trim()) errs.push('name');
  if (h.kind === 'numeric' && (!h.target || !(h.target > 0) || h.target > 1e6)) errs.push('target');
  if (!h.schedules?.length) errs.push('schedule');
  for (const s of h.schedules ?? []) {
    if (!isValidISODate(s.from)) errs.push('schedule');
    if (s.schedule.type === 'days' && s.schedule.days.length === 0) errs.push('days');
    if (s.schedule.type === 'weekly' && !(s.schedule.perWeek >= 1 && s.schedule.perWeek <= 7)) errs.push('perWeek');
  }
  if (h.reminder?.enabled && !isValidTime(h.reminder.time)) errs.push('reminder');
  return [...new Set(errs)];
}

export async function createHabit(input: HabitInput): Promise<string> {
  const errs = validateHabit(input);
  if (errs.length) throw new Error('invalid:' + errs.join(','));
  const id = newId();
  const order = (await db.habits.count()) + 1;
  await db.habits.add({ ...input, name: cleanText(input.name, 80).trim(), id, order, createdAt: nowISO() });
  return id;
}

export async function updateHabit(id: string, patch: Partial<Habit>): Promise<void> {
  const cur = await db.habits.get(id);
  if (!cur) return;
  const next = { ...cur, ...patch };
  const errs = validateHabit(next);
  if (errs.length) throw new Error('invalid:' + errs.join(','));
  await db.habits.put({ ...next, name: cleanText(next.name, 80).trim() });
}

/** Set (or clear with null) a day's value. Works for any past date (backfill). */
export async function setLog(habitId: string, date: ISODate, value: number | null, note?: string): Promise<void> {
  if (!isValidISODate(date)) throw new Error('invalid date');
  const id = `${habitId}:${date}`;
  if (value === null || value <= 0) {
    await db.habitLogs.delete(id);
    return;
  }
  if (!Number.isFinite(value) || value > 1e7) throw new Error('invalid value');
  const log: HabitLog = { id, habitId, date, value, updatedAt: nowISO(), ...(note ? { note: cleanText(note, 300) } : {}) };
  await db.habitLogs.put(log);
}

export async function deleteHabit(id: string): Promise<{ habit: Habit; logs: HabitLog[] } | undefined> {
  return db.transaction('rw', db.habits, db.habitLogs, async () => {
    const habit = await db.habits.get(id);
    if (!habit) return undefined;
    const logs = await db.habitLogs.where('habitId').equals(id).toArray();
    await db.habitLogs.where('habitId').equals(id).delete();
    await db.habits.delete(id);
    return { habit, logs };
  });
}

export async function restoreHabit(snap: { habit: Habit; logs: HabitLog[] }): Promise<void> {
  await db.transaction('rw', db.habits, db.habitLogs, async () => {
    await db.habits.put(snap.habit);
    await db.habitLogs.bulkPut(snap.logs);
  });
}
