/**
 * Wedding budget definitions (shown in the UI):
 * - Estimated: what you expect to spend — each vendor's estimate.
 * - Committed: what you have agreed to pay — contract totals of booked vendors.
 * - Paid: payments marked as paid.
 * - Remaining: committed minus paid (still owed on booked vendors).
 * - Uncommitted: estimates for vendors not booked yet.
 * Works independently of the Finance module.
 */
import { addMinor } from '../../core/money';
import type { Guest, RSVP, Vendor, VendorPayment } from '../../db/types';
import type { ISODate } from '../../core/dates';

export interface WeddingBudget {
  estimated: number;
  committed: number;
  paid: number;
  remaining: number;
  uncommitted: number;
  overdue: VendorPayment[];
}

export function vendorCommitted(v: Vendor): number {
  return v.contracted ? (v.contractMinor ?? v.quoteMinor ?? v.estimateMinor) : 0;
}

export function vendorPaid(v: Vendor): number {
  return v.payments.reduce((s, p) => (p.paidDate ? addMinor(s, p.amountMinor) : s), 0);
}

export function weddingBudget(vendors: Vendor[], today: ISODate): WeddingBudget {
  let estimated = 0, committed = 0, paid = 0, uncommitted = 0;
  const overdue: VendorPayment[] = [];
  for (const v of vendors) {
    estimated = addMinor(estimated, v.estimateMinor);
    committed = addMinor(committed, vendorCommitted(v));
    paid = addMinor(paid, vendorPaid(v));
    if (!v.contracted) uncommitted = addMinor(uncommitted, v.estimateMinor);
    for (const p of v.payments) if (!p.paidDate && p.dueDate && p.dueDate < today) overdue.push(p);
  }
  return { estimated, committed, paid, remaining: committed - paid, uncommitted, overdue };
}

export interface RsvpSummary {
  invited: number;
  accepted: number;
  declined: number;
  maybe: number;
  pending: number;
}

export function rsvpSummary(guests: Guest[], eventId?: string): RsvpSummary {
  const s: RsvpSummary = { invited: 0, accepted: 0, declined: 0, maybe: 0, pending: 0 };
  for (const g of guests) {
    const statuses: RSVP[] = eventId ? (g.rsvp[eventId] ? [g.rsvp[eventId]!] : []) : Object.values(g.rsvp);
    if (!statuses.length) continue;
    s.invited++;
    // For "all events": a guest counts as accepted if they accepted any event.
    const st: RSVP = eventId ? statuses[0]! : statuses.includes('accepted') ? 'accepted' : statuses.includes('maybe') ? 'maybe' : statuses.includes('pending') ? 'pending' : 'declined';
    s[st]++;
  }
  return s;
}

export interface TemplateEvent {
  name: string;
  daysBefore: number; // relative to the main wedding date
  time?: string;
  timeline?: { time: string; title: string }[];
}
export interface WeddingTemplate {
  id: string;
  name: string;
  description: string;
  events: TemplateEvent[];
  tasks: { title: string; daysBefore: number; event?: string }[];
}

const COMMON_TASKS = [
  { title: 'Agree on overall budget', daysBefore: 365 },
  { title: 'Draft guest list', daysBefore: 330 },
  { title: 'Book venue(s)', daysBefore: 300 },
  { title: 'Book photographer / videographer', daysBefore: 270 },
  { title: 'Send save-the-dates', daysBefore: 200 },
  { title: 'Arrange attire and fittings', daysBefore: 150 },
  { title: 'Send invitations', daysBefore: 90 },
  { title: 'Chase outstanding RSVPs', daysBefore: 30 },
  { title: 'Confirm final numbers with caterer', daysBefore: 14 },
  { title: 'Final payments to vendors', daysBefore: 7 },
];

/**
 * Starter templates. Customs vary widely between families, regions and communities —
 * every template is a fully editable starting point, not a rule.
 */
