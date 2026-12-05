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

## Life timeline

**Plan → Life timeline → Add milestone.** Give it a type (wedding, travel, home, baby…), an optional target date, an optional savings goal and the habits that move it forward. Savings progress comes from a Finance account in the same currency, or from an amount you type. Wedding plans from the Wedding Planner appear automatically. Switch between **Cards** (scroll sideways) and **List**.

## Shagun network

**Plan → Shagun network → Add person.** Add birthdays and anniversaries (the year is optional and only used to show age), then open the person to record gifts **given** or **received**. LifeTrack shows the balance and a suggested next gift: if their latest gift came after yours it suggests returning at least that amount, otherwise it repeats your last gift; INR amounts include the customary ₹1. Occasions within 7 days show a red badge in the menu and on the dashboard (and on the app icon where the system supports badges).

## Family mode (two people, no server)

1. Both: **Plan → Family**, enter your name, choose what to share (grocery lists and wedding budget are on; your habits are off until you turn them on).
2. Agree a family passphrase in person (10+ characters).
3. Sender: **Create sync packet** → **Show QR codes** (they cycle automatically) or **Download file**.
4. Receiver: **Scan QR codes** with the camera (or choose the `.ltfamily` file) → enter the passphrase → check the preview → **Apply update**.
5. Repeat in the other direction to sync both ways. Records are matched by ID and the received copy wins; deletions are not synced.

## Spending pace (Finance)

Set monthly budgets in **Finance → Budgets**. After two weeks of transactions, the Overview and dashboard warn when you are spending faster than the month is passing, e.g. "You're 65% through your budget with 40% of the month remaining."

## Grocery price memory

Add a **Store** in a list's settings (pencil icon). Whenever you type an actual price, LifeTrack remembers it with the date and store. Next time, the item editor shows the last price, warns if the new one is higher (per unit when pack sizes differ) and opens a full **Price history**. The Groceries page compares this month's shopping total with last month's.

## Widgets and shortcuts

- **Windows 11 (Edge, installed app):** open the Widgets board → add *Today's habits* or *Budget status*.
- **Android:** long-press the LifeTrack icon for shortcuts to *Today*, *Timeline* and *Shagun*. Android does not show web-app widgets.
- **iPhone/iPad:** web apps cannot have widgets on iOS. The Home Screen icon shows a badge for upcoming occasions once notifications are allowed.

## Reminders (honest limits)

Web apps cannot reliably wake up in the background, especially on iPhone. LifeTrack offers:

- An in-app "due today" list on the dashboard.
- **Add to calendar** on each habit: downloads an `.ics` file with a daily or weekly reminder that your calendar app delivers, even when LifeTrack is closed.
- Optional browser notifications that fire only while the app is open.

## Exports

Finance transactions, wedding guests and budget, and grocery lists export to CSV (opens in Excel, Numbers, Google Sheets; formula injection is neutralised) or plain text. Exports are not encrypted.
