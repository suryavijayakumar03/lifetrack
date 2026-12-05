# Decision log

Each entry: the decision, why, and what was rejected. Newest last.

| # | Decision | Why | Rejected |
| --- | --- | --- | --- |
| 1 | **Installable PWA** (one codebase, web + install to home screen) | $0 budget, no store fees, works on iOS, Android and desktop | Native apps (Apple Developer fee $99/yr), Capacitor shell (needs store accounts to ship) |
| 2 | **Vite + React 19 + TypeScript strict** | Mature, widely known, fast builds, first-class PWA plugin | Next.js (server features unused), Svelte (smaller hiring pool) |
| 3 | **IndexedDB via Dexie 4** | Transactions, indexes, schema versions and live queries; Apache-2.0 | localStorage (5 MB, sync, no transactions), SQLite WASM (larger, OPFS support uneven on iOS) |
| 4 | **Workbox `generateSW`, `registerType: prompt`** | Precaches the whole app on first visit; new versions wait until the user taps Reload, so open tabs never run mixed versions | Auto-update (could swap code under an open form) |
| 5 | **Hash routing** | Static hosts with no rewrite rules; deep links work offline | History routing (needs 404 fallback on host) |
| 6 | **Money as integer minor units + ISO 4217 code** | Exact arithmetic; JPY 0, USD 2, KWD/BHD 3 decimals from `Intl` | Floats (0.1 + 0.2 drift), decimal library (extra dependency) |
| 7 | **Totals always grouped by currency**; converted totals only with a user-entered rate and date, labelled | No hidden FX source, no network | Live FX API (network + privacy + accuracy claims) |
| 8 | **Dates stored as ISO calendar dates** (`YYYY-MM-DD`), "today" computed in the user's chosen time zone | Habit history does not shift when travelling or across DST | Timestamps (shift by time zone) |
| 9 | **Backup: PBKDF2-SHA256 600k + AES-256-GCM**, header as AAD, WebCrypto only | Authenticated, standard, no dependencies; OWASP 2023 iteration guidance | Argon2 (needs WASM dependency), unencrypted JSON export |
| 10 | **Restore runs in a single IndexedDB transaction** with preview first; merge or replace | Atomic: a failure leaves the device unchanged; duplicates detected by backup ID | Streaming record-by-record restore |
| 11 | **Deterministic IDs for generated records** (`rec:<rule>:<date>`, `grocery:<trip>`) | Recurring generation and "save trip to Finance" are idempotent across tabs and retries | Random IDs + "already done" flags |
| 12 | **Modules are hidden, never auto-deleted**; delete needs typed confirmation listing record counts | Data safety | Delete on deactivate |
| 13 | **Free edition provider + entitlement interface** | Public build grants every module; store purchase can plug in later without touching modules | Paywall code in modules |
| 14 | **Grocery country packs as versioned JSON** with stable item IDs and native names/aliases | Translatable and region-specific independently; items keep IDs if a pack changes | Hard-coded lists, remote catalogue |
| 15 | **Region per grocery list, separate from language and currency** | A UK list can be priced in INR, written in English | Region tied to app locale |
| 16 | **Unit conversion only within the same dimension**; packages need a pack size | Never invents a conversion (e.g. cups of flour to grams) | Density tables |
| 17 | **Reminders: honest platform behaviour** — in-app badge plus downloadable `.ics` calendar reminder; web notifications only while the app can run | No push server ($0, no backend); iOS kills background timers | Push service (needs server + VAPID keys) |
| 18 | **Design: neutral Zinc base, Inter, one accent per module** (blue habits, green finance, rose wedding, amber grocery), dark mode, 44px targets | Calm, modern, readable; colour identifies modules at a glance | Heavy gradients/glassmorphism (contrast issues) |
| 19 | **No remote resources at all**: fonts self-hosted, strict CSP with `connect-src 'self'` | Privacy guarantee is enforceable, not just promised | Google Fonts, CDN scripts |
| 20 | **Host: GitHub Pages** via Actions | Free HTTPS on a github.io subdomain, works with the existing GitHub login, CI included | Cloudflare Pages / Netlify (need a separate login), Vercel (commercial-use limits on hobby plan) |
| 21 | **English only shipped; strings in `src/i18n/en.json`** generated from `scripts/en.mjs` | Translation-ready from day one without shipping unreviewed machine translations | Machine-translated packs |
| 22 | **Single JS bundle (~206 kB gzip)** precached | Simple, and fully offline after first load | Route splitting (deferred: all routes must be precached anyway) |
