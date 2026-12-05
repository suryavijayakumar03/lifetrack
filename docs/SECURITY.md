# Security and threat model

## Assets

Personal records on the device: habits, transactions and balances, wedding guest lists (names, contact details, dietary needs), shopping history, and encrypted backup files.

## Trust boundaries

1. The device and browser profile (trusted; the user's own).
2. The static host (GitHub Pages) — serves code only, receives no records.
3. Backup files — leave the device; may be stored on cloud drives, email, USB.
4. Imported files (backups, nothing else) — untrusted input.

## Threats and controls

| Threat | Control | Verified by |
| --- | --- | --- |
| Records sent over the network (analytics, fonts, CDNs, bugs) | No third-party code or resources; CSP `default-src 'self'; connect-src 'self'`; the app makes no `fetch` calls with user data | E2E `privacy-a11y.spec.ts` records every request during Habits, Finance and Grocery workflows and fails on any cross-origin request or any URL or body containing a record |
| Script injection (XSS) via names, notes, imports | React escapes all text; `dangerouslySetInnerHTML` banned by lint; `script-src 'self'` (no inline, no eval); `object-src 'none'`; `base-uri 'none'`; `form-action 'none'` | Lint rule, smoke test reads CSP |
| Malicious backup file (prototype pollution, oversized, wrong types) | 50 MB limit; JSON parsed then every record validated per table (types, lengths, enums, ISO dates, integer money); `__proto__`/`constructor`/`prototype` keys dropped; invalid records counted and skipped, shown in preview | `backup.test.ts` "validates records and drops malicious ones" |
| Backup read by someone else | AES-256-GCM, key from PBKDF2-SHA256 (600,000 iterations, 16-byte random salt), 12-byte random IV; header (format, version, KDF params) bound as additional authenticated data; passphrase minimum 10 characters; passphrase is never stored or logged | Unit tests: wrong passphrase, tamper, truncation |
| Restore corrupts existing data | Decrypt and validate fully before any write; preview counts; restore runs in one IndexedDB transaction (all or nothing); duplicate backup IDs flagged; merge only adds records whose IDs are new and never overwrites existing ones | "interrupted restore leaves existing records untouched" (failure injected mid-transaction) |
| Malicious Family mode packet or QR code | Same envelope parser and AES-GCM authentication as backups; only four shared tables accepted, each row validated with the backup rules; habit snapshot fields type-checked and length-capped; gzip output capped at 20 MB (zip-bomb guard); QR parts must match `LTF1|set|i|n|base64`; packets from your own device refused; preview before any write; apply runs in one transaction | `features.test.ts` (round trip, wrong passphrase, own packet, malformed parts), E2E family test |
| Family packet read by someone else | Encrypted before display or download; passphrase ≥ 10 characters, never stored; packet contains only opted-in data (never finance or gifts) | `features.test.ts` asserts private records are absent from the packet |
| CSV formula injection when exports open in Excel/Sheets | Cells starting with `= + - @ \t \r` or full-width variants are prefixed with `'` | `csv-units.test.ts` |
| Data loss from browser storage eviction | `navigator.storage.persist()` requested on onboarding and in Settings; status shown; backup reminders ("never backed up" / last backup date) | Manual |
| Supply chain | Exact pinned versions, `package-lock.json`, `npm ci` in CI, `npm audit` gate on production deps, minimal dependency set | CI |
| Stale or mixed code across tabs | Prompted SW updates, versionchange handling | `offline.spec.ts`, manual |
| Shared device | Out of scope for a no-account app; documented: use a separate browser profile, or clear data in Settings → Erase everything | — |

## Audit status (2026-12-06)

- `npm audit --omit=dev`: **0 vulnerabilities**.
- Dev-only: 4 moderate advisories in `glob`/`minimatch` pulled in by `workbox-build` at build time. They do not ship to users. Severity: low for this project. Re-check when `vite-plugin-pwa` updates.

## Reporting

Open a private security advisory on the GitHub repository (Security → Report a vulnerability).
