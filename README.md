# LifeTrack

An offline-first, installable web app with four independent modules: **Habits**, **Finance**, **Wedding Planner** and **Groceries**. Everything stays on the device. There is no account, no server, no analytics and no ads.

New in 1.1: **Life timeline** (milestones with linked habits and savings goals), **Family mode** (share grocery lists, wedding budget and habits with one other person through encrypted QR codes or a file — no server), **spending pace warnings** in Finance, **Shagun network** (gifts given/received, birthdays, anniversaries and reciprocity-based suggestions), **grocery price memory** (history per item and store, increase alerts, month-over-month totals), and **widgets/shortcuts** (Windows 11 widgets via Edge; Android shortcuts; iOS badges — see [docs/PLATFORMS.md](docs/PLATFORMS.md)).

Live build: see [docs/OPERATIONS.md](docs/OPERATIONS.md#live-url).

## Quick start

Requires Node.js 22 or newer and npm.

```bash
npm ci
```

```bash
npm run dev
```

Opens a dev server at http://localhost:5173. The service worker is only active in production builds; use `npm run build && npm run preview` to test offline behaviour.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Typecheck and build to `dist/` (static files, service worker, manifest) |
| `npm run preview` | Serve `dist/` at http://localhost:4173 |
| `npm run typecheck` | `tsc` in strict mode |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm test` | Unit and integration tests (Vitest + fake IndexedDB) |
| `npm run e2e` | Playwright end-to-end tests against `npm run preview` (build first) |
| `npm run audit` | `npm audit` on production dependencies |
| `npm run verify` | All of the above in order |

Run E2E against a deployed URL:

```bash
E2E_BASE_URL=https://example.github.io/lifetrack/ npx playwright test --trace off
```

## Deploy

Push to `main` on GitHub. The workflow in `.github/workflows/deploy.yml` lints, typechecks, runs unit tests, audits, builds with `BASE_PATH=/<repo>/` and publishes to GitHub Pages. Full procedure, rollback and costs: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Documentation

| Document | Contents |
| --- | --- |
| [DECISIONS.md](DECISIONS.md) | Decision log |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture, data model, migrations, adding grocery packs and translations |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model and security controls |
| [docs/PRIVACY.md](docs/PRIVACY.md) | Privacy policy (also shown in the app) |
| [docs/USER-GUIDE.md](docs/USER-GUIDE.md) | Install guide, backup and device transfer, reminders |
| [docs/TESTING.md](docs/TESTING.md) | Acceptance tests and what each verifies |
| [docs/PLATFORMS.md](docs/PLATFORMS.md) | Platform support matrix and known issues |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Deploy, verify, rollback, support, costs |
| [docs/NATIVE-AND-PAID.md](docs/NATIVE-AND-PAID.md) | Path to App Store / Play Store and paid modules |

## Licence

MIT. Third-party licences: React, React Router, Dexie (Apache-2.0), lucide-react (ISC), Inter font (SIL OFL 1.1), Workbox (MIT). All are bundled locally; nothing loads from a CDN.
