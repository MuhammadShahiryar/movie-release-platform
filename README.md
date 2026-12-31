# Reel Atlas — Movie Release Platform

Reel Atlas is a personal, non-commercial release tracker for the cinemas I actually watch: Pakistani, Indian (by language), Korean, Turkish, American, British, European, Australian and Russian. It answers one question: when does the next film or season arrive?

It does not host or stream media. Metadata comes from TMDb, and streaming availability comes from JustWatch through TMDb.

## What works

- Catalog import limited to the chosen cinemas, defined in `packages/shared/src/catalog-scope.ts`.
- Daily refresh of everything whose date can still move; finished titles are rechecked monthly.
- A history of every season and release date that is added, set, moved or removed.
- Upcoming calendar for movies and individual seasons, plus titles still waiting for a date.
- A taste picker (cinemas, languages, genres) stored in the visitor's browser, with no account.
- Browse and search by cinema, language, genre and year, with vote-weighted rating order.
- Following titles, with an email when a date is announced, moves, disappears or arrives.

Not built yet: Telegram alerts. Accounts, admin roles, approval workflows and a full historical import are deliberately out of scope for now.

## Quick start

```bash
corepack pnpm install --frozen-lockfile
docker compose up -d
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm catalog:refresh   # first run imports about 5,000 titles
corepack pnpm dev
```

The ignored root `.env` must contain `TMDB_BEARER_TOKEN` (preferred) or `TMDB_API_KEY` for provider operations.

- Web: `http://localhost:3000`
- API readiness: `http://localhost:4000/api/health/ready`
- Development sync dashboard: `http://localhost:3000/dev/sync`

## Keeping it up to date

Run `corepack pnpm catalog:refresh` once a day. It is safe to repeat: titles checked within the last 20 hours are skipped. Set `TMDB_CONCURRENCY` (default 4, maximum 20) to change its speed.

## Alerts

`catalog:refresh` ends by emailing one summary of everything new about followed titles. `corepack pnpm alerts:send` sends it without refreshing. By default the email lands in the local Mailpit inbox at `http://localhost:8025`; set the `SMTP_*`, `EMAIL_FROM` and `ALERT_EMAIL_TO` variables in `.env` for real delivery.

Before sending, both commands look for news about followed titles that are still to come, at most once every 20 hours per title:

- English Wikipedia, for a stated release date when TMDb has none.
- The Deadline and Variety feeds for that title, for headlines and dates.

A date found this way is only a suggestion until you accept it on the Following page, where you can also add a date yourself. TMDb's own date always replaces it. Dates are found with fixed rules (`apps/worker/src/news/date-finder.ts`), so unusual wording can be missed. Coverage is best for English-language titles.

Following belongs to one person. Locally it is open; on a public site it needs `OWNER_PASSWORD` and `OWNER_API_TOKEN`, and stays locked without them. See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for putting the site online.

## Verification

```bash
corepack pnpm format:check
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm test:e2e
corepack pnpm build
corepack pnpm audit --prod
```

See [`IMPLEMENTATION_AND_TESTING_GUIDE.md`](./IMPLEMENTATION_AND_TESTING_GUIDE.md) for architecture, API contracts, data flow, setup, full test procedures, troubleshooting, status, and required future decisions. See [`TMDB_SYNC_AND_FRONTEND_IMPLEMENTATION_TRACKER.md`](./TMDB_SYNC_AND_FRONTEND_IMPLEMENTATION_TRACKER.md) for the phase decision/change history.

## Planning documents

The numbered documents describe an earlier, larger product and are kept as reference. When a plan conflicts with the audited current implementation, the implementation/testing guide and tracker describe current behavior; update the owning plan before extending that behavior.

1. `00_MASTER_IMPLEMENTATION_PLAN.md`
2. `01_API_RESEARCH_AUDIT.md`
3. `02_ARCHITECTURE_AND_TECH_STACK.md`
4. `03_PRODUCT_SCOPE_AND_ROADMAP.md`
5. `04_DATABASE_AND_DATA_MODEL.md`
6. `05_AUTH_SECURITY_ADMIN.md`
7. `06_PROJECT_SETUP_COMMANDS.md`
8. `07_ENV_AND_OPERATIONS_CHECKLIST.md`
9. `08_BOOTSTRAP_TODO.md`

Never commit secrets. Recheck TMDb and JustWatch terms and attribution requirements immediately before a public launch or monetization change.
