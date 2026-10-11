# TMDb Synchronization and Frontend Implementation Tracker

Last verified: **2026-10-11 (Asia/Karachi)**

This document records the decisions, architecture, implementation changes, test evidence, and remaining work for the TMDb-backed catalog vertical slice. It complements the broader [`IMPLEMENTATION_AND_TESTING_GUIDE.md`](./IMPLEMENTATION_AND_TESTING_GUIDE.md); when the two documents discuss this phase, this file is the current source of truth.

## 1. Approved decisions and resulting behavior

| Decision            | Approved direction                                                    | Current implementation                                                                                                                                                                                |
| ------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adult content       | Do not exclude or restrict content returned by TMDb                   | Discovery sends `include_adult=true`; `isAdult` is stored and returned by the API. There is no forced country/adult filter.                                                                           |
| Geographic scope    | Global rather than Pakistan-first                                     | Discovery has no fixed region or date boundary. Production countries, release countries, and watch-provider countries are retained per title. Country filtering remains available to users.           |
| Publishing          | Engineering may choose the initial rule                               | A successfully mapped TMDb title with a numeric TMDb ID and canonical title is published automatically for this vertical slice. Missing overview/poster is recorded as a warning, not a rejection.    |
| Rollout             | A 50-title vertical slice is acceptable                               | Completed with 25 movies and 25 television series. Full historical backfill remains deliberately disabled.                                                                                            |
| Architecture/schema | Proposed synchronization design and limited schema additions approved | Provider adapter, ingestion boundary, provenance/raw payload storage, catalog API, UI, idempotent jobs, and schema additions are implemented. Queue-based historical orchestration is the next phase. |
| Existing local data | Preserve unless a fresh reset is specifically needed                  | The existing Docker volume was preserved. Migrations and seeds were also verified in an isolated temporary database, which was removed after the clean-bootstrap test.                                |

## 2. Current outcome

The application now provides a working database-backed catalog named **Reel Atlas**. It imports rich movie and television data from TMDb into PostgreSQL, exposes public read APIs, and renders responsive catalog, search, detail, and synchronization-status pages.

Verified local data after the vertical slice:

| Record                               | Count |
| ------------------------------------ | ----: |
| Movies                               |    25 |
| Television series                    |    25 |
| Successful ingestion jobs            |    50 |
| Failed ingestion jobs                |     0 |
| Genre rows                           |    20 |
| Season summaries                     |   468 |
| Detailed episode rows                |     0 |
| Regional release events              | 1,671 |
| Country/provider availability offers | 5,734 |

The imported catalog currently spans first-known dates from **1952-12-26** through **2026-10-29**. These values describe the current 50-title sample, not the eventual historical catalog.

## 3. System architecture

```mermaid
flowchart LR
    Browser[Next.js web app<br/>localhost:3000]
    API[NestJS catalog API<br/>localhost:4000/api]
    Worker[NestJS ingestion worker]
    TMDB[TMDb API v3]
    DB[(PostgreSQL 16)]
    Redis[(Redis 7<br/>reserved for queues/cache)]
    Mailpit[Mailpit<br/>reserved for email testing]

    Browser -->|server-rendered fetches| API
    API -->|Drizzle queries| DB
    Worker -->|discover and fetch details| TMDB
    Worker -->|transactional upserts| DB
    Worker -. future BullMQ .-> Redis
    API -. future response cache .-> Redis
    API -. future notifications .-> Mailpit
```

### End-to-end ingestion flow

```mermaid
sequenceDiagram
    participant C as Sample/one-shot command
    participant W as Worker
    participant T as TMDb
    participant P as PostgreSQL
    participant A as Catalog API
    participant U as Next.js UI

    C->>W: media kind, TMDb ID, idempotency key
    W->>P: create or reclaim ingestion job
    W->>T: fetch title + appended release/provider data
    T-->>W: normalized source payload
    W->>P: transactionally upsert work and related records
    W->>P: store payload hash, raw payload, provenance, rating, outbox event
    W->>P: mark job SUCCEEDED
    U->>A: catalog/detail/status request
    A->>P: query published records
    P-->>A: canonical catalog data
    A-->>U: JSON response
```

### Runtime responsibilities

