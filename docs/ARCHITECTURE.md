# Architecture

## Overview

LifeTrack is a static single-page app. All code, fonts and catalogue data ship in the build and are precached by a service worker on first visit. All user data lives in one IndexedDB database (`lifetrack`) on the device.

```
index.html (strict CSP)
 └─ src/main.tsx ── service worker registration (src/platform/sw.ts)
     └─ AppProvider (src/app/context.tsx): prefs, today-in-time-zone, money/date formatters, theme
         └─ Hash router (src/app/App.tsx)
             ├─ Layout: sidebar (desktop) / bottom bar (mobile), update + offline banners
             ├─ Dashboard, Module library, Settings, Backup, Install, Privacy, Help
             └─ Modules (each guarded: an inactive module's routes redirect to the library)
                 ├─ src/modules/habits   domain.ts (pure) · repo.ts (DB) · HabitsPage.tsx
                 ├─ src/modules/finance  domain.ts · repo.ts · FinancePage.tsx
                 ├─ src/modules/wedding  domain.ts · repo.ts · WeddingPage.tsx
                 └─ src/modules/grocery  catalogue.ts · packs/*.json · repo.ts · GroceryPage.tsx
```

Layers:

- `src/core`: dependency-free helpers (money, dates, CSV, units, text search, crypto, backup). Fully unit tested.
- `src/db`: record types and the Dexie schema.
- `src/modules/*/domain.ts`: pure functions (streaks, balances, budgets, RSVP summaries, totals). No DB access, so they are easy to test.
- `src/modules/*/repo.ts`: all writes, each in a transaction, with validation at the point of entry.
- `src/ui`: accessible primitives (Field with label/hint/error wiring, native `<dialog>` Modal, ConfirmDialog with typed confirmation, Segmented radiogroup, Toggle switch, undo toasts, custom fields).
- `src/platform`: service worker, install prompts, storage persistence, notifications, entitlements.
- `src/i18n`: `t()` / `tp()` (plural) lookup. Strings live in `en.json`, generated from `scripts/en.mjs`.

Modules never import each other's pages. The only cross-module write is **Grocery → Finance** ("save trip as expense"), done through `finance/repo.ts` and only when Finance is active; Grocery works with Finance hidden.

## Data model

All IDs are strings and stable (never reused). Dates are ISO calendar dates (`YYYY-MM-DD`); timestamps are ISO strings. Money is `{ amountMinor: number (integer), currency: 'ISO 4217' }`.

| Table | Key fields | Notes |
| --- | --- | --- |
| `kv` | `key` | `prefs` (language, country, time zone, currency, date format, week start, theme, dashboard order/hidden widgets), `lastBackup`, `importedBackups` |
| `modules` | `id` (habits/finance/wedding/grocery), `status` active/hidden/inactive, `order` | |
| `customFields` | `id`, `entity`, `type` text/number/date/boolean/select, `required`, `options` | Values stored in each record's `custom` map by field ID, so renaming a field keeps data |
| `habits` | `id`, `kind` check/numeric, `unit`, `target`, `schedules[] {from, schedule}`, `startDate`, `reminderTime`, `archived` | Dated schedule history: a schedule change applies only from its `from` date |
| `habitLogs` | `id = habitId:date`, `value`, `note` | One log per habit per day by construction |
| `accounts` | `id`, `currency`, `openingMinor`, `archived` | |
| `categories` | `id`, `kind` income/expense, `name`, `color` | |
| `transactions` | `id`, `type` income/expense/transfer, `date`, `accountId`, `toAccountId`, `amountMinor`, `toAmountMinor` (cross-currency transfer), `categoryId`, `tags`, `recurringId`, `source` | Recurring IDs `rec:<ruleId>:<date>`; grocery IDs `grocery:<tripId>` |
| `budgets` | `id = categoryId:currency`, `limitMinor` | Monthly |
| `recurring` | `id`, frequency, interval, `anchorDay`, `start`, `end`, `skipped[]` | Deleting a generated occurrence records it in `skipped` so it is not recreated |
| `fxRates` | `from`, `to`, `rate` (decimal string), `effectiveDate` | User-entered only |
| `weddings`, `weddingEvents`, `timeline` | wedding → events → timeline items | |
| `weddingTasks` | `weddingId`, `eventId?`, `dueDate`, `done` | |
| `households`, `guests` | guest `rsvp: { [eventId]: pending/accepted/declined/maybe }`, `invited[]`, dietary, plus-ones | Deleting an event removes its RSVP keys in the same transaction |
| `vendors` | `quoteMinor`, `contractedMinor`, `payments[] {date, amountMinor, kind deposit/payment}` | Estimated = planned budget lines; Committed = contracted amounts; Paid = sum of payments; Remaining = Committed − Paid |
| `groceryLists` | `country` (pack), `currency`, `archived` | Region independent of language/currency |
| `groceryItems` | `catalogueId?`, `name`, `qty`, `unit`, `packSize?`, `category`, `brand`, `estMinor`, `actualMinor`, `checked` | |
| `groceryTrips` | `listId`, `date`, totals, `expenseTxId?` | `expenseTxId` set once: saving twice is refused |
| `groceryCustom` | user catalogue items per country | |
| `prices` | `key = catalogueId|name + unit`, `date`, `amountMinor`, `currency`, `listId` | Past prices shown with dates |