export const TEMPLATES: WeddingTemplate[] = [
  { id: 'blank', name: 'Blank', description: 'Start from scratch with a single event.', events: [{ name: 'Wedding', daysBefore: 0 }], tasks: [] },
  {
    id: 'civil', name: 'Civil ceremony', description: 'Registry or courthouse ceremony followed by a meal.',
    events: [{ name: 'Civil ceremony', daysBefore: 0, time: '11:00' }, { name: 'Celebration meal', daysBefore: 0, time: '13:00' }],
    tasks: [{ title: 'Give notice / book registry appointment', daysBefore: 90 }, { title: 'Gather identity documents for registration', daysBefore: 60 }, ...COMMON_TASKS.slice(0, 2), ...COMMON_TASKS.slice(6)],
  },
  {
    id: 'church', name: 'Christian church wedding', description: 'Rehearsal, church ceremony and reception.',
    events: [
      { name: 'Rehearsal dinner', daysBefore: 1, time: '19:00' },
      { name: 'Church ceremony', daysBefore: 0, time: '14:00', timeline: [{ time: '13:30', title: 'Guests arrive' }, { time: '14:00', title: 'Processional' }, { time: '14:45', title: 'Recessional & photos' }] },
      { name: 'Reception', daysBefore: 0, time: '17:00', timeline: [{ time: '17:00', title: 'Drinks' }, { time: '18:30', title: 'Dinner & speeches' }, { time: '20:30', title: 'First dance' }] },
    ],
    tasks: [{ title: 'Meet officiant / marriage preparation', daysBefore: 180 }, { title: 'Choose readings and music', daysBefore: 60 }, ...COMMON_TASKS],
  },
  {
    id: 'hindu', name: 'Hindu multi-day wedding', description: 'Common North and South Indian events — rename or remove to match your family’s customs.',
    events: [
      { name: 'Engagement (Sagai)', daysBefore: 60 },
      { name: 'Mehendi', daysBefore: 2, time: '16:00' },
      { name: 'Sangeet', daysBefore: 1, time: '19:00' },
      { name: 'Haldi', daysBefore: 0, time: '08:00' },
      { name: 'Wedding ceremony (Vivah)', daysBefore: 0, time: '18:00', timeline: [{ time: '17:00', title: 'Baraat arrives' }, { time: '18:00', title: 'Jaimala' }, { time: '19:00', title: 'Pheras' }, { time: '21:00', title: 'Vidaai' }] },
      { name: 'Reception', daysBefore: -1, time: '19:00' },
    ],
    tasks: [{ title: 'Fix muhurat with family priest', daysBefore: 240 }, { title: 'Book mehendi artist', daysBefore: 90 }, { title: 'Plan sangeet performances', daysBefore: 45 }, ...COMMON_TASKS],
  },
  {
    id: 'muslim', name: 'Muslim wedding', description: 'Nikah and Walima, with optional pre-wedding events.',
    events: [{ name: 'Mehndi', daysBefore: 2 }, { name: 'Nikah', daysBefore: 0, time: '15:00' }, { name: 'Walima', daysBefore: -1, time: '19:00' }],
    tasks: [{ title: 'Arrange officiant (imam / qazi)', daysBefore: 120 }, { title: 'Agree mahr', daysBefore: 90 }, { title: 'Arrange witnesses', daysBefore: 30 }, ...COMMON_TASKS],
  },
  {
    id: 'jewish', name: 'Jewish wedding', description: 'Ketubah signing, chuppah ceremony and reception.',
    events: [{ name: 'Aufruf', daysBefore: 2 }, { name: 'Ketubah signing & Bedeken', daysBefore: 0, time: '16:00' }, { name: 'Chuppah', daysBefore: 0, time: '17:00' }, { name: 'Reception', daysBefore: 0, time: '18:30' }],
    tasks: [{ title: 'Meet rabbi / officiant', daysBefore: 240 }, { title: 'Commission ketubah', daysBefore: 120 }, ...COMMON_TASKS],
  },
  {
    id: 'chinese', name: 'Chinese wedding', description: 'Betrothal gifts, tea ceremony and banquet.',
    events: [{ name: 'Guo Da Li (betrothal gifts)', daysBefore: 30 }, { name: 'Tea ceremony', daysBefore: 0, time: '10:00' }, { name: 'Wedding banquet', daysBefore: 0, time: '19:00' }],
    tasks: [{ title: 'Choose an auspicious date', daysBefore: 300 }, { title: 'Prepare betrothal gifts', daysBefore: 45 }, { title: 'Prepare red packets', daysBefore: 14 }, ...COMMON_TASKS],
  },
  {
    id: 'nigerian', name: 'Nigerian traditional + white wedding', description: 'Traditional engagement and church or court wedding.',
    events: [{ name: 'Introduction', daysBefore: 90 }, { name: 'Traditional engagement', daysBefore: 1, time: '12:00' }, { name: 'White wedding', daysBefore: 0, time: '11:00' }, { name: 'Reception', daysBefore: 0, time: '15:00' }],
    tasks: [{ title: 'Obtain bride price list from family', daysBefore: 120 }, { title: 'Choose aso ebi fabric', daysBefore: 120 }, ...COMMON_TASKS],
  },
];

export function guestsCSVRows(guests: Guest[], events: { id: string; name: string }[], households: Map<string, string>): { headers: string[]; rows: unknown[][] } {
  return {
    headers: ['Name', 'Household', 'Side', 'Email', 'Phone', 'Dietary', ...events.map((e) => `RSVP: ${e.name}`)],
    rows: guests.map((g) => [g.name, g.householdId ? households.get(g.householdId) ?? '' : '', g.side ?? '', g.email ?? '', g.phone ?? '', g.dietary ?? '', ...events.map((e) => g.rsvp[e.id] ?? 'not invited')]),
  };
}
