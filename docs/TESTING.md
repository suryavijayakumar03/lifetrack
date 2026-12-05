# Testing and acceptance

Run everything: `npm run verify` (lint, typecheck, unit, build, E2E).

**Environment labels.** "Desktop Chromium" = Playwright's bundled Chromium on macOS. "Mobile emulation" = Chromium with a Pixel 7 viewport, touch and user agent. **Neither is a real phone.** No real iOS or Android device was used in this release; see [PLATFORMS.md](PLATFORMS.md).

## Results for release 1.1.0 (2026-12-06)

| Gate | Result |
| --- | --- |
| ESLint (zero warnings) | Pass |
| TypeScript strict | Pass |
| Unit + integration (Vitest, fake IndexedDB) | 88 / 88 pass, 10 files (`features.test.ts` adds schema v3 upgrade, spending pace, Shagun dates/suggestions, timeline savings, price memory, family packets, QR encode→decode with jsQR) |
| Production build | Pass (main JS ~783 kB, ~236 kB gzip; jsQR lazy chunk; precache ~1.2 MB) |
| E2E local (`npm run preview`) | 25 / 25 pass (14 desktop Chromium, 11 mobile emulation) |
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
| no serious accessibility violations on main screens | axe-core (WCAG 2.1 A/AA) on dashboard, all four modules, library, settings, backup, install, timeline, Shagun, family and Today pages |
| life timeline with linked habit and savings, Shagun reminders, badge and suggestion, Today view | Milestone with savings goal (20%, ₹40,000/month), linked habit, card/list views; contact birthday in 3 days with age, 7-day badge, received gift → ₹1,101 suggestion; dashboard "Coming up"; Today view toggles a habit; widget snapshot written to Cache Storage |
| finance warns when spending runs ahead of the month | Budget ₹20,000, ₹13,000 spent by 18 Nov → "65% through your budget with 40% of the month remaining", category named, also on dashboard |
| grocery remembers prices with store, alerts on increases, and compares months | Store on list, price remembered with store, next month's higher price alerts (20%), price history modal, toast, month-over-month (+20%) |
| family mode: encrypted packet by file shares lists and habits; QR codes render | Packet has no plaintext; QR carousel renders; wrong passphrase refused; preview; apply adds shared list and partner habits; toggle hides partner habits |
| manifest declares widgets and shortcuts; widget templates are served | Manifest `widgets` and `shortcuts`; Adaptive Card templates and screenshots served |

**Not covered automatically:** rendering on the Windows 11 Widgets Board (needs Windows 11 + Edge), camera scanning on a real phone (the QR encode/decode path is unit-tested with jsQR on generated codes), and the app badge on iOS.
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