## Schema versions and migrations

`src/db/db.ts` declares every version. Rules:

1. Never edit an existing version's index layout. Add `this.version(n + 1).stores(...)` with an `.upgrade()` that rewrites records.
2. Keep the old layout exported (`SCHEMA_V1`) so `tests/unit/backup.test.ts` can build a v1 database, upgrade it, and check the records.
3. Backups carry `schemaVersion`. `src/core/backup.ts` upgrades older payloads (for example `migrateHabitV1`) before validation, so a v1 backup restores into v2.
4. Open tabs on the old version receive Dexie's `versionchange`; the app closes the connection and shows "Updated in another tab — reload" instead of blocking the upgrade.

Current: v1 (first release) → v2 (adds `prices`; habit `schedule` → dated `schedules[]`).

## Service worker and updates

- `vite-plugin-pwa` (`generateSW`) precaches every built file, including fonts and grocery packs (~1 MB).
- First visit: the "Offline setup finished" toast and the sidebar "offline ready" dot appear once precaching completes.
- New deploy: the new worker installs in the background and **waits**. Every open tab shows "A new version is ready — Reload". Tapping it activates the worker and reloads all tabs, so tabs never run mixed versions against one database.

## Adding a grocery country pack

1. Copy `src/modules/grocery/packs/GENERIC.json` to `<ISO-3166 alpha-2>.json` (e.g. `DE.json`).
2. Set `"country"`, `"version"` (semver), and per item: stable `id` (`category.item`, reuse IDs from other packs for the same product), English `name`, `local` (native script name), `aliases` (search terms, any script), `category`, default `unit` from `src/core/units.ts`, optional `packSize` for packaged units. Set `"preferLocal": true` to display native names by default (as in JP).
3. Add the country to `PACK_COUNTRIES` in `src/app/store.ts`.
4. `npm test` — the `country packs` test validates every pack (unique IDs, known units, categories).
5. Changing a pack never rewrites saved items: items keep their own name/unit, and `catalogueId` only links to the pack for suggestions and price history.

## Adding a language

1. Copy `src/i18n/en.json` to `<lang>.json` and translate values (keep `{placeholders}`; plural keys use `_one`/`_other`).
2. Import it in `src/i18n/index.ts` and add the code to `SHIPPED_LANGUAGES`.
3. RTL languages (ar, he, fa, ur) set `dir="rtl"` automatically; layout uses logical properties (`ms-`, `me-`, `start-`).

## Entitlements

`src/platform/entitlements.ts` defines `EntitlementProvider { status(moduleId), purchase(moduleId), restore() }`. The public build uses `FreeEditionProvider` (every module granted). `SimulatedStoreProvider` drives tests for pending, cancelled, granted, refunded/revoked and offline-grace states. See [NATIVE-AND-PAID.md](NATIVE-AND-PAID.md).
