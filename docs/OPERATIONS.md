# Operations: deploy, verify, rollback, support, costs

## Live URL

**https://suryavijayakumar03.github.io/lifetrack/**

Repository: https://github.com/suryavijayakumar03/lifetrack (public, required for free GitHub Pages).

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`:

1. `npm ci` (lockfile, pinned versions)
2. lint, typecheck, unit tests, `npm audit --omit=dev --audit-level=high`
3. `npm run build` with `BASE_PATH=/<repo>/`
4. Upload `dist/` and publish with `actions/deploy-pages`

One-time setup (already done for this repository): Settings → Pages → Source: **GitHub Actions**.

Manual deploy from a laptop is not needed; to redeploy the current commit, run the workflow from the Actions tab (**Run workflow**) or:

```bash
gh workflow run deploy.yml
```

## Live verification

After each deploy, run the E2E suite against the live site:

```bash
E2E_BASE_URL=https://suryavijayakumar03.github.io/lifetrack/ npx playwright test --trace off
```

## Update behaviour

Users with the app open see "A new version is ready — Reload" after the new service worker downloads (on next launch or within about an hour while open). Nothing changes until they tap Reload. Their data is never touched by a deploy; only a schema version bump (see ARCHITECTURE.md) migrates records, and that is tested before release.

## Rollback

Code only (no server state exists):

```bash
git revert <bad-commit-sha>
```

```bash
git push origin main
```

The workflow redeploys the previous code. Clients pick it up as a normal update.

**Never roll back across a schema version bump** (e.g. from a release with `SCHEMA_VERSION = 3` to one with `2`): browsers that already upgraded cannot open the database with an older version. Instead, ship a fix forward that keeps the newer schema.

Emergency: Settings → Pages → Unpublish stops serving the site. Installed copies keep working offline with their cached version and data.

## Support

- Users: Help page → GitHub Issues. Ask reporters for browser, OS, app version (shown at the bottom of the Help page) and steps; never request backups or personal data.
- Data recovery: there is no server copy. The only recovery path is the user's own `.ltbackup` file and passphrase.
- Security reports: GitHub private vulnerability reporting.

## Costs

| Item | Cost |
| --- | --- |
| Hosting (GitHub Pages, public repo, github.io HTTPS subdomain) | $0 |
| CI (GitHub Actions, public repo) | $0 |
| Domain | $0 (github.io subdomain) |
| Libraries, font, icons | $0 (MIT / Apache-2.0 / ISC / OFL) |
| Backend, database, analytics, push | None used |
| **Total** | **$0** |

GitHub Pages limits (published by GitHub): site up to 1 GB, soft bandwidth limit 100 GB/month, soft limit of 10 builds per hour. LifeTrack is ~1.2 MB, so roughly 80,000 first-time installs a month fit in the soft limit; repeat visits load from the device cache.

Optional future costs: custom domain (~$10–15/yr), Apple Developer Program ($99/yr), Google Play one-time $25. See NATIVE-AND-PAID.md.
