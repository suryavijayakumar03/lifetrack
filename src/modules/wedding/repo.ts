import { db } from '../../db/db';
import { newId, nowISO } from '../../core/ids';
import { addDays, isValidISODate, type ISODate } from '../../core/dates';
import { cleanText } from '../../core/text';
import { TEMPLATES } from './domain';
import type { TimelineItem, WeddingEvent, WeddingTask } from '../../db/types';

export async function createWedding(opts: { name: string; date?: ISODate; currency: string; templateId: string }): Promise<string> {
  const tpl = TEMPLATES.find((t) => t.id === opts.templateId) ?? TEMPLATES[0]!;
  const date = opts.date && isValidISODate(opts.date) ? opts.date : undefined;
  const id = newId();
  const events: WeddingEvent[] = [];
  const timeline: TimelineItem[] = [];
  const tasks: WeddingTask[] = [];
  tpl.events.forEach((e, i) => {
    const ev: WeddingEvent = { id: newId(), weddingId: id, name: e.name, date: date ? addDays(date, -e.daysBefore) : undefined, startTime: e.time, order: i };
    events.push(ev);
    e.timeline?.forEach((t, k) => timeline.push({ id: newId(), eventId: ev.id, time: t.time, title: t.title, order: k }));
  });
  tpl.tasks.forEach((t, i) => tasks.push({ id: newId(), weddingId: id, title: t.title, dueDate: date ? addDays(date, -t.daysBefore) : undefined, done: false, order: i }));
  await db.transaction('rw', [db.weddings, db.weddingEvents, db.timeline, db.weddingTasks], async () => {
    await db.weddings.add({ id, name: cleanText(opts.name, 100) || 'Our wedding', date, currency: opts.currency, templateId: tpl.id, createdAt: nowISO() });
    await db.weddingEvents.bulkAdd(events);
    await db.timeline.bulkAdd(timeline);
    await db.weddingTasks.bulkAdd(tasks);
  });
  return id;
}

export async function deleteWedding(id: string): Promise<void> {
  await db.transaction('rw', [db.weddings, db.weddingEvents, db.timeline, db.weddingTasks, db.households, db.guests, db.vendors], async () => {
    const evIds = (await db.weddingEvents.where('weddingId').equals(id).toArray()).map((e) => e.id);
    await db.timeline.where('eventId').anyOf(evIds).delete();
    for (const t of [db.weddingEvents, db.weddingTasks, db.households, db.guests, db.vendors]) await t.where('weddingId').equals(id).delete();
    await db.weddings.delete(id);
  });
}

export async function deleteEvent(eventId: string): Promise<void> {
  await db.transaction('rw', [db.weddingEvents, db.timeline, db.guests, db.weddingTasks], async () => {
    const ev = await db.weddingEvents.get(eventId);
    if (!ev) return;
    await db.timeline.where('eventId').equals(eventId).delete();
    await db.guests.where('weddingId').equals(ev.weddingId).modify((g) => {
      delete g.rsvp[eventId];
    });
    await db.weddingTasks.where('eventId').equals(eventId).modify((t) => {
      delete t.eventId;
    });
    await db.weddingEvents.delete(eventId);
  });
}
