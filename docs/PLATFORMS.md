# Platform support and known issues

## Support matrix

| Platform | Expected support | Verification in this release |
| --- | --- | --- |
| Chrome / Edge desktop (Windows, macOS, Linux) | Install + offline | Automated E2E in desktop Chromium (local and live URL) |
| Android Chrome | Install + offline | **Emulated** Pixel 7 viewport in Chromium only; not verified on a real device |
| Android Samsung Internet / Firefox | Install + offline | Not verified |
| iOS / iPadOS Safari 16.4+ | Add to Home Screen + offline | **Not verified on a real Apple device** (no WebKit run) |
| macOS Safari 17+ | Add to Dock + offline | Not verified |
| Desktop Firefox | Offline in a tab; no install | Not verified |

Minimum: browsers with IndexedDB, service workers, WebCrypto (`crypto.subtle`), CSS `dvh` and native `<dialog>` (all evergreen browsers since 2023).

## Known issues

| Severity | Issue | Workaround / plan |
| --- | --- | --- |
| Medium | Not tested on real iOS or Android hardware. iOS may evict storage for sites not added to the Home Screen after weeks of non-use. | Install to Home Screen; keep encrypted backups. Run the manual checks in TESTING.md. |
| Medium | Reminders cannot fire in the background (no push server, by design for $0 and privacy). | Use "Add to calendar" (.ics) on each habit. |
| Low | iOS keeps Safari and Home Screen app storage separate; data entered in one is not in the other. | Use the installed app consistently; move data with a backup. |
| Low | Only English UI is shipped; translation files are ready for more languages. | Add `src/i18n/<lang>.json` (see ARCHITECTURE.md). |
| Low | Single JS bundle 206 kB gzip; first load on slow 3G takes a few seconds. | Later: route-level code splitting (all chunks remain precached). |
| Low | Dev-only `npm audit` advisories (glob/minimatch via workbox-build); nothing shipped. | Update `vite-plugin-pwa` when fixed upstream. |
| Low | Converted multi-currency totals depend on rates the user types; there is no rate history chart. | By design: no FX data source. |
| Info | Grocery packs ship for IN, US, GB, JP, AE plus a generic catalogue; other countries use generic plus custom items. | Contribute packs (ARCHITECTURE.md). |