| Runtime           | Responsibility                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web`        | Next.js 16 App Router UI, server-side API access, remote TMDb artwork, responsive catalog pages. It never calls TMDb directly.                   |
| `apps/api`        | NestJS read API, database readiness, catalog filtering/sorting/pagination, detail aggregation, rate limiting, security headers, and sync status. |
| `apps/worker`     | TMDb access, discovery, mapping, idempotent ingestion, raw-source retention, provenance, and transactional database writes.                      |
| `packages/db`     | Drizzle schema, migrations, PostgreSQL client, and reference-data seed.                                                                          |
| `packages/shared` | Source-independent provider contracts used at the ingestion boundary.                                                                            |
| `packages/config` | Validated API and worker environment configuration, including compatibility aliases for the supplied TMDb credential names.                      |

## 4. Implemented changes

### 4.1 TMDb integration

- Supports either `TMDB_BEARER_TOKEN` (preferred) or `TMDB_API_KEY`.
- Verifies credentials using TMDb `/configuration` before sample discovery.
- Discovers both `/discover/movie` and `/discover/tv` globally.
- Sends `include_adult=true` and does not apply a fixed country or date filter.
- Sorts sample discovery by TMDb popularity so the first vertical slice is visually useful.
- Fetches each selected title with appended data:
  - Movies: release dates, watch providers, and external IDs.
  - TV: content ratings, watch providers, and external IDs.
- Applies a 15-second request timeout.
- Retries HTTP `429` and `5xx` responses up to three total attempts, honoring `Retry-After` when present.
- Retries transient network, timeout, and invalid-JSON failures; retry delays support both numeric and HTTP-date `Retry-After` values.
- Maps movie/series kind, titles, overview, language, origins, first-known date, artwork, adult flag, production status, runtime, popularity, genres, season summaries, ratings, regional releases, and regional availability.
- Stores the source payload SHA-256 hash and writes raw payload history only when the hash changes.
- Treats TMDb release type 1 as `OTHER` rather than inventing a festival classification, and retains validated TMDb regional watch URLs.

### 4.2 Ingestion reliability and data ownership

- Every work ingestion requires a unique idempotency key.
- Replaying a successful key returns the existing job without duplicating the work.
- A failed or dead-letter job can be atomically reclaimed and retried with the same key.
- Concurrent retry claims are guarded by the current job status.
- All canonical and related writes for one title run in a PostgreSQL transaction.
- Retryable PostgreSQL serialization, deadlock, and lock-availability failures are retried with bounded backoff.
- The `(source, external kind, external ID)` source identity maps back to one canonical work.
- Approved manual overrides protect canonical fields from provider refreshes.
- Field provenance records identify the source selected for each imported canonical field.
- An idempotent `WORK_INGESTED` outbox event is created in the same transaction.
- Offers no longer returned by a refreshed TMDb payload are expired, while currently observed offers are reactivated/upserted.
- The initial concurrent sample exposed one provider-upsert contention failure. The retry path was added, and the same sample was rerun serially; all 50 jobs now show `SUCCEEDED`, with the retried job recording two attempts.

### 4.3 Database changes

Migration `packages/db/drizzle/0002_green_venom.sql` adds the fields required by this phase:

- `works.is_adult boolean not null default false`
- `works.runtime_minutes integer`, constrained to non-negative values
- `works.popularity numeric(14,4)`, constrained to non-negative values
- `seasons.tmdb_id text` with a unique index

Core relationships used by the current slice:

```mermaid
erDiagram
    WORKS ||--o{ SEASONS : contains
    SEASONS ||--o{ EPISODES : contains
    WORKS ||--o{ WORK_GENRES : classified_as
    GENRES ||--o{ WORK_GENRES : classifies
    WORKS ||--o{ WORK_COUNTRIES : originates_in
    COUNTRIES ||--o{ WORK_COUNTRIES : identifies
    WORKS ||--o{ RELEASE_EVENTS : has
    WORKS ||--o{ WORK_WATCH_OFFERS : has
    WATCH_PROVIDERS ||--o{ WORK_WATCH_OFFERS : supplies
    SOURCE_RECORDS ||--o{ SOURCE_PAYLOADS : versions
    SOURCE_RECORDS }o--|| WORKS : maps_to
    SOURCE_RECORDS ||--o{ FIELD_PROVENANCE : selected_by
    WORKS ||--o{ SOURCE_RATINGS : measured_by
    INGESTION_JOBS }o--o| WORKS : produces
    WORKS ||--o{ OUTBOX_EVENTS : emits
```

The wider schema already contains accounts/roles/sessions, translations and alternate titles, editorial collections, manual review and merge candidates, publication review, notifications/watchlists, and audit logs. Those tables are foundations for later phases; most are not yet connected to the public UI.

### 4.4 Catalog API

Base URL: `http://localhost:4000/api`

All current endpoints are read-only.

| Method | Endpoint         | Purpose                                      | Cache behavior                                   |
| ------ | ---------------- | -------------------------------------------- | ------------------------------------------------ |
| `GET`  | `/`              | API identification                           | Default HTTP behavior                            |
| `GET`  | `/health/live`   | Process liveness                             | Default HTTP behavior                            |
| `GET`  | `/health/ready`  | Process and PostgreSQL readiness             | Default HTTP behavior                            |
| `GET`  | `/catalog`       | Paginated published-title catalog            | `max-age=30`, stale-while-revalidate 120 seconds |
| `GET`  | `/catalog/stats` | Public published-catalog counts/date range   | `max-age=30`, stale-while-revalidate 120 seconds |
| `GET`  | `/catalog/:slug` | Aggregated title detail                      | `max-age=60`, stale-while-revalidate 300 seconds |
| `GET`  | `/sync/status`   | Development ingestion/catalog dashboard data | `no-store`; returns 404 in production            |

#### `GET /catalog` query parameters

| Parameter | Accepted values                                                   | Default                           | Notes                                                          |
| --------- | ----------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------- |
| `type`    | `all`, `movie`, `tv`                                              | `all`                             | Maps TV to canonical `SERIES`.                                 |
| `q`       | Text up to 120 characters                                         | none                              | Case-insensitive canonical-title search.                       |
| `year`    | Integer from 1870 through 2200                                    | none                              | Filters `firstKnownDate` to the calendar year.                 |
| `country` | Two-letter code                                                   | none                              | Normalized to uppercase; uses production-origin relationships. |
| `genre`   | Genre slug                                                        | none                              | Normalized to lowercase, e.g. `science-fiction`.               |
| `sort`    | `popularity`, `rating`, `release_date`, `title`, `recently_added` | `popularity`                      | Unknown values return 400.                                     |
| `order`   | `asc`, `desc`                                                     | `asc` for title, otherwise `desc` | Explicitly overrides the sort default.                         |
| `page`    | Positive integer                                                  | `1`                               | Invalid/zero values return 400.                                |
| `limit`   | Positive integer                                                  | `24`                              | Capped at 50.                                                  |

Example:

```bash
curl 'http://localhost:4000/api/catalog?type=movie&genre=science-fiction&sort=release_date&order=desc&page=1&limit=12'
```

Abbreviated response shape:

```json
{
  "data": [
    {
      "id": "uuid",
      "slug": "spider-man-brand-new-day-2026-tmdb-movie-969681",
      "type": "MOVIE",
      "title": "Spider-Man: Brand New Day",
      "firstKnownDate": "2026-07-29",
      "isAdult": false,
      "runtimeMinutes": 145,
      "popularity": 942.3201,
      "rating": 8.4,
      "genres": [{ "slug": "action", "name": "Action" }],
      "countries": [{ "code": "US", "name": "United States" }]
    }
  ],
  "meta": {
    "type": "movie",
    "sort": "release_date",
    "order": "desc",
    "page": 1,
    "limit": 12,
    "total": 25,
    "totalPages": 3
  }
}
```

`GET /catalog/:slug` additionally returns public canonical timestamps, up to 30 newest regional release rows plus `releaseCount`, up to 36 active watch-provider offers plus `offerCount`, season summaries and persisted-episode counts, source links/fetch timestamps, and the latest source rating. Internal publication/workflow columns are not exposed.

Standard errors use NestJS JSON responses:

```json
{
  "message": "Catalog title not found",
  "error": "Not Found",
  "statusCode": 404
}
```

The API applies a global limit of **120 requests per 60 seconds per tracker/client**. Responses expose `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`. Production proxy/IP trust configuration still needs deployment-specific review.

### 4.5 Frontend

Implemented routes:

| Route           | Behavior                                                                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`             | Branded hero, global scope messaging, live catalog counts, and popular database titles.                                                         |
| `/movies`       | Movie-only catalog with search, filters, sorting, and pagination.                                                                               |
| `/tv`           | Series-only catalog with search, filters, sorting, and pagination.                                                                              |
| `/search`       | Unified movie/series catalog search.                                                                                                            |
| `/title/[slug]` | Artwork-led detail page with rating, metadata, genres, countries, release table, season summaries, provider availability, and TMDb source link. |
| `/dev/sync`     | Development status dashboard showing counts, job outcomes, warnings/errors, and whether historical backfill is enabled.                         |
| `/credits`      | Approved TMDb logo/notice and TMDb/JustWatch data-source attribution.                                                                           |

Frontend behavior and safeguards:

- Next.js server components call the internal catalog API; TMDb credentials never reach the browser.
- Remote images are limited by Next image configuration to TMDb image hosts.
- Empty artwork, overview, results, seasons, releases, and offers have fallback states.
- Loading, route error, and not-found pages are present.
- Server API calls use a ten-second timeout, typed HTTP errors, and normalized `API_ORIGIN`/`NEXT_PUBLIC_API_BASE_URL` handling.
- Cards label movies versus series and visibly flag adult records when such records occur in the imported set.
- Layout is responsive and keyboard-accessible using semantic forms, labels, links, navigation, tables, and headings.
- The footer and `/credits` page include the required TMDb notice, approved TMDb logo, and JustWatch attribution.
- Operational sync links/routes and `/api/sync/status` are hidden or return 404 in production; the homepage uses the separate public `/api/catalog/stats` endpoint.

## 5. Folder and file map

```text
movie-release-platform/
├── apps/
│   ├── api/src/
│   │   ├── catalog/        # Listing/detail queries and HTTP routes
│   │   ├── database/       # Drizzle lifecycle and readiness access
│   │   └── sync/           # Read-only development sync status
│   ├── web/src/
│   │   ├── app/            # App Router pages and route states
│   │   ├── components/     # Header, footer, cards, grids, filters
│   │   └── lib/api.ts      # Typed internal API client and image helper
│   └── worker/src/
│       ├── database/       # Worker database access
│       ├── ingestion/      # Work persistence and sample orchestration
│       └── providers/tmdb/ # TMDb client, types, and mapper
├── packages/
│   ├── config/             # Validated environment contracts
│   ├── db/                 # Schema, migrations, seed, database client
│   └── shared/             # Provider-neutral candidate contracts
├── reports/tmdb/           # TMDb research/spike evidence
├── scripts/tmdb-spike.mjs  # Repeatable API research script
└── docker-compose.yml      # PostgreSQL, Redis, and Mailpit
```

## 6. How to run the implemented slice

### Prerequisites

- Node.js version from `.nvmrc`
- Corepack-enabled pnpm matching the root `packageManager`
- Docker Desktop/Engine
- Root `.env` with a valid `TMDB_BEARER_TOKEN` or `TMDB_API_KEY`
- Ports 3000, 4000, 5432, 6379, 8025, and 1025 available, unless deliberately changed everywhere they are referenced

### Setup and start

```bash
corepack enable
corepack pnpm install
docker compose up -d
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm dev
```

Open:

- Web: `http://localhost:3000`
- API readiness: `http://localhost:4000/api/health/ready`
- Sync dashboard: `http://localhost:3000/dev/sync`
- Mailpit: `http://localhost:8025`

### Run or replay the 50-title sample

```bash
WORKER_MODE=sample \
TMDB_SAMPLE_MOVIES=25 \
TMDB_SAMPLE_TV=25 \
TMDB_CONCURRENCY=1 \
corepack pnpm worker:sample:tmdb
```

Sample keys are deterministic per UTC day (`tmdb:sample:v2:<YYYY-MM-DD>:<kind>:<id>`). Repeated same-day runs replay safely, while a later day's sample can refresh volatile metadata. Failed jobs are reclaimed and retryable database conflicts are retried. Concurrency `1` remains the conservative large-run setting; values through 20 are accepted for controlled tests.

Target a single TMDb title:

```bash
WORKER_MODE=one-shot \
INGEST_TMDB_MEDIA_KIND=movie \
INGEST_TMDB_EXTERNAL_ID=550 \
INGESTION_IDEMPOTENCY_KEY='manual:tmdb:movie:550:v1' \
corepack pnpm worker:ingest:tmdb
```

## 7. Verification guide for this phase

### Automated checks

```bash
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm test:e2e
corepack pnpm build
corepack pnpm format:check
```

Verified in this implementation pass:

- Type checking: passed for all six workspaces.
- Linting: passed for all configured workspaces.
- Unit tests: API and worker suites passed.
- API end-to-end test: passed.
- Production build: passed for all six workspaces; all documented Next.js routes were generated.
- Unit suites: API 11 tests and worker 17 tests passed.
- Production dependency audit: no known production vulnerabilities.
- Fresh-database verification: 3 migrations, 37 public tables, and all reference seeds succeeded in an isolated database.
- Live credential verification: authenticated TMDb `/configuration` request succeeded without importing records.
- Production-mode verification: public stats/home/detail returned 200; sync API and `/dev/sync` returned 404.

### API smoke tests

```bash
curl -i http://localhost:4000/api/health/ready
curl -i 'http://localhost:4000/api/catalog?limit=2&sort=popularity&order=desc'
curl -i 'http://localhost:4000/api/catalog?q=spider&limit=5'
curl -i http://localhost:4000/api/sync/status
```

Expected results:

- Readiness returns HTTP 200 with `process: ok` and `database: ok`.
- Catalog returns HTTP 200, `data`, and pagination `meta`.
- Search returns matching canonical titles.
- Sync status returns 25 movies, 25 TV series, 468 season summaries, 0 episodes, and 50 succeeded jobs for the currently verified volume.
- Catalog responses contain cache headers and rate-limit headers.

Error checks:

```bash
curl -i 'http://localhost:4000/api/catalog?page=0'             # 400
curl -i 'http://localhost:4000/api/catalog?sort=unsupported'   # 400
curl -i http://localhost:4000/api/catalog/does-not-exist       # 404
```

### Database verification

```bash
docker compose exec -T postgres psql -U app -d movie_platform \
  -c "select type, count(*) from works group by type order by type;" \
  -c "select status, count(*), max(attempt_count) from ingestion_jobs group by status;" \
  -c "select (select count(*) from seasons) seasons, (select count(*) from release_events) releases, (select count(*) from work_watch_offers) offers;"
```

Expected against the preserved verified volume:

- `MOVIE = 25`, `SERIES = 25`
- `SUCCEEDED = 50`, maximum attempt count `2`
- `seasons = 468`, `releases = 1671`, `offers = 5734`

### Frontend checklist

- [x] Homepage renders live counts and database-backed cards.
- [x] `/movies` returns only movies and accepts title/year/country/genre/sort inputs.
- [x] `/tv` returns only series.
- [x] `/search` searches the combined catalog.
- [x] Previous/next pagination preserves active filters.
- [x] Title detail renders remote poster/backdrop and canonical metadata.
- [x] Rating, source link, origin countries, and regional releases render.
- [x] TV details can render season summaries; detailed episodes correctly remain zero/pending.
- [x] Watch-provider offers render when TMDb supplies them.
- [x] `/dev/sync` renders catalog and ingestion status.
- [x] `/credits` renders approved TMDb branding and TMDb/JustWatch attribution.
- [x] Missing title routes render the not-found state.
- [x] Homepage and title detail received desktop and narrow-breakpoint headless-browser visual passes.
- [ ] Manual mobile-browser and assistive-technology pass.
- [ ] Cross-browser pass in Safari and Firefox.

## 8. Current status by capability

| Capability                           | Status                                  | Notes                                                                                                                                     |
| ------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| TMDb credential verification         | Complete and tested                     | Both supported credential mechanisms are configured through validated environment variables.                                              |
| Global adult-inclusive discovery     | Complete and tested                     | No PK-only or adult exclusion is applied.                                                                                                 |
| 50-title vertical slice              | Complete and tested                     | 25 movies + 25 series; 50 successful jobs.                                                                                                |
| Idempotent work ingestion            | Complete and tested in operation        | Successful replay and failed-job reclaim behavior are implemented.                                                                        |
| Canonical title/genre/country data   | Complete for current TMDb mapping       | Manual override protection is honored.                                                                                                    |
| Movie regional releases              | Complete for current mapping            | TV country-specific air dates are not available from the current detail mapping and produce a warning.                                    |
| Regional watch availability          | Complete for current mapping            | TMDb's regional watch URL is validated, stored, and rendered; all active offers in the current sample contain it.                         |
| TV season summaries                  | Complete                                | Season metadata is stored; episode detail is pending.                                                                                     |
| Catalog/readiness/status API         | Complete for vertical slice             | Sync status is operational visibility, not a job-control API.                                                                             |
| Catalog frontend                     | Complete for vertical slice             | Data-driven routes are functional and visually verified.                                                                                  |
| HTTP rate limiting                   | Complete for local/single-node use      | Deployment proxy/IP configuration remains.                                                                                                |
| HTTP cache directives                | Complete                                | Redis-backed response caching/invalidation is not implemented.                                                                            |
| Historical all-title backfill        | Plan approved; implementation pending   | Approved for eligible movies/series from 1990 onward; full execution remains gated behind queue/checkpoint work and a 1,000-title canary. |
| Continuous/delta synchronization     | Plan approved; implementation pending   | Approved hourly changes, daily inventory/future reconciliation, weekly refresh, and five-minute recovery are not implemented yet.         |
| Queue workers and leases             | Pending                                 | Redis is running but BullMQ orchestration is not connected.                                                                               |
| Raw payload expiry/purge             | Policy approved; implementation pending | Keep the newest payload indefinitely and delete superseded payload versions after 120 days.                                               |
| Detailed episodes                    | Pending                                 | Current `episodes` count is zero.                                                                                                         |
| Credits, people, companies, videos   | Partially implemented                   | Provider/data-source credits are complete; people, companies, and videos are pending.                                                     |
| Authentication/admin/editorial flows | Schema foundation only                  | No production admin UI or protected mutation endpoints yet.                                                                               |
| Notifications/watchlists             | Schema foundation only                  | No user-facing flow yet.                                                                                                                  |

## 9. Historical and continuous synchronization plan

The approved formal design is maintained in [`HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md`](./HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md). Its scope is approved, but no queue, scheduler, checkpoint, canary, or historical-run implementation has started. The next implementation must preserve the current provider boundary and add orchestration around it rather than placing TMDb calls in the API or frontend.

Approved scope:

- All eligible movies and television series from `1990-01-01` onward using currently supported metadata.
- Movie eligibility by primary/first-known release date and series eligibility by first-air date.
- Unknown-date IDs retained as pending inventory rather than published or discarded.
- Adult-inclusive automatic publication for eligible mapped titles, with missing optional artwork/overview allowed.
- All currently discoverable future-dated titles and daily discovery of new future records without a fixed product cutoff.
- Latest raw payload retained indefinitely; superseded payloads expire after 120 days.
- Local 1,000-title canary and measured review before a separately approved full backfill.
- Individual episodes, people/cast/crew, videos, companies, and other expanded entities deferred to later phases.

### Phase 2A — queue and checkpoint foundation

1. Add `sync_runs`, `sync_partitions`, and checkpoint/lease fields to the database.
2. Connect BullMQ to Redis with separate discovery and detail queues.
3. Add deterministic job keys by source, media kind, partition, and external ID.
4. Add bounded retries with exponential backoff and jitter for network, `429`, `5xx`, deadlock, and serialization failures.
5. Add stale-running-job reconciliation based on heartbeat/lease expiry.
6. Restrict synchronization controls and operational details to an authenticated admin surface before production.

### Phase 2B — global historical inventory

1. Use TMDb daily movie and TV ID exports as the broad inventory and deletion/reconciliation source.
2. Partition eligible `1990-01-01` onward and future discovery into resumable adaptive date windows, while retaining all exported IDs in lightweight inventory for reconciliation and pending classification.
3. Fetch details with an initial conservative global concurrency of four and adaptive request pacing.
4. Persist partition totals, cursor/checkpoint, succeeded/failed counts, and terminal error samples.
5. Use adaptive date-window discovery only where a date-based enrichment pass is needed, splitting any window that approaches TMDb's discover-page cap.
6. Validate a 1,000-title mixed local canary and obtain separate approval before opening the full backfill.

The 2026-10-10 research snapshot found approximately 1.26 million exported movie IDs and 234 thousand TV IDs. Those totals change daily and must be treated as planning estimates, not constants.

### Phase 2C — ongoing freshness and retention

1. Schedule hourly change synchronization, daily export/future-title reconciliation, weekly slower refresh, and five-minute recovery checks.
2. Consume TMDb change feeds with durable checkpoints and overlap windows.
3. Refresh volatile fields (availability, popularity, ratings, release dates) more often than stable metadata.
4. Mark removed source records rather than immediately deleting canonical data.
5. Retain the newest raw payload indefinitely and delete verified superseded versions after 120 days.
6. Publish outbox events to cache invalidation and notification consumers.
7. Add metrics and alerts for lag, request rate, failures, dead letters, stale leases, queue depth, and database growth.

## 10. Items needed from the project owner

Nothing else is required to run and test the current vertical slice locally. Docker and TMDb credentials are already available.

Historical synchronization scope, date rules, publication, future coverage, payload retention, local canary execution, schedule, and phased delivery were approved on 2026-10-11. The remaining gate before code changes is explicit approval of [`HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md`](./HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md). A second gate after the canary is required before the full backfill.

Before public production launch, decisions/inputs are still needed for:

1. **Infrastructure budget:** Select production PostgreSQL/Redis/worker capacity and outbound request budget using canary measurements.
2. **Deployment environment:** hosting provider, domains, TLS/proxy topology, secret management, backups, and monitoring.
3. **Content policy:** the current instruction is to include all TMDb content. A public launch still needs age-gating, regional-law, moderation, and app-store/payment-provider review where applicable.
4. **Provider compliance:** attribution is implemented, but it must still be rechecked against then-current terms before a public launch.
5. **Publication policy after this phase:** queued synchronization will auto-publish approved eligible records; future editorial thresholds require a separate decision.
6. **Admin/security scope:** identity provider, role assignments, protected sync controls, audit retention, and operational access.
7. **Notification delivery:** production email provider and sender-domain verification when notification work begins.

## 11. Change log

### 2026-10-11 — global TMDb vertical slice

- Approved and implemented adult-inclusive, globally scoped discovery.
- Extended shared provider candidates and TMDb mapping.
- Added canonical adult/runtime/popularity and season TMDb ID storage.
- Applied the new migration without resetting the existing volume.
- Added idempotent single-title and 50-title sample worker modes.
- Added retry reclamation for failed/dead-letter idempotent jobs.
- Added database-backed readiness, catalog, detail, and sync-status APIs.
- Added global API throttling and catalog cache directives.
- Corrected catalog-list rating correlation so list ratings and rating sorting use each outer work ID, with incomplete values consistently sorted last.
- Added the Reel Atlas public frontend and development sync dashboard.
- Imported and verified 25 movies and 25 series.
- Completed typecheck, lint, unit, end-to-end, build, HTTP, database, and visual smoke validation.
- Kept historical backfill and automatic scheduling disabled pending Phase 2 queue/checkpoint controls.

### 2026-10-11 — staged implementation re-verification

- Audited staged and unstaged source, configuration, migrations, contracts, tests, runtime behavior, and production behavior without Git writes.
- Fixed duplicate/invalid query handling, literal wildcard search, human-readable genre normalization, correlated genre/country/episode SQL, null-safe ordering, and list aggregation efficiency.
- Added `/catalog/stats`; kept operational `/sync/status` and `/dev/sync` unavailable in production.
- Corrected the detail API contract (`title`), removed internal workflow-field leakage, and bounded large release/provider payloads with exact totals.
- Corrected server API-origin normalization, request timeouts, typed 404 handling, canonical detail metadata, mobile navigation, focus visibility, and reduced-motion behavior.
- Added `/credits`, the approved TMDb logo, provider notices, and validated regional watch links.
- Hardened TMDb retries, input/date validation, daily sample refresh idempotency, database conflict retries, country/language naming, offer expiry, and provider-link safety.
- Verified preserved data, clean migrations/seeds, unit/E2E tests, typecheck, lint, production build, production dependency audit, live TMDb credentials, API edge cases, all frontend routes, and production-only route guards.
- The current newly imported sample contains no legacy `FESTIVAL` mappings, and all active offers have validated destination URLs. Older external volumes may still require a targeted refresh.
