# Native store release and paid modules

The public web build is free and grants every module. This document is the plan for selling modules as **one-time purchases (non-consumables)** in native store builds later. Nothing here is implemented against a real store; the interface and simulated states are implemented and tested.

## Wrapping the PWA

Recommended: **Capacitor** (MIT). Same React build inside a native shell.

1. `npm i @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android` and `npx cap init LifeTrack com.example.lifetrack --web-dir dist`.
2. Build with `BASE_PATH=/`; `npx cap add ios` / `android`; `npx cap sync`.
3. IndexedDB works in WKWebView/Android WebView. Disable the service worker in native builds (assets are local already).
4. Replace `.ics` reminders with local notifications (`@capacitor/local-notifications`) for reliable background reminders.
5. Accounts needed (the user's action): Apple Developer Program ($99/yr), Google Play Console ($25 once). Both require identity verification and tax/banking forms.

## Entitlement interface

`src/platform/entitlements.ts`:

```ts
interface EntitlementProvider {
  readonly edition: 'free' | 'native-paid';
  getAccess(module): Promise<Access>;        // status: granted | not_owned | pending | revoked
  purchase(module): Promise<PurchaseOutcome>; // granted | pending | cancelled | failed | offline
  restore(): Promise<Access[]>;              // access rights only, never personal records
}
```

Modules only ask `getAccess()`; they never know which store is used. The public build uses `FreeEditionProvider`. Store builds swap in `AppStoreProvider` / `PlayBillingProvider`.

## Apple StoreKit 2

- Product type: **Non-Consumable**, one product ID per module (e.g. `lifetrack.module.wedding`).
- Purchase: `Product.purchase()`. Result `.success(verification)` → accept only `VerificationResult.verified` (JWS signed by Apple, verified on device by StoreKit). `.userCancelled` → `cancelled`. `.pending` (Ask to Buy, SCA) → show "Waiting for approval"; grant later when `Transaction.updates` delivers it.
- Always call `transaction.finish()` after granting.
- Restore: `Transaction.currentEntitlements` on launch and on a visible **Restore Purchases** button (required by App Review). `AppStore.sync()` only when the user taps Restore.
- Refunds/revocations: a transaction with `revocationDate` set → revoke the grant; listen on `Transaction.updates`. Data in the module is kept (read-only), never deleted.
- Family Sharing: optional per product; if enabled, honour shared entitlements.

## Google Play Billing (Billing Library 7+)

- Product type: **one-time product** (`INAPP`), one per module.
- Purchase flow: `launchBillingFlow` → `onPurchasesUpdated`. `PurchaseState.PURCHASED` → verify signature (and ideally the Play Developer API — needs a server; without one, verify the signature on device with the app's public key and accept the risk) → grant → **acknowledge within 3 days** (`acknowledgePurchase`) or Google auto-refunds.
- `PurchaseState.PENDING` (cash/slow payment methods) → show pending; grant only when it becomes PURCHASED.
- `USER_CANCELED` → cancelled; no change.
- Restore: `queryPurchasesAsync(INAPP)` on launch and on Restore.
- Refunds/voids: detected on next `queryPurchasesAsync` (purchase missing) or via Voided Purchases API (server). Revoke access; keep data.

## Offline grace

Grants are cached on device with the last verification time. If the store cannot be reached, a previously verified grant stays valid for **45 days** (`OFFLINE_GRACE_DAYS`), then access reports `pending` until the next successful store check (the UI should show the module read-only with a "Reconnect to verify" note). A module is never hidden and data is never deleted because of entitlement state.

## Tested states (SimulatedStoreProvider, `tests/unit/modules.test.ts`)

cancelled, pending then granted with acknowledgement, purchase attempted offline, offline within grace (granted), offline past grace (pending), refund (revoked), restore after clearing the local cache.

## Store listing checklist

Privacy nutrition label / Data safety form: "Data not collected". Screenshots per module, light and dark. Age rating: 4+ / Everyone. Support URL: GitHub Issues. Privacy policy URL: the live `#/privacy` page or `docs/PRIVACY.md` on GitHub.
