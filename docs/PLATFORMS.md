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

## Home-screen widgets and badges (v1.1)

| Platform | Widgets | What LifeTrack does instead |
| --- | --- | --- |
| Windows 11 + Microsoft Edge (installed app) | **Yes** — "Today's habits" and "Budget status" can be added to the Widgets Board (manifest `widgets`, Adaptive Cards). Rendered by the service worker from data cached on the device. | — |
| Android (Chrome, Samsung Internet) | **No.** Android launchers do not host web-app widgets. | App shortcuts: long-press the LifeTrack icon → *Today*, *Timeline*, *Shagun*. |
| iOS / iPadOS (Safari, Home Screen app) | **No.** iOS 17 and later (including iOS 18) do not support widgets for web apps. | Home Screen app badge for Shagun occasions within 7 days (iOS/iPadOS 16.4+, after allowing notifications for the app); *Today* view. |
| macOS / Linux / ChromeOS desktop | No widget host | App badge on the dock/shelf icon (Chromium installs); shortcuts via right-click. |

The Windows widget path is **not verified on real hardware in this release** (it needs Windows 11 with Edge); the manifest, templates and service-worker code are covered by automated checks only. The widget content is a snapshot written whenever the app is open, so it can lag until the app is next opened.

## Camera for Family mode QR codes

Scanning uses the camera through `getUserMedia` (HTTPS only, user permission). Decoding uses the built-in `BarcodeDetector` where available (Chrome on Android, macOS) and the bundled jsQR decoder elsewhere (Safari, Firefox). If the camera is unavailable or denied, the `.ltfamily` file works on every platform.

## Known issues

| Severity | Issue | Workaround / plan |
| --- | --- | --- |
| Medium | Not tested on real iOS or Android hardware. iOS may evict storage for sites not added to the Home Screen after weeks of non-use. | Install to Home Screen; keep encrypted backups. Run the manual checks in TESTING.md. |
| Medium | Reminders cannot fire in the background (no push server, by design for $0 and privacy). | Use "Add to calendar" (.ics) on each habit. |
| Low | iOS keeps Safari and Home Screen app storage separate; data entered in one is not in the other. | Use the installed app consistently; move data with a backup. |
| Low | Only English UI is shipped; translation files are ready for more languages. | Add `src/i18n/<lang>.json` (see ARCHITECTURE.md). |
| Low | Main JS bundle ~236 kB gzip (jsQR is a separate lazily loaded chunk); first load on slow 3G takes a few seconds. | Later: route-level code splitting (all chunks remain precached). |
| Medium | PWA widgets only render on Windows 11 (Edge). Android and iOS show no widgets. | Shortcuts, app badge, Today view (see above). |
| Low | Family mode: deletions are not synced, and if both people edit the same item before syncing, the last packet applied wins. | Agree who edits shared lists, or send right after editing. |
| Low | Family mode QR transfer of large data needs many codes. | Send the encrypted `.ltfamily` file instead. |
| Low | Dev-only `npm audit` advisories (glob/minimatch via workbox-build); nothing shipped. | Update `vite-plugin-pwa` when fixed upstream. |
| Low | Converted multi-currency totals depend on rates the user types; there is no rate history chart. | By design: no FX data source. |
| Info | Grocery packs ship for IN, US, GB, JP, AE plus a generic catalogue; other countries use generic plus custom items. | Contribute packs (ARCHITECTURE.md). |
