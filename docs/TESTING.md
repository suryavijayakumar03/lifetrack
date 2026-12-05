# Testing and acceptance

Run everything: `npm run verify` (lint, typecheck, unit, build, E2E).

**Environment labels.** "Desktop Chromium" = Playwright's bundled Chromium on macOS. "Mobile emulation" = Chromium with a Pixel 7 viewport, touch and user agent. **Neither is a real phone.** No real iOS or Android device was used in this release; see [PLATFORMS.md](PLATFORMS.md).

## Results for release 1.0.0 (2026-12-06)

| Gate | Result |
| --- | --- |
| ESLint (zero warnings) | Pass |
| TypeScript strict | Pass |
| Unit + integration (Vitest, fake IndexedDB) | 70 / 70 pass, 9 files |
| Production build | Pass (JS 684 kB, 206 kB gzip; precache ~1 MB) |
| E2E local (`npm run preview`) | 15 / 15 pass (10 desktop Chromium, 5 mobile emulation) |
| E2E against live URL | See [OPERATIONS.md](OPERATIONS.md#live-verification) |
| `npm audit --omit=dev` | 0 vulnerabilities |

## Acceptance tests (E2E, `tests/e2e`)

| Test | Verifies |
| --- | --- |
| activate Habits + Finance now, Wedding + Grocery later; hiding preserves records | Onboarding, module library activate/hide/re-enable, check-in and numeric habits, expense in USD, data kept when hidden and back after re-enable |
| wedding: template, guests, RSVP and payments | Wedding from cultural template (multi-event), households, guests, per-event RSVP, vendor quote/contract/deposit, budget definitions |
| grocery: native-script search, check-off, trip to Finance once | Search in Hindi script, check-off with undo, complete trip, save to Finance with preview, second save refused |
| grocery works with Finance inactive; RTL Arabic items | Grocery independent of Finance, Arabic items render RTL and keep their native name |
| cold start in airplane mode, create/edit in all four modules, settings persist | First visit online, then offline: new tab cold start, onboarding, create in all four modules, edit, dark theme, close and reopen offline, everything persists |
| encrypted backup restores into a fresh profile; wrong passphrase and corrupt files are safe | Backup file contains no plaintext; corrupt file and wrong passphrase rejected with no change; correct restore merges; duplicate import flagged and writes 0 |
| workflows make no third-party requests and send no records | Every request same-origin; no record text in any URL or body |
| no serious accessibility violations on main screens | axe-core (WCAG 2.1 A/AA) on dashboard, all four modules, library, settings, backup and install pages |
| keyboard: skip link and quick-add with arrow keys | Skip link focus, combobox keyboard navigation |
| installable manifest, service worker and CSP | Manifest fields and icons, SW registers and controls, CSP present and strict |

## Unit and integration tests (`tests/unit`)

- **money**: zero/two/three-decimal currencies, exact parsing (no float drift, 0.1 + 0.2), locale formatting, per-currency totals never mixed, user-rate conversion with half-away-from-zero rounding.
- **dates**: leap days, DST transitions, month-end clamping, weekdays and week starts, "today" per time zone.
- **csv / units / text**: formula injection, BOM/CRLF, fractions and locale decimals, compatible-unit conversion only, pack size required, native-script search normalisation.
- **habits**: streaks with rest days, misses and backfill, numeric targets, schedule changes from effective date, weekly goals, time-zone independence, leap days, longest streak and completion rate, `.ics` reminder file.
- **finance**: transfers excluded from income/expense, cross-currency transfers, converted totals only with user rates, budgets, monthly recurrence clamping, filters, idempotent recurring generation respecting deleted occurrences, validation, CSV export.
- **wedding**: estimated/committed/paid/remaining, RSVP summaries, template creation and RSVP consistency on event delete.
- **grocery**: pack validation (IN, US, GB, JP, AE + generic), fallback, regional spelling, native-script search, custom items, estimated vs actual totals with unpriced count, items preserved on region change, save-to-Finance once and without Finance, currency mismatch rejected, duplicate list and CSV.
- **backup**: round trip into a fresh profile, wrong passphrase, tamper/corruption, weak passphrase, malicious records dropped, merge duplicates and repeated import, interrupted restore leaves data untouched, v1→v2 schema migration, v1 backup into v2.
- **modules / entitlements / platform**: activation and hiding, preferences, free edition grants all, simulated store pending/cancelled/granted/refunded/offline grace, OS/browser detection.

## Manual checks still required on real devices

1. iPhone Safari: Add to Home Screen, airplane mode cold launch, create a record, reopen.
2. Android Chrome: Install app, airplane mode cold launch.
3. VoiceOver (iOS) and TalkBack (Android) pass over dashboard and one form per module.
4. Update prompt: open two tabs, deploy a new version, confirm both show "Reload" and both reload.
