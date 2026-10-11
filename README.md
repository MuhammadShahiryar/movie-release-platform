# Reel Atlas — Movie Release Platform

**Implementation baseline:** 2026-10-11

Reel Atlas is an international movie and television discovery platform. The current vertical slice imports TMDb metadata into its own PostgreSQL catalog, exposes read-only catalog APIs, and renders a database-backed Next.js frontend.

The application does not host or stream media. Watch-provider availability is regional information supplied by JustWatch through TMDb.

## Current implementation

- Global, adult-inclusive TMDb movie and TV discovery as approved for this development phase.
- Transactional, idempotent ingestion with payload history, provenance, ratings, regional releases, watch offers, and outbox events.
- Published catalog stats, listing, filtering, sorting, pagination, and detail APIs.
- Home, movies, TV, search, title detail, credits, and development sync-status pages.
- PostgreSQL 16, Redis 7, and Mailpit local services through Docker Compose.
- Verified 50-title sample: 25 movies, 25 series, and 453 season summaries.

Historical backfill, continuous queue orchestration, detailed episodes, authentication/admin workflows, watchlists, notifications, and production operations remain future phases.

## Quick start

```bash
corepack pnpm install --frozen-lockfile
docker compose up -d
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm dev
```

The ignored root `.env` must contain `TMDB_BEARER_TOKEN` (preferred) or `TMDB_API_KEY` for provider operations.

- Web: `http://localhost:3000`
- API readiness: `http://localhost:4000/api/health/ready`
- Development sync dashboard: `http://localhost:3000/dev/sync`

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

The numbered documents remain forward-looking design references. When a plan conflicts with the audited current implementation, the implementation/testing guide and tracker describe current behavior; update the owning plan before extending that behavior.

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
