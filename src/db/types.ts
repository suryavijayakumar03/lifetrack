import type { ISODate } from '../core/dates';

export type ModuleId = 'habits' | 'finance' | 'wedding' | 'grocery';
export const MODULE_IDS: ModuleId[] = ['habits', 'finance', 'wedding', 'grocery'];

/** User's choice about a module. Separate from access rights (entitlements) and from data. */
export interface ModuleState {
  id: ModuleId;
  status: 'inactive' | 'active' | 'hidden';
  order: number;
  activatedAt?: string;
}

export interface Prefs {
  language: string; // UI language (translation file)
  numberLocale: string; // number/date formatting locale, e.g. en-IN
  country: string; // ISO 3166-1 alpha-2
  timeZone: string;
  currency: string; // default currency for new records
  dateFormat: 'locale' | 'iso' | 'dmy' | 'mdy';
  weekStart: number; // 0 Sun .. 6 Sat
  theme: 'system' | 'light' | 'dark';
  dashboard: { hiddenWidgets: string[] };
  groceryCountry: string; // default shopping region for new lists
}

export interface KV<T = unknown> {
  key: string;
  value: T;
}

export type CustomFieldType = 'text' | 'number' | 'date' | 'boolean' | 'select';
export interface CustomFieldDef {
  id: string;
  entity: 'transaction' | 'guest' | 'vendor' | 'habit' | 'groceryItem';
  label: string;
  type: CustomFieldType;
  options?: string[];
  archivedAt?: string;
  order: number;
}
export type CustomValues = Record<string, string | number | boolean | null>;

// ---------- Habits ----------
export type HabitSchedule = { type: 'days'; days: number[] } | { type: 'weekly'; perWeek: number };
export interface Habit {
  id: string;
  name: string;
  kind: 'check' | 'numeric';
  unit?: string;
  target: number; // 1 for check habits
  /** Schedule history: each entry applies from `from` (inclusive) until the next entry. */
  schedules: { from: ISODate; schedule: HabitSchedule }[];
  startDate: ISODate;
  color: string;
  emoji?: string;
  reminder?: { enabled: boolean; time: string };
  archivedAt?: string;
  order: number;
  createdAt: string;
  custom?: CustomValues;
}
export interface HabitLog {
  id: string; // `${habitId}:${date}`
  habitId: string;
  date: ISODate;
  value: number;
  note?: string;
  updatedAt: string;
}

// ---------- Finance ----------
export interface Account {
  id: string;
  name: string;
  type: 'cash' | 'bank' | 'card' | 'wallet' | 'savings' | 'other';
  currency: string;
  openingMinor: number;
  archivedAt?: string;
  order: number;
  createdAt: string;
}
export interface Category {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  color: string;
  archivedAt?: string;
  order: number;
}
export interface Transaction {
  id: string;
  type: 'income' | 'expense' | 'transfer';
  accountId: string;
  toAccountId?: string;
  amountMinor: number; // positive, in account currency
  toAmountMinor?: number; // transfers between currencies
  currency: string;
  toCurrency?: string;
  date: ISODate;
  categoryId?: string;
  payee?: string;
  note?: string;
  tags: string[];
  recurringId?: string;
  /** cross-module provenance, e.g. { module: 'grocery', ref: tripId } */
  source?: { module: ModuleId; ref: string };
  custom?: CustomValues;
  createdAt: string;
  updatedAt: string;
}
export interface Budget {
  id: string; // `${categoryId}:${currency}`
  categoryId: string;
  currency: string;
  amountMinor: number; // monthly limit
}
export interface Recurring {
  id: string;
  name: string;
  type: 'income' | 'expense';
  accountId: string;
  amountMinor: number;
  currency: string;
  categoryId?: string;
  payee?: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  startDate: ISODate;
  endDate?: ISODate;
  /** occurrence dates the user deleted; never regenerated */
  skipped: ISODate[];
  paused?: boolean;
  createdAt: string;
}
export interface FxRate {
  id: string;
  from: string;
  to: string;
  rate: string; // decimal string, 1 from = rate to
  effectiveDate: ISODate;
}

