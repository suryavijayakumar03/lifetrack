# User guide

## Install

Open the app URL once while online. When the toast **"Offline setup finished"** appears (or the sidebar shows "offline ready"), the app works without internet.

| Device | Steps |
| --- | --- |
| iPhone / iPad (Safari) | Share button → **Add to Home Screen** → Add. Data in Safari and in the Home Screen app are kept separately, so use the installed app consistently. |
| iPhone / iPad (Chrome, Edge, iOS 16.4+) | Share → Add to Home Screen. Safari is the most reliable. |
| Android (Chrome) | ⋮ menu → **Install app** (or Add to Home screen). |
| Android (Samsung Internet) | Menu → Add page to → Apps screen. |
| Android (Firefox) | ⋮ menu → Install. |
| Windows / macOS / Linux (Chrome, Edge) | Install icon at the right of the address bar, or ⋮ → Install LifeTrack. |
| macOS (Safari 17+) | File → **Add to Dock**. |
| Desktop Firefox | Cannot install web apps; works offline in a normal tab after the first visit. |

The in-app **Install & offline** page detects your device and shows the right steps.

## First run

Choose your modules (Habits and Finance are preselected; the others can be turned on any time from **Module library**). Set language, country, time zone, currency, date format and week start in **Settings**; each is independent.

Hiding a module keeps all its data. Deleting a module's data asks you to type a confirmation word and lists exactly what will be removed.

## Backup and moving to a new device

1. Old device: **Backup & restore** → enter a passphrase (10+ characters; a few random words work well) twice → **Download backup**. A `.ltbackup` file is saved.
2. Move the file (AirDrop, USB, email to yourself, cloud drive). It is encrypted, but keep it private anyway.
3. New device: open LifeTrack → **Backup & restore** → choose the file → enter the passphrase → **Unlock & preview**.
4. Check the preview (record counts, export date). Choose:
   - **Merge**: adds records not already on this device; keeps everything existing.
   - **Replace**: erases this device's records and uses the backup's.
5. Confirm. The restore is all-or-nothing; if anything fails, nothing changes.

If the passphrase is wrong or the file is damaged, you see a clear message and nothing is changed. Restoring the same backup twice is detected and adds nothing. **If you forget the passphrase, the backup cannot be opened by anyone.**

## Reminders (honest limits)

Web apps cannot reliably wake up in the background, especially on iPhone. LifeTrack offers:

- An in-app "due today" list on the dashboard.
- **Add to calendar** on each habit: downloads an `.ics` file with a daily or weekly reminder that your calendar app delivers, even when LifeTrack is closed.
- Optional browser notifications that fire only while the app is open.

## Exports

Finance transactions, wedding guests and budget, and grocery lists export to CSV (opens in Excel, Numbers, Google Sheets; formula injection is neutralised) or plain text. Exports are not encrypted.
