import { beforeEach, describe, expect, it } from 'vitest';
import { rsvpSummary, weddingBudget, TEMPLATES } from '../../src/modules/wedding/domain';
import { createWedding, deleteEvent } from '../../src/modules/wedding/repo';
import { db, LifeTrackDB, setDB } from '../../src/db/db';
import type { Guest, Vendor } from '../../src/db/types';

beforeEach(async () => {
  setDB(new LifeTrackDB('test-' + Math.random()));
  await db.open();
});

const v = (o: Partial<Vendor>): Vendor => ({ id: Math.random().toString(), weddingId: 'w', name: 'v', category: 'x', estimateMinor: 0, contracted: false, payments: [], ...o });

describe('wedding budget', () => {
  it('computes estimated, committed, paid and remaining', () => {
    const b = weddingBudget([
      v({ estimateMinor: 500000, contracted: true, contractMinor: 550000, payments: [{ id: 'p', label: 'deposit', amountMinor: 100000, paidDate: '2026-10-01' }, { id: 'q', label: 'final', amountMinor: 450000, dueDate: '2026-11-01' }] }),
      v({ estimateMinor: 200000 }),
    ], '2026-12-06');
    expect(b).toMatchObject({ estimated: 700000, committed: 550000, paid: 100000, remaining: 450000, uncommitted: 200000 });
    expect(b.overdue).toHaveLength(1);
  });
  it('summarises RSVPs per event and overall', () => {
    const g = (rsvp: Guest['rsvp']): Guest => ({ id: Math.random().toString(), weddingId: 'w', name: 'g', rsvp });
    const guests = [g({ a: 'accepted', b: 'declined' }), g({ a: 'pending' }), g({ b: 'maybe' }), g({})];
    expect(rsvpSummary(guests, 'a')).toEqual({ invited: 2, accepted: 1, declined: 0, maybe: 0, pending: 1 });
    expect(rsvpSummary(guests)).toEqual({ invited: 3, accepted: 1, declined: 0, maybe: 1, pending: 1 });
  });
  it('creates multi-event weddings from templates and keeps RSVPs consistent on delete', async () => {
    const id = await createWedding({ name: 'A & B', date: '2027-02-14', currency: 'INR', templateId: 'hindu' });
    const events = await db.weddingEvents.where('weddingId').equals(id).sortBy('order');
    expect(events.map((e) => e.name)).toContain('Sangeet');
    expect(events.find((e) => e.name === 'Mehendi')?.date).toBe('2027-02-12');
    expect(await db.weddingTasks.where('weddingId').equals(id).count()).toBeGreaterThan(5);
    await db.guests.add({ id: 'g', weddingId: id, name: 'Guest', rsvp: { [events[0]!.id]: 'accepted', [events[1]!.id]: 'pending' } });
    await deleteEvent(events[0]!.id);
    expect(Object.keys((await db.guests.get('g'))!.rsvp)).toEqual([events[1]!.id]);
  });
  it('ships a blank template and several cultural templates', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(expect.arrayContaining(['blank', 'civil', 'church', 'hindu', 'muslim', 'jewish', 'chinese', 'nigerian']));
  });
});
