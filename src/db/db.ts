import Dexie, { type Table } from 'dexie';
import type {
  Account, Budget, Category, CustomFieldDef, FxRate, GroceryCustomItem, GroceryItem, GroceryList, GroceryTrip, Guest, Habit, HabitLog,
  Contact, Gift, Household, KV, Milestone, Partner, ModuleId, ModuleState, PriceRecord, Recurring, TimelineItem, Transaction, Vendor, Wedding, WeddingEvent, WeddingTask,
} from './types';

export const DB_NAME = 'lifetrack';
export const SCHEMA_VERSION = 3;

/** Version 1 index layout (first release). Kept so upgrades from v1 are tested. */
export const SCHEMA_V1: Record<string, string> = {
  kv: 'key',
  modules: 'id',
  customFields: 'id, entity',
  habits: 'id, order',
  habitLogs: 'id, habitId, date, [habitId+date]',
  accounts: 'id, order',
  categories: 'id, kind, order',
  transactions: 'id, date, accountId, toAccountId, categoryId, type, recurringId',
  budgets: 'id, categoryId',
  recurring: 'id',
  fxRates: 'id, [from+to], effectiveDate',
  weddings: 'id',
  weddingEvents: 'id, weddingId',
  timeline: 'id, eventId',
  weddingTasks: 'id, weddingId, eventId, dueDate',
  households: 'id, weddingId',
  guests: 'id, weddingId, householdId',
  vendors: 'id, weddingId',
  groceryLists: 'id, order',
  groceryItems: 'id, listId, catalogueId',
  groceryTrips: 'id, listId, date',
  groceryCustom: 'id, country',
};

/** Version 2: adds price history; habits move from a single `schedule` to dated `schedules`. */
export const SCHEMA_V2: Record<string, string> = { ...SCHEMA_V1, prices: 'id, key, date' };

/** Version 3: life milestones, Shagun network (contacts + gifts) and family-mode partner snapshots. */
export const SCHEMA_V3: Record<string, string> = { ...SCHEMA_V2, milestones: 'id, date, order', contacts: 'id, name', gifts: 'id, contactId, date', partners: 'id' };

export class LifeTrackDB extends Dexie {
  kv!: Table<KV, string>;
  modules!: Table<ModuleState, ModuleId>;
  customFields!: Table<CustomFieldDef, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  recurring!: Table<Recurring, string>;
  fxRates!: Table<FxRate, string>;
  weddings!: Table<Wedding, string>;
  weddingEvents!: Table<WeddingEvent, string>;
  timeline!: Table<TimelineItem, string>;
  weddingTasks!: Table<WeddingTask, string>;
  households!: Table<Household, string>;
  guests!: Table<Guest, string>;
  vendors!: Table<Vendor, string>;
  groceryLists!: Table<GroceryList, string>;
  groceryItems!: Table<GroceryItem, string>;
  groceryTrips!: Table<GroceryTrip, string>;
  groceryCustom!: Table<GroceryCustomItem, string>;
  prices!: Table<PriceRecord, string>;
  milestones!: Table<Milestone, string>;
  contacts!: Table<Contact, string>;
  gifts!: Table<Gift, string>;
  partners!: Table<Partner, string>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(2)
      .stores(SCHEMA_V2)
      .upgrade(async (tx) => {
        // v1 habits stored { schedule, createdAt } — convert to dated schedule history.
        await tx
          .table('habits')
          .toCollection()
          .modify((h: Record<string, unknown>) => {
            if (!Array.isArray(h.schedules)) {
              const start = typeof h.startDate === 'string' ? h.startDate : String(h.createdAt ?? '2000-01-01').slice(0, 10);
              const legacy = (h.schedule as Habit['schedules'][number]['schedule']) ?? { type: 'days', days: [0, 1, 2, 3, 4, 5, 6] };
              h.schedules = [{ from: start, schedule: legacy }];
              h.startDate = start;
              delete h.schedule;
            }
          });
        await tx.table('kv').put({ key: 'migratedFrom', value: 1 });
      });
    // v3 only adds tables; existing records are untouched.
    this.version(3).stores(SCHEMA_V3);
  }
}

export const MODULE_TABLES: Record<ModuleId, (keyof LifeTrackDB & string)[]> = {
  habits: ['habits', 'habitLogs'],
  finance: ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'fxRates'],
  wedding: ['weddings', 'weddingEvents', 'timeline', 'weddingTasks', 'households', 'guests', 'vendors'],
  grocery: ['groceryLists', 'groceryItems', 'groceryTrips', 'groceryCustom', 'prices'],
};

/** App-level tables that are not owned by a single module (deleting a module's data never touches them). */
export const SHARED_TABLES = ['milestones', 'contacts', 'gifts', 'partners'] as const;

export const ALL_TABLES = ['kv', 'modules', 'customFields', ...Object.values(MODULE_TABLES).flat(), ...SHARED_TABLES] as const;

export let db = new LifeTrackDB();

/** Test hook: swap the database (e.g. fresh name per test). */
export function setDB(next: LifeTrackDB): void {
  db = next;
}