// ---------- Wedding ----------
export interface Wedding {
  id: string;
  name: string;
  date?: ISODate;
  currency: string;
  templateId?: string;
  createdAt: string;
}
export interface WeddingEvent {
  id: string;
  weddingId: string;
  name: string;
  date?: ISODate;
  startTime?: string;
  venue?: string;
  notes?: string;
  order: number;
}
export interface TimelineItem {
  id: string;
  eventId: string;
  time: string;
  title: string;
  owner?: string;
  order: number;
}
export interface WeddingTask {
  id: string;
  weddingId: string;
  eventId?: string;
  title: string;
  dueDate?: ISODate;
  done: boolean;
  notes?: string;
  order: number;
}
export interface Household {
  id: string;
  weddingId: string;
  name: string;
  address?: string;
  invitationSent?: boolean;
}
export type RSVP = 'pending' | 'accepted' | 'declined' | 'maybe';
export interface Guest {
  id: string;
  weddingId: string;
  householdId?: string;
  name: string;
  email?: string;
  phone?: string;
  side?: string;
  dietary?: string;
  /** eventId -> RSVP. Presence of a key means invited to that event. */
  rsvp: Record<string, RSVP>;
  custom?: CustomValues;
}
export interface VendorPayment {
  id: string;
  label: string;
  amountMinor: number;
  dueDate?: ISODate;
  paidDate?: ISODate;
}
export interface Vendor {
  id: string;
  weddingId: string;
  name: string;
  category: string;
  contact?: string;
  estimateMinor: number; // budgeted / estimated cost
  quoteMinor?: number; // latest quote
  contracted: boolean; // committed when booked
  contractMinor?: number; // agreed total once contracted
  payments: VendorPayment[];
  notes?: string;
  custom?: CustomValues;
}

// ---------- Grocery ----------
export interface GroceryList {
  id: string;
  name: string;
  kind: 'household' | 'store' | 'market' | 'occasion' | 'week' | 'other';
  country: string; // pack id: 'IN','US','GB','JP','AE' or 'GENERIC' or any ISO code (falls back to generic)
  currency: string;
  /** Where this list is usually bought; saved with every price entered (price memory). */
  store?: string;
  archivedAt?: string;
  order: number;
  createdAt: string;
}
export interface GroceryItem {
  id: string;
  listId: string;
  name: string; // saved as typed/selected; never rewritten by catalogue updates
  catalogueId?: string;
  qty: number;
  unit: string;
  packSize?: { qty: number; unit: string };
  category: string;
  brand?: string;
  notes?: string;
  estMinor?: number; // estimated line price
  actualMinor?: number; // actual line price
  checked: boolean;
  order: number;
  createdAt: string;
}
export interface GroceryTrip {
  id: string;
  listId: string;
  listName: string;
  date: ISODate;
  currency: string;
  country: string;
  items: Omit<GroceryItem, 'listId' | 'order' | 'checked'>[];
  estMinor: number;
  actualMinor: number;
  unpricedCount: number;
  financeTxId?: string;
  completedAt: string;
}
export interface GroceryCustomItem {
  id: string;
  country: string; // '*' = all regions
  name: string;
  aliases: string[];
  category: string;
  unit: string;
  catalogueId?: string; // overrides/extends a catalogue entry
  hidden?: boolean; // hide a catalogue suggestion
}
export interface PriceRecord {
  id: string;
  key: string; // catalogueId or normalized name
  currency: string;
  minor: number;
  qty: number;
  unit: string;
  date: ISODate;
  /** Store name at the time the price was recorded (v3+). */
  store?: string;
}

// ---------- Life milestones (cross-module, v3) ----------
export type MilestoneKind = 'wedding' | 'travel' | 'home' | 'baby' | 'education' | 'career' | 'vehicle' | 'retirement' | 'health' | 'custom';
export interface Milestone {
  id: string;
  title: string;
  kind: MilestoneKind;
  /** Target date. Optional: some goals have no fixed date yet. */
  date?: ISODate;
  emoji?: string;
  notes?: string;
  /** Habits that move this milestone forward. */
  habitIds: string[];
  /** Savings goal. Progress comes from a linked Finance account balance, or a manual amount. */
  savings?: { targetMinor: number; currency: string; accountId?: string; savedMinor?: number };
  /** Links a milestone to a Wedding Planner plan. */
  weddingId?: string;
  doneAt?: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

// ---------- Shagun network (v3) ----------
export interface ContactDate {
  id: string;
  kind: 'birthday' | 'anniversary' | 'other';
  label?: string;
  month: number; // 1-12
  day: number; // 1-31
  year?: number;
}
export interface Contact {
  id: string;
  name: string;
  relation?: string;
  notes?: string;
  dates: ContactDate[];
  createdAt: string;
  updatedAt: string;
}
export interface Gift {
  id: string;
  contactId: string;
  direction: 'given' | 'received';
  /** Cash value in minor units. Item gifts may record an estimated value. */
  amountMinor: number;
  currency: string;
  occasion: string;
  date: ISODate;
  item?: string;
  note?: string;
  createdAt: string;
}

// ---------- Family mode (v3) ----------
/** A read-only snapshot of a family member's shared data, received via an encrypted packet. */
export interface PartnerHabit {
  name: string;
  emoji?: string;
  color: string;
  kind: 'check' | 'numeric';
  target: number;
  unit?: string;
  streak: number;
  rate30: number;
  /** Last 14 days: date -> value */
  recent: Record<string, number>;
}
export interface Partner {
  id: string; // the member's random id
  name: string;
  syncedAt: string;
  packetCreatedAt: string;
  habits?: PartnerHabit[];
}
