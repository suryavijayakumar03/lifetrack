# Privacy policy

Last updated: 6 December 2026. The same text is shown in the app under **Privacy**.

**Short version: your data never leaves your device unless you export it.**

## What we collect
Nothing. LifeTrack has no accounts, no servers that receive your data, no analytics, no ads, no tracking cookies, no remote fonts and no third-party scripts.

## Where your data lives
Records are stored in your browser's IndexedDB for this website only. Other websites cannot read them. Anyone who can unlock your device and open this browser profile can see them, so use a device passcode and avoid shared or public computers for sensitive records.

## Network use
The app downloads its own files from its host (GitHub Pages) on the first visit and when checking for updates. As with any website, the host may log standard request data (IP address, user agent) under [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Tracking, editing, reporting and backups make no network requests. Country catalogues are bundled with the app.

## Backups and exports
Encrypted backups (`.ltbackup`) use AES-256-GCM with a key derived from your passphrase. The passphrase is never stored; without it the file cannot be opened. CSV and text exports are **not** encrypted; treat them as sensitive.

## Losing data
Clearing browsing data, uninstalling the app, using private mode, or the operating system reclaiming storage can delete your records. Persistent storage reduces automatic eviction but is not a backup. Export an encrypted backup regularly.

## Family mode
Family mode sends nothing over the network. You create an encrypted packet (AES-256-GCM, key from a family passphrase you both know) and move it yourself — as QR codes shown on your screen or as a file. It contains only what you switch on: active grocery lists, wedding plans and vendors, and (off by default) a summary of your habits. Finance accounts, transactions, Shagun contacts and gifts are never included. The camera is used only while you scan, and frames are decoded on your device.

## Permissions
LifeTrack asks only for notifications (optional, for reminders while the app is open), persistent storage, and the camera (optional, only when you tap *Scan QR codes* in Family mode). It never asks for location; shopping regions are chosen manually.

## Lost or shared devices
If a device is lost, its data is protected only by the device lock. Restore your latest encrypted backup on a new device. To remove everything from a device, use **Settings → Erase all data**.

## Contact
Open an issue on the project's GitHub repository. Never attach real backups or personal data to a public issue.
