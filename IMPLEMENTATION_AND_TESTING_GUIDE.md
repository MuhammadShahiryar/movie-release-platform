# Movie Release Platform — Implementation and Testing Guide

Last code and local-data review: **2026-10-11 (Asia/Karachi)**

This is the central reference for the current Movie Release Platform, presented in the UI as **Reel Atlas**. It documents what exists in the repository now, how data moves through the system, how to run and test it safely, what has been verified, and what remains incomplete.

The implementation is a working vertical slice, not a finished production platform. Public catalog browsing and controlled TMDb ingestion work; historical synchronization, authentication, editorial tools, user features, and production operations are not yet implemented.

The approved design for the next synchronization phase is documented in [`HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md`](./HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md). Its scope decisions are approved, but its implementation has **not started** and the full backfill is not authorized to run.

## 1. Implementation Documentation

### 1.1 Implementation status at a glance

| Area                           | Status                                | Current behavior                                                                                                                          |
| ------------------------------ | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo and tooling           | Complete for current scope            | pnpm workspaces, Turborepo, pinned Node/pnpm, formatting, linting, type checking, tests, and builds                                       |
| Local infrastructure           | Complete                              | PostgreSQL 16, Redis 7, and Mailpit run through Docker Compose with health checks                                                         |
| Database                       | Complete for the designed foundation  | 37 application tables, 3 migrations, `pg_trgm`, constraints, indexes, and idempotent reference seeds                                      |
| TMDb client and mapper         | Complete for the vertical slice       | Credential verification, global discovery, movie/TV detail retrieval, retry/timeout handling, validation, and provider-neutral mapping    |
| Ingestion                      | Complete for targeted and sample runs | Job idempotency, transactional upserts, payload history, field provenance, ratings, releases, watch offers, and outbox records            |
| Catalog API                    | Complete for the vertical slice       | Health, catalog statistics, list/detail reads, filtering, sorting, pagination, cache headers, and process-local rate limiting             |
| Public web UI                  | Complete for the vertical slice       | Home, movies, TV, search, detail, credits, responsive navigation, loading, error, empty, and not-found states                             |
| Development diagnostics        | Complete for local use                | Read-only sync status API and page; hidden and returned as 404 in production                                                              |
| Historical and continuous sync | Plan approved; implementation pending | No scheduler, queues, checkpoints, daily-export reconciliation, or historical backfill runner; formal plan awaits implementation approval |
| Episode ingestion              | Pending                               | Season summaries are stored; individual episode rows are not imported                                                                     |
| Authentication and admin       | Schema foundation only                | Tables and roles exist; endpoints, guards, workflows, and UI do not                                                                       |
| Watchlists and notifications   | Schema foundation only                | Tables exist; application services, delivery workers, and UI do not                                                                       |
| Deployment and operations      | Pending                               | No CI/CD, production hosting, shared rate-limit store, monitoring, backups, or deployment configuration                                   |

### 1.2 Verified local data snapshot

The preserved development database was queried during this review. These counts describe local verification data, not product limits or guaranteed fixture values.

| Record                       | Count |
| ---------------------------- | ----: |
| Published movies             |    25 |
| Published series             |    25 |
| Successful ingestion jobs    |    50 |
| Failed ingestion jobs        |     0 |
| Genres                       |    20 |
| Countries/reference rows     |   236 |
| Languages/reference rows     |    19 |
| Seasons                      |   468 |
| Episodes                     |     0 |
| Release events               | 1,671 |
| Active watch offers          | 5,734 |
| Raw source payload snapshots |    50 |
| Outbox events                |    50 |
| Rating observations          |    49 |
| Applied Drizzle migrations   |     3 |

The published sample's first-known dates range from `1952-12-26` through `2026-10-29`.

Current sample-data observations:

- Release events contain 1,071 `THEATRICAL`, 489 `DIGITAL_PURCHASE`, 28 `PHYSICAL`, and 83 `OTHER` rows. There are no legacy `FESTIVAL` rows in the current volume.
- All 5,734 active offer rows have a validated TMDb destination URL in the current volume.

### 1.3 Technology and runtime architecture

| Layer                | Technology                         | Responsibility                                                       |
| -------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| Web                  | Next.js 16, React 19, TypeScript   | Server-rendered catalog UI and navigation                            |
| API                  | NestJS 12, Drizzle ORM             | Public read API, health checks, and development diagnostics          |
| Worker               | NestJS application context         | TMDb discovery/detail calls and all provider-driven database writes  |
| Database             | PostgreSQL 16                      | Canonical catalog, source history, operations, and future user data  |
| Future queue/cache   | Redis 7                            | Provisioned locally but not currently used by application code       |
| Future email testing | Mailpit                            | Provisioned locally but no email-producing feature currently uses it |
| Repository           | pnpm 12 workspaces and Turborepo 2 | Dependency management and cross-workspace tasks                      |

```mermaid
flowchart LR
    Browser[Browser]
    Web[Next.js web<br/>port 3000]
    API[NestJS API<br/>port 4000, prefix /api]
    Worker[NestJS worker<br/>application context]
    TMDB[TMDb API v3]
    DB[(PostgreSQL 16<br/>port 5432)]
    Redis[(Redis 7<br/>port 6379)]
    Mailpit[Mailpit<br/>SMTP 1025 / UI 8025]

    Browser --> Web
    Web -->|server-side JSON requests| API
    API -->|read queries| DB
    Worker -->|HTTPS discovery and detail| TMDB
    Worker -->|transactional writes| DB
    Worker -. planned queues .-> Redis
    API -. future notifications .-> Mailpit
```

The browser never receives a TMDb credential. The web app reads the internal API, the public API reads PostgreSQL, and only the worker communicates with TMDb and writes synchronized provider data.

### 1.4 Repository structure and ownership

```text
movie-release-platform/
├── apps/
│   ├── api/                 NestJS public/read API and API tests
│   ├── web/                 Next.js public UI, pages, components, and styles
│   └── worker/              TMDb client, mapper, sample runner, and ingestion
├── packages/
│   ├── config/              Zod-validated API and worker environment contracts
│   ├── db/                  Drizzle schema, migrations, client, and seeds
│   └── shared/              Provider-neutral ingestion interfaces
├── scripts/
│   └── tmdb-spike.mjs       Research/spike utility, not the production worker
├── reports/tmdb/            Captured TMDb research output
├── docker-compose.yml       PostgreSQL, Redis, and Mailpit
├── package.json             Root task entry points
├── pnpm-workspace.yaml      Workspace and dependency-build policy
├── turbo.json               Cross-workspace task graph
├── HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md
└── IMPLEMENTATION_AND_TESTING_GUIDE.md
```

Important modules:

| File/module                                | What it does                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `apps/api/src/app.setup.ts`                | Adds `/api`, Helmet, compression, cookies, validation pipe, exact-origin CORS, and shutdown hooks |
| `apps/api/src/catalog/`                    | Parses catalog queries and executes public statistics/list/detail reads                           |
| `apps/api/src/sync/`                       | Produces development-only job and catalog diagnostics                                             |
| `apps/api/src/database/`                   | Owns the API PostgreSQL connection and readiness ping                                             |
| `apps/web/src/lib/api.ts`                  | Server-only internal API client, types, timeout/error behavior, and TMDb image URL validation     |
| `apps/web/src/components/catalog-page.tsx` | Shared filters, result count, out-of-range redirect, grid, and pagination for movies/TV/search    |
| `apps/web/src/components/catalog-card.tsx` | Poster fallback, type/adult badges, year, rating, and genre presentation                          |
| `apps/web/src/app/title/[slug]/page.tsx`   | Detail fetch, 404 translation, metadata, release/season/offer presentation, and source link       |
| `apps/worker/src/providers/tmdb/`          | TMDb HTTP client, response types, mapping, validation, and retry behavior                         |
| `apps/worker/src/ingestion/`               | Sample discovery plus idempotent transactional persistence                                        |
| `packages/db/src/schema.ts`                | All 37 relational tables, enums, constraints, and indexes                                         |
| `packages/db/src/seed.ts`                  | Idempotent seed/upsert of 5 roles, 6 countries, and 18 languages                                  |
| `packages/shared/src/provider.ts`          | Provider-neutral candidate contracts used between the mapper and ingestion layer                  |

### 1.5 End-to-end workflows

#### Catalog read flow

```mermaid
sequenceDiagram
    participant U as User
    participant W as Next.js web
    participant A as NestJS API
    participant D as PostgreSQL

    U->>W: Open page or submit GET filter form
    W->>A: GET /api/catalog, /stats, or /:slug
    A->>A: Validate and normalize scalar parameters
    A->>D: Read published, non-deleted catalog records
    D-->>A: Canonical rows and related data
    A-->>W: Typed JSON and cache/rate-limit headers
    W-->>U: Server-rendered HTML
```

All catalog forms use GET query parameters, so filtered pages are linkable and browser navigation works without client-side state. Most web components are React Server Components. The global error page is the only current client component: it logs the error in `useEffect` and invokes Next.js `reset()` when **Try again** is clicked. The mobile menu uses native `<details>/<summary>` events and needs no JavaScript state hook.

#### TMDb ingestion flow

```mermaid
sequenceDiagram
    participant C as One-shot/sample command
    participant S as Sample service
    participant I as Ingestion service
    participant T as TMDb API
    participant D as PostgreSQL

    C->>S: Optional sample counts and concurrency
    S->>T: Verify /configuration
    S->>T: Discover global movie/TV IDs
    S->>I: media kind, ID, idempotency key
    I->>D: Insert or resolve ingestion job
    I->>T: Fetch detail plus appended data
    T-->>I: JSON payload
    I->>I: Validate and map provider candidate
    I->>D: Transactional canonical/source upserts
    I->>D: Payload, provenance, rating, offers, releases, outbox
    I->>D: Mark job succeeded or failed
```

### 1.6 Backend/API behavior

#### Cross-cutting API configuration

- Default base URL: `http://localhost:4000/api`.
- The API listens on `0.0.0.0` and uses `PORT` (default `4000`).
- CORS accepts the single configured `WEB_ORIGIN` and permits credentials.
- Helmet security headers, response compression, cookie parsing, and Nest's global validation pipe are installed.
- The current controllers are read-only. No public mutation route is implemented.
- PostgreSQL readiness is checked with a database ping; Redis and Mailpit are not readiness dependencies.

#### Rate limiting

All API endpoints use Nest's global throttler guard with a limit of **120 requests per 60,000 milliseconds**. The default in-memory/single-process tracker is used. Rate-limit headers include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`; rejected requests return HTTP `429`.

This is suitable for local/single-instance testing. A shared store, trusted-proxy/IP policy, and multi-instance behavior remain production work.

#### HTTP and application caching

| Route              | `Cache-Control`                                  |
| ------------------ | ------------------------------------------------ |
| `/catalog`         | `public, max-age=30, stale-while-revalidate=120` |
| `/catalog/stats`   | `public, max-age=30, stale-while-revalidate=120` |
| `/catalog/:slug`   | `public, max-age=60, stale-while-revalidate=300` |
| `/sync/status`     | `no-store`                                       |
| Root/health routes | No controller-specific cache directive           |

The web API client deliberately uses `fetch(..., { cache: "no-store" })`; therefore, these response directives are for browsers/proxies/CDNs rather than a Next.js data cache. Redis caching and invalidation are not implemented.

#### Endpoint summary

| Method | Path                 | Availability          | Purpose                                                     |
| ------ | -------------------- | --------------------- | ----------------------------------------------------------- |
| `GET`  | `/api/`              | All environments      | API identity/status                                         |
| `GET`  | `/api/health/live`   | All environments      | Process liveness only                                       |
| `GET`  | `/api/health/ready`  | All environments      | Process and PostgreSQL readiness                            |
| `GET`  | `/api/catalog/stats` | All environments      | Published catalog counts/date range                         |
| `GET`  | `/api/catalog`       | All environments      | Filtered, sorted, paginated public catalog                  |
| `GET`  | `/api/catalog/:slug` | All environments      | Public title detail                                         |
| `GET`  | `/api/sync/status`   | Development/test only | Catalog and recent ingestion diagnostics; 404 in production |

#### Root and health responses

```json
// GET /api/
{ "name": "movie-release-platform-api", "status": "ok" }

// GET /api/health/live
{ "status": "ok" }

// GET /api/health/ready
{
  "status": "ok",
  "checks": { "process": "ok", "database": "ok" }
}
```

#### `GET /api/catalog/stats`

Counts only works where `deleted_at IS NULL` and `publication_status = 'PUBLISHED'`. Season and episode totals are joined back to those published works.

```json
{
  "data": {
    "movies": 25,
    "tv": 25,
    "seasons": 468,
    "episodes": 0,
    "earliestDate": "1952-12-26",
    "latestDate": "2026-10-29"
  }
}
```

#### `GET /api/catalog` parameters

| Parameter | Accepted values                                                   | Default                           | Behavior                                                                                    |
| --------- | ----------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------- |
| `type`    | `all`, `movie`, `tv`                                              | `all`                             | `tv` maps to canonical `SERIES`                                                             |
| `q`       | Text, up to 120 characters                                        | Omitted                           | Case-insensitive literal substring search of canonical title; `%`, `_`, and `\` are escaped |
| `year`    | Integer from 1870 through 2200                                    | Omitted                           | Matches `firstKnownDate` within that calendar year                                          |
| `country` | Exactly two ASCII letters                                         | Omitted                           | Normalized to uppercase and matched against work-country relationships                      |
| `genre`   | Name or slug, up to 80 characters                                 | Omitted                           | Diacritics removed and punctuation/spaces normalized to a lowercase slug                    |
| `sort`    | `popularity`, `rating`, `release_date`, `title`, `recently_added` | `popularity`                      | Latest measured source rating is used for rating sort                                       |
| `order`   | `asc`, `desc`                                                     | `asc` for title; otherwise `desc` | Null rating/date/popularity values sort last                                                |
| `page`    | Positive safe integer, maximum 1,000,000                          | `1`                               | Offset-based page number                                                                    |
| `limit`   | Positive safe integer                                             | `24`                              | Capped at `50`; values above 50 become 50                                                   |

Every supported scalar parameter may be supplied at most once. Invalid and duplicate values return HTTP `400`. Unknown query keys are currently ignored because a DTO whitelist is not applied to the record-shaped catalog query; rejecting unknown keys is a future hardening item.

Example:

```bash
curl -i 'http://localhost:4000/api/catalog?type=movie&genre=Science%20Fiction&country=US&sort=rating&order=desc&page=1&limit=12'
```

Response shape:

```json
{
  "data": [
    {
      "id": "uuid",
      "slug": "example-2026-tmdb-movie-123",
      "type": "MOVIE",
      "seriesKind": null,
      "title": "Example",
      "originalTitle": "Example",
      "overview": "...",
      "firstKnownDate": "2026-10-01",
      "posterPath": "/poster.jpg",
      "backdropPath": "/backdrop.jpg",
      "isAdult": false,
      "productionStatus": "Released",
      "runtimeMinutes": 110,
      "popularity": 42.1,
      "rating": 8.1,
      "voteCount": 120,
      "genres": [{ "slug": "science-fiction", "name": "Science Fiction" }],
      "countries": [{ "code": "US", "name": "United States" }]
    }
  ],
  "meta": {
    "type": "movie",
    "genre": "science-fiction",
    "country": "US",
    "sort": "rating",
    "order": "desc",
    "page": 1,
    "limit": 12,
    "total": 1,
    "totalPages": 1
  }
}
```

`totalPages` is at least `1`, including empty result sets. Ordering is stabilized by work ID after the selected sort expression.

#### `GET /api/catalog/:slug`

The slug must contain 1–160 lowercase letters, digits, or hyphens. Only published, non-deleted works are returned. A missing or malformed slug returns the same public 404.

The detail projection contains:

- Canonical title metadata, artwork paths, adult flag, runtime, popularity, and timestamps.
- Genres and production countries.
- All mapped seasons and their provider-reported `episodeCount` plus the count of actually persisted episode rows.
- The latest rating observation.
- Active source references.
- Up to 30 release rows, newest first, plus the full `releaseCount`.
- Up to 36 active watch offers, ordered by country/provider, plus the full `offerCount`.

Internal publication/review fields are intentionally omitted. The release detail query currently does **not** filter the release row's `is_published` flag; publication is gated at the work level only. Release-level editorial semantics must be decided before editorial workflows go live.

Abbreviated response:

```json
{
  "data": {
    "id": "uuid",
    "slug": "spider-man-brand-new-day-2026-tmdb-movie-969681",
    "type": "MOVIE",
    "seriesKind": null,
    "title": "Spider-Man: Brand New Day",
    "releases": [
      {
        "id": "uuid",
        "countryCode": "US",
        "releaseType": "THEATRICAL",
        "releaseDate": "2026-07-31",
        "datePrecision": "DAY",
        "notes": null
      }
    ],
    "releaseCount": 124,
    "offers": [
      {
        "countryCode": "US",
        "offerType": "FLATRATE",
        "providerName": "Example Provider",
        "logoPath": "/provider-logo.jpg",
        "destinationUrl": null
      }
    ],
    "offerCount": 266,
    "seasons": [],
    "sources": [
      {
        "source": "TMDB",
        "externalId": "969681",
        "sourceUrl": "https://www.themoviedb.org/movie/969681",
        "fetchedAt": "2026-10-10T00:00:00.000Z"
      }
    ],
    "rating": {
      "value": 7.1,
      "scale": 10,
      "voteCount": 100,
      "measuredAt": "..."
    }
  }
}
```

The example illustrates the contract; counts and title data change with the database.

#### `GET /api/sync/status`

In development/test, this returns published catalog totals, job counts by status, the ten most recently created jobs, and a scheduler object that explicitly reports manual mode and disabled historical backfill. In `NODE_ENV=production`, it returns HTTP `404`.

#### Error format

Nest-generated errors use this general shape:

```json
{
  "message": "Catalog title not found",
  "error": "Not Found",
  "statusCode": 404
}
```

Validation messages may be a string or an array depending on where validation fails. TMDb credentials and database connection strings are not returned by these endpoints.

### 1.7 Database structure and relationships

The schema contains 37 application tables. The main domains are:

| Domain                   | Tables                                                                                                                                                                         | Purpose/status                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Canonical catalog        | `works`, `seasons`, `episodes`, `genres`, `work_genres`, `countries`, `work_countries`, `languages`, `work_languages`, `work_translations`, `alternate_titles`, `slug_history` | Core title model; works/seasons/genres/countries are actively used; several localization/history tables are foundations only           |
| Release and availability | `release_events`, `watch_providers`, `work_watch_offers`, `source_ratings`                                                                                                     | Actively populated for supported TMDb data                                                                                             |
| Source and provenance    | `source_records`, `source_payloads`, `field_provenance`, `manual_overrides`, `merge_candidates`                                                                                | Source identity/history and reconciliation foundations; approved overrides are respected by ingestion, but no management API/UI exists |
| Ingestion operations     | `ingestion_jobs`, `outbox_events`                                                                                                                                              | Actively records ingestion status and deduplicated `WORK_INGESTED` events; no outbox publisher exists                                  |
| Editorial                | `editorial_collections`, `editorial_collection_works`, `publication_reviews`                                                                                                   | Schema only                                                                                                                            |
| Identity and access      | `users`, `roles`, `user_roles`, `auth_sessions`, `refresh_tokens`, `one_time_tokens`                                                                                           | Schema and role seeds only                                                                                                             |
| User features            | `user_watchlist`, `notification_preferences`, `notification_occurrences`, `user_notifications`                                                                                 | Schema only                                                                                                                            |
| Audit                    | `audit_logs`                                                                                                                                                                   | Schema only; application logging into it is not implemented                                                                            |

```mermaid
erDiagram
    WORKS ||--o{ SEASONS : contains
    SEASONS ||--o{ EPISODES : contains
    WORKS ||--o{ WORK_GENRES : classified_as
    GENRES ||--o{ WORK_GENRES : classifies
    WORKS ||--o{ WORK_COUNTRIES : originates_in
    COUNTRIES ||--o{ WORK_COUNTRIES : identifies
    WORKS ||--o{ RELEASE_EVENTS : has
    SOURCE_RECORDS ||--o{ RELEASE_EVENTS : supplies
    WORKS ||--o{ WORK_WATCH_OFFERS : has
    WATCH_PROVIDERS ||--o{ WORK_WATCH_OFFERS : supplies
    SOURCE_RECORDS ||--o{ WORK_WATCH_OFFERS : observes
    SOURCE_RECORDS ||--o{ SOURCE_PAYLOADS : versions
    SOURCE_RECORDS }o--|| WORKS : maps_to
    SOURCE_RECORDS ||--o{ FIELD_PROVENANCE : selected_by
    WORKS ||--o{ SOURCE_RATINGS : measured_by
    WORKS ||--o{ OUTBOX_EVENTS : emits
    USERS ||--o{ USER_ROLES : assigned
    ROLES ||--o{ USER_ROLES : grants
    USERS ||--o{ USER_WATCHLIST : owns
    WORKS ||--o{ USER_WATCHLIST : tracked_in
```

Important constraints and indexes include:

- Unique public work slug and trigram GIN index on canonical title.
- Work type/series-kind, nonnegative runtime, and nonnegative popularity checks.
- Unique source identity by `(source, external_kind, external_id)`.
- Unique season number per work and unique TMDb season ID.
- Unique release occurrence by `(source_record_id, source_occurrence_key)`.
- Unique watch offer by source, country, provider, and offer type.
- Unique ingestion idempotency key and outbox deduplication key.
- Field provenance must reference exactly one source record or manual override.
- Foreign keys generally cascade ownership data and restrict/set-null shared references deliberately.

#### Seeds and reference data

`db:seed` idempotently upserts:

- Roles: `USER`, `VIEWER`, `EDITOR`, `ADMIN`, and `SUPER_ADMIN` with planned permission strings.
- Initial countries: PK, IN, KR, JP, US, and GB.
- Initial languages: 18 common language codes.

Ingestion adds newly encountered valid country/language codes with an English display-name attempt and `is_enabled=false`. Existing seed records stay enabled. Public catalog queries currently do not filter on `is_enabled`; that flag is reserved for future curation.

#### Write and retention behavior

- One title is persisted in a single PostgreSQL transaction.
- A successful idempotency key is replayed without refetching or duplicating canonical/source/outbox rows.
- `FAILED` and `DEAD_LETTER` jobs can be atomically reclaimed; other existing statuses are returned as replays.
- Serialization failure, deadlock, and lock-not-available database errors receive up to three persistence attempts.
- Approved manual overrides protect corresponding canonical work fields during refresh.
- A raw source payload snapshot is inserted only when its SHA-256 payload hash changes.
- Source ratings are observations; the API uses the latest `measured_at` value.
- Existing active offers from the same source record are expired before refreshed offers are upserted/reactivated.
- Genre relationships are replaced on refresh.
- Seasons and release events are upserted, but stale rows are not removed.
- Production-country relationships are added, but stale relationships are not removed.
- Retention columns exist, but ingestion does not assign retention dates and no purge task exists. The approved next phase will keep each latest payload indefinitely and delete superseded versions after 120 days.

### 1.8 TMDb and external-data integration

#### Credentials

Credential resolution order is:

1. `TMDB_BEARER_TOKEN`
2. `TMDB_API_KEY`
3. Compatibility aliases `API_Read_Access_Token` and `API_KEY`

Bearer authentication is preferred. Credentials belong only in the ignored root `.env`; never place them in `NEXT_PUBLIC_*` variables or commit them.

#### Requests and mapping

| Operation        | TMDb request/data                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Credential check | `GET /3/configuration`                                                                                                                             |
| Discovery        | `GET /3/discover/movie` and `/3/discover/tv`, popularity descending, no forced region, adult-inclusive, page-by-page until sample count is reached |
| Movie detail     | `/3/movie/:id` with `release_dates,watch/providers,external_ids` appended                                                                          |
| TV detail        | `/3/tv/:id` with `content_ratings,watch/providers,external_ids` appended                                                                           |

The mapper persists title fields, overview, language/origins, primary date, artwork, adult flag, production status, runtime, popularity, genres, season summaries, ratings, movie release events, and watch-provider availability. Appended external IDs and TV content ratings are retained in the raw payload but are not projected into dedicated canonical tables yet.

Movie release mapping is:

|                TMDb type | Stored type                                                |
| -----------------------: | ---------------------------------------------------------- |
|             1 — Premiere | `OTHER` because TMDb does not establish festival semantics |
| 2/3 — Limited/Theatrical | `THEATRICAL`                                               |
|              4 — Digital | `DIGITAL_PURCHASE`                                         |
|             5 — Physical | `PHYSICAL`                                                 |
|                   6 — TV | `TV_BROADCAST`                                             |

TV detail does not contain equivalent country-specific release-date data, so the mapper creates no TV release events and records a warning. TV seasons are summaries from the series response; individual season/episode endpoints are not called.

Watch availability uses TMDb's regional provider data, which is supplied by JustWatch. The stored destination is TMDb's regional watch page, not a guaranteed provider deep link. It is accepted only when it is HTTPS, credential-free, uses the standard HTTPS port, and is hosted by `themoviedb.org` or `www.themoviedb.org`.

#### Reliability and input safety

- 15-second timeout per HTTP attempt.
- Three total attempts for network failure, timeout, invalid JSON, HTTP 429, and HTTP 5xx.
- Numeric-seconds or HTTP-date `Retry-After` support; otherwise bounded exponential delay.
- Permanent 4xx errors such as 401 are not retried.
- External IDs must be positive integers; ingestion further limits them to a safe positive 32-bit integer.
- Calendar dates are validated rather than accepted by format alone.
- Missing title is fatal; missing overview/poster and TV regional-date limitations become warnings.
- Negative popularity is discarded with a warning; nonpositive runtime is stored as null.

#### Worker modes

| `WORKER_MODE` | Behavior                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `one-shot`    | Requires media kind, external ID, and idempotency key; imports one title, prints JSON, and exits                                   |
| `sample`      | Verifies credentials, discovers requested popular movie/TV IDs, imports them with bounded concurrency, prints a summary, and exits |
| `continuous`  | Initializes and stays alive but currently starts no queue consumer or schedule; it is intentionally an idle foundation             |

Sample keys are `tmdb:sample:v2:<YYYY-MM-DD>:<kind>:<id>`. A same-day rerun replays completed jobs; a later UTC date can refresh volatile data. Callers must keep one-shot keys uniquely tied to their intended input because an existing key is replayed without comparing its stored media kind/ID to new arguments.

### 1.9 Frontend pages, components, hooks, and events

| Route           | Implemented behavior                                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`             | Hero, GET search form, database-backed movie/series/season statistics, and 12 popular catalog cards                                                 |
| `/movies`       | Movie-only catalog with query, year, country, genre, sort, direction, and pagination                                                                |
| `/tv`           | Series-only catalog with the same filter/sort controls                                                                                              |
| `/search`       | Combined movie/series catalog with the same controls                                                                                                |
| `/title/[slug]` | Dynamic metadata, poster/backdrop fallback, title facts, genres, origins, seasons, release table, active offers, source link, and return navigation |
| `/credits`      | TMDb logo and required notice plus JustWatch data attribution                                                                                       |
| `/dev/sync`     | Development-only totals, scheduler status, and ten recent jobs; `notFound()` in production                                                          |

Behavior and safeguards:

- Server requests have a 10-second timeout and convert API 404s into the Next.js not-found state.
- `API_ORIGIN` is treated as an origin and `/api` is appended. `NEXT_PUBLIC_API_BASE_URL`, if used, must already be the complete API base including `/api`.
- Only HTTP/HTTPS API URLs are accepted; query/hash fragments are stripped.
- TMDb image paths and image sizes are allowlisted, and Next.js allows only `https://image.tmdb.org/t/p/**`.
- Cards show artwork fallbacks, movie/series/miniseries labels, adult badges, rating fallback, and up to two genres.
- Pagination preserves active filters. A nonempty out-of-range page redirects to the last valid page.
- An empty result has `totalPages=1`. If a caller explicitly requests a very high page for a query with zero total results, the current UI does not normalize that page; this is a minor known edge case.
- The filter form applies browser-level length, number range, and two-letter country constraints, while the API remains authoritative.
- Header/footer sync links and the sync page are removed in production.
- Keyboard focus styles, semantic forms/navigation/tables, poster alt text, reduced-motion rules, and responsive breakpoints at 780px/560px are implemented.
- Browser and assistive-technology coverage is still manual; no automated web component/browser suite exists.

### 1.10 Security and privacy posture

Implemented now:

- Provider secrets remain server-side.
- Environment schemas validate API/worker input; production API startup requires a JWT secret of at least 32 characters even though auth routes are not implemented yet.
- Helmet, exact-origin CORS, input bounds, trusted watch URLs, safe image host configuration, and generic provider HTTP errors reduce common exposure risks.
- Catalog reads include only published, non-deleted works and use parameterized Drizzle/SQL expressions.
- Public detail omits publication/review workflow fields.

Not implemented yet:

- Authentication, authorization guards, CSRF strategy for future mutations, account privacy flows, audit-log writing, production secret management, abuse monitoring, and security event alerting.
- Shared/distributed rate limiting and trusted reverse-proxy configuration.
- A legal/product control to hide adult content. The approved current behavior discovers, stores, and displays all returned TMDb data; adult titles receive a visible badge.

### 1.11 Known limitations and next implementation work

The historical synchronization design is now approved at the scope level and specified in [`HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md`](./HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md). Code implementation and execution remain blocked on a separate explicit approval.

Priority order from the current codebase:

1. Define source ownership and deletion/reconciliation rules for countries, seasons, and releases.
2. Implement queues, scheduler, leases/checkpoints, dead-letter handling, and TMDb daily-ID export reconciliation.
3. Run the separately gated 1,000-title canary after the queue/inventory foundation passes verification, then measure storage, throughput, and failures before requesting full-backfill approval.
4. Add episode-detail ingestion and decide whether release-level `is_published` must gate public output.
5. Establish objective display-quality/publication rules instead of automatically publishing every successfully mapped title.
6. Add API integration coverage for catalog queries and database writes, plus browser tests for web routes and accessibility.
7. Implement identity/RBAC/editorial review before exposing any mutation or admin interface.
8. Implement watchlists, notification generation/delivery, and outbox publishing.
9. Add production Redis use, logging, metrics/tracing, alerting, backups, CI/CD, and deployment configuration.

### 1.12 Approved historical synchronization scope (not implemented)

| Category        | Approved for the next phase                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Titles          | All eligible movies and television series dated from `1990-01-01` onward                                                |
| Date rule       | Movie primary/first-known release date; TV first-air date; inclusive 1990 boundary                                      |
| Unknown dates   | Retain as pending inventory and retry; do not publish or permanently discard                                            |
| Future coverage | All currently discoverable future-dated titles plus daily discovery of future additions, without a fixed product cutoff |
| Adult content   | Included without discovery/storage/display exclusion                                                                    |
| Publication     | Auto-publish eligible mapped titles; missing optional poster/overview remains a warning                                 |
| Metadata        | Current supported title, season-summary, rating, release, availability, source, provenance, and raw-payload fields      |
| Retention       | Keep the latest raw payload indefinitely; delete superseded versions after 120 days                                     |
| Execution       | Local foundation and 1,000-title canary first; full backfill requires a separate post-canary approval                   |
| Schedule        | Hourly changes, daily inventory/future reconciliation, weekly slower refresh, and five-minute recovery                  |

Explicitly later: individual episodes, people/cast/crew, videos, companies, expanded images/credits, additional providers, auth/admin workflows, watchlists/notifications, and production hosting/operations.

## 2. Comprehensive Testing Guide

### 2.1 Testing strategy and data safety

Use the following strategy:

- Preserve the existing `postgres_data` Docker volume for normal verification.
- Run read-only queries against `movie_platform` when checking current records.
- Use a specifically named temporary database for migration/seed tests.
- Run sample or one-shot ingestion only when database mutation is intended.
- Never use `docker compose down -v` for routine testing; it deletes the PostgreSQL volume.
- Never reuse an idempotency key when a real provider refresh is intended.

### 2.2 Prerequisites

- Node `24.x` as pinned by `.nvmrc` (`24.21.0`) and enforced as `>=24 <25`.
- Corepack and pnpm `12.10.0` from the root `packageManager` field.
- Docker Desktop/Engine with Compose.
- Root `.env` ignored by Git and containing one valid TMDb credential.
- Default ports available, or a consistent explicit override.

| Service      | Default port |
| ------------ | -----------: |
| Web          |         3000 |
| API          |         4000 |
| PostgreSQL   |         5432 |
| Redis        |         6379 |
| Mailpit SMTP |         1025 |
| Mailpit UI   |         8025 |

Check versions and ports:

```bash
node --version
corepack pnpm --version
docker --version
docker compose version
lsof -nP -iTCP:3000 -sTCP:LISTEN
lsof -nP -iTCP:4000 -sTCP:LISTEN
```

### 2.3 Environment setup

From the repository root:

```bash
cp .env.example .env
```

Set either of these in `.env` without printing it:

```dotenv
TMDB_BEARER_TOKEN=your_tmdb_v4_read_access_token
# or
TMDB_API_KEY=your_tmdb_v3_api_key
```

Relevant local defaults:

```dotenv
NODE_ENV=development
APP_ENV=development
WEB_ORIGIN=http://localhost:3000
API_ORIGIN=http://localhost:4000
PORT=4000
DATABASE_URL=postgresql://app:app_password@localhost:5432/movie_platform
REDIS_URL=redis://localhost:6379
```

Notes:

- The API and worker explicitly search for `../../.env` and `.env` from their workspace execution context.
- The web client defaults to `http://localhost:4000/api`. For a custom port/origin, export `API_ORIGIN` in the shell that starts the web app or configure its runtime environment.
- `NEXT_PUBLIC_API_BASE_URL` is optional and must be the full base, for example `http://localhost:4000/api`.
- `db:migrate` uses `DATABASE_URL` from the process or its local default; prefix the command with `DATABASE_URL=...` for a nondefault database.
- Do not expose TMDb credentials through `NEXT_PUBLIC_*`.

### 2.4 Install, start, migrate, and seed

```bash
corepack enable
corepack pnpm install --frozen-lockfile
docker compose up -d
docker compose ps
corepack pnpm db:migrate
corepack pnpm db:seed
```

Expected infrastructure state: PostgreSQL, Redis, and Mailpit report `healthy`. Seed output should report 6 countries, 18 languages, and 5 roles; repeated seed runs are safe upserts.

Start all workspaces:

```bash
corepack pnpm dev
```

This starts the web, API, and the currently idle continuous-mode worker. For clearer logs, use separate terminals:

```bash
corepack pnpm --filter @movie-platform/api start:dev
```

```bash
API_ORIGIN=http://localhost:4000 \
corepack pnpm --filter @movie-platform/web dev
```

Open:

- Web: `http://localhost:3000`
- API readiness: `http://localhost:4000/api/health/ready`
- Development sync page: `http://localhost:3000/dev/sync`
- Mailpit: `http://localhost:8025`

Do not expect Redis queues or email messages: those integrations are provisioned but not implemented.

### 2.5 Automated verification

Run from the repository root:

```bash
corepack pnpm format:check
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm test:e2e
corepack pnpm build
corepack pnpm audit --prod
git diff --check
```

`git diff --check` is read-only and checks whitespace errors; do not run Git commands that stage, commit, reset, or otherwise write repository state.

Verified on 2026-10-11 before this documentation-only pass:

| Check                                        | Result                               |
| -------------------------------------------- | ------------------------------------ |
| Frozen dependency install                    | Passed                               |
| Formatting                                   | Passed                               |
| Type checking                                | Passed across all six workspaces     |
| Linting                                      | Passed                               |
| API unit tests                               | 11/11 passed                         |
| Worker unit tests                            | 17/17 passed                         |
| API E2E                                      | 1/1 passed                           |
| Production builds                            | All six workspaces passed            |
| Production dependency audit                  | No known vulnerabilities             |
| Fresh database migration/seed                | 3 migrations, 37 tables, seed passed |
| Live TMDb credential check                   | Passed with zero-title sample        |
| Development and production route smoke tests | Passed                               |

Current automated coverage is deliberately limited:

- API units cover liveness/readiness and catalog query parsing/validation.
- API E2E covers only liveness, not the database-backed catalog.
- Worker units cover slug/ID validation, TMDb mapping, trusted URLs, retry behavior, daily sample keys, and concurrency validation.
- Transactional ingestion is not integration-tested against a real test database.
- The web app has lint/type/build checks but no unit, component, accessibility, or browser E2E suite.

### 2.6 TMDb credential and ingestion tests

#### Credential-only check without importing titles

```bash
WORKER_MODE=sample \
TMDB_SAMPLE_MOVIES=0 \
TMDB_SAMPLE_TV=0 \
TMDB_CONCURRENCY=1 \
corepack pnpm --filter @movie-platform/worker start
```

Expected: TMDb `/configuration` succeeds and the worker prints a summary with `requested`, `succeeded`, and `failed` all equal to zero.

#### Controlled sample import

This mutates the configured database:

```bash
WORKER_MODE=sample \
TMDB_SAMPLE_MOVIES=25 \
TMDB_SAMPLE_TV=25 \
TMDB_CONCURRENCY=1 \
corepack pnpm worker:sample:tmdb
```

Expected: up to 50 discovered unique IDs are attempted, individual failures are collected rather than aborting the full sample, and the JSON summary contains `requested`, `succeeded`, `failed`, and `failures`.

Use concurrency 1 for diagnosis and up to the validated maximum of 20 only after observing provider/database behavior. Environment validation limits each sample count to 0–100.

#### Targeted one-shot import

```bash
WORKER_MODE=one-shot \
INGEST_TMDB_MEDIA_KIND=movie \
INGEST_TMDB_EXTERNAL_ID=550 \
INGESTION_IDEMPOTENCY_KEY='manual:tmdb:movie:550:verification-v1' \
corepack pnpm worker:ingest:tmdb
```

Expected first-run response shape:

```json
{
  "jobId": "uuid",
  "status": "SUCCEEDED",
  "replayed": false,
  "workId": "uuid",
  "recordsCreated": 1,
  "recordsUpdated": 0
}
```

Repeat with the same key. Expected: `replayed: true`, the same job/work is returned, and no duplicate source/outbox row is created. Use a new key only for an intentional refetch.

#### Failure behavior

Validate on a disposable/test database where appropriate:

| Case                            | Expected result                                                |
| ------------------------------- | -------------------------------------------------------------- |
| Missing credentials             | Worker fails with `TMDb credentials are not configured`        |
| Invalid media kind/ID/key       | Rejected before provider/database work where validation occurs |
| TMDb 401/403                    | Immediate sanitized HTTP-status error, no retry                |
| TMDb 429/5xx                    | Up to three attempts, respecting `Retry-After`                 |
| Network timeout/invalid JSON    | Up to three attempts                                           |
| Mapping/persistence failure     | Job becomes `FAILED` with bounded error summary                |
| Reuse of failed/dead-letter key | Job is atomically reclaimed and attempted again                |

### 2.7 Backend API tests

#### Health and status

```bash
curl -i http://localhost:4000/api/
curl -i http://localhost:4000/api/health/live
curl -i http://localhost:4000/api/health/ready
curl -i http://localhost:4000/api/catalog/stats
curl -i http://localhost:4000/api/sync/status
```

Expected: HTTP 200 in development, readiness contains both checks as `ok`, catalog stats match published/non-deleted data, and sync status contains recent jobs. `/sync/status` must be 404 in production.

#### Pagination, filtering, and sorting

```bash
curl -i 'http://localhost:4000/api/catalog?type=movie&page=1&limit=5'
curl -i 'http://localhost:4000/api/catalog?type=tv&page=1&limit=5'
curl -i 'http://localhost:4000/api/catalog?q=spider&limit=5'
curl -i 'http://localhost:4000/api/catalog?genre=Science%20Fiction&limit=5'
curl -i 'http://localhost:4000/api/catalog?country=US&limit=5'
curl -i 'http://localhost:4000/api/catalog?year=2026&limit=5'
curl -i 'http://localhost:4000/api/catalog?sort=rating&order=desc&limit=5'
curl -i 'http://localhost:4000/api/catalog?sort=release_date&order=asc&limit=5'
curl -i 'http://localhost:4000/api/catalog?sort=title&limit=5'
```

Validate:

- `data.length <= limit` and `meta` echoes normalized filters.
- Movies/TV do not cross the requested type boundary.
- Search is case-insensitive and matches canonical title only.
- Human-readable genre names normalize to stored slugs.
- Country input is normalized to uppercase.
- Rating/date/popularity nulls remain last in both directions.
- Title defaults to ascending; all other sorts default to descending.
- No record is unpublished or soft-deleted.
- Adjacent pages do not duplicate rows under an unchanged database/order.

#### Detail contract

```bash
curl -i \
  http://localhost:4000/api/catalog/spider-man-brand-new-day-2026-tmdb-movie-969681
```

Validate:

- The public field is `title`, not `canonicalTitle`.
- Publication status, deleted timestamp, and review fields are absent.
- At most 30 releases and 36 active offers are returned.
- `releaseCount` and `offerCount` reflect full matching totals.
- Expired offers are absent.
- Each season has both provider-reported `episodeCount` and numeric `persistedEpisodes`.
- Rating values are numbers, not PostgreSQL numeric strings.

#### Validation and error cases

```bash
curl -i 'http://localhost:4000/api/catalog?q=one&q=two'        # 400 duplicate
curl -i 'http://localhost:4000/api/catalog?country=Pakistan'   # 400
curl -i 'http://localhost:4000/api/catalog?year=1869'          # 400
curl -i 'http://localhost:4000/api/catalog?page=0'             # 400
curl -i 'http://localhost:4000/api/catalog?page=1000001'       # 400
curl -i 'http://localhost:4000/api/catalog?limit=1.5'          # 400
curl -i 'http://localhost:4000/api/catalog?sort=unsupported'   # 400
curl -i 'http://localhost:4000/api/catalog?q=%25'              # literal % search
curl -i http://localhost:4000/api/catalog/not-a-real-title     # 404
curl -i http://localhost:4000/api/catalog/UPPERCASE            # 404
```

#### Cache headers

```bash
curl -sSI http://localhost:4000/api/catalog
curl -sSI http://localhost:4000/api/catalog/stats
curl -sSI \
  http://localhost:4000/api/catalog/spider-man-brand-new-day-2026-tmdb-movie-969681
curl -sSI http://localhost:4000/api/sync/status
```

Confirm the directives documented in section 1.6. Do not infer application caching from the headers; repeat DB queries can still occur because the web fetch is `no-store` and no Redis cache exists.

#### Rate limiting

Run this only when temporarily receiving 429 responses will not disrupt other local tests:

```bash
for request_number in {1..125}; do
  curl -s -o /dev/null -w '%{http_code}\n' \
    http://localhost:4000/api/health/live
done
```

Expected: requests beyond the available 120-request window return `429`, subject to prior requests in the same window. Wait at least 60 seconds before subsequent API checks. Behind a proxy or with multiple API instances, treat results as nonproduction until proxy trust and a shared store are configured.

### 2.8 Database tests

#### Non-destructive current-data checks

```bash
docker compose exec -T postgres psql -U app -d movie_platform \
  -c "select type, count(*) from works where deleted_at is null and publication_status='PUBLISHED' group by type order by type;" \
  -c "select status, count(*), max(attempt_count) from ingestion_jobs group by status order by status;" \
  -c "select (select count(*) from seasons) seasons, (select count(*) from episodes) episodes, (select count(*) from release_events) releases, (select count(*) from work_watch_offers where expires_at is null) active_offers;" \
  -c "select count(*) from drizzle.__drizzle_migrations;"
```

Expected for the current sample snapshot: 25 `MOVIE`, 25 `SERIES`, 50 `SUCCEEDED`, 468 seasons, 0 episodes, 1,671 releases, 5,734 active offers, and 3 migrations.

Integrity spot checks:

```bash
docker compose exec -T postgres psql -U app -d movie_platform \
  -c "select idempotency_key, count(*) from ingestion_jobs group by idempotency_key having count(*) > 1;" \
  -c "select source, external_kind, external_id, count(*) from source_records group by source, external_kind, external_id having count(*) > 1;" \
  -c "select slug, count(*) from works group by slug having count(*) > 1;" \
  -c "select count(*) from field_provenance where (source_record_id is null) = (override_id is null);"
```

Expected: the duplicate queries return no rows and the invalid provenance count is zero.

#### Isolated migration and seed test

Use an exact, disposable name and do not point destructive commands at the preserved database:

```bash
docker compose exec -T postgres \
  createdb -U app movie_platform_test

DATABASE_URL=postgresql://app:app_password@localhost:5432/movie_platform_test \
corepack pnpm db:migrate

DATABASE_URL=postgresql://app:app_password@localhost:5432/movie_platform_test \
corepack pnpm db:seed

docker compose exec -T postgres psql -U app -d movie_platform_test \
  -c "select count(*) as application_tables from information_schema.tables where table_schema='public' and table_type='BASE TABLE';" \
  -c "select count(*) as migrations from drizzle.__drizzle_migrations;" \
  -c "select (select count(*) from roles) roles, (select count(*) from countries) countries, (select count(*) from languages) languages;"
```

Expected: 37 public application tables plus Drizzle's schema-managed migration table accounting as reported by the database query context, 3 migration rows, 5 roles, 6 seeded countries, and 18 seeded languages. Verify the exact table query result before cleanup.

After confirming every command targeted `movie_platform_test`, remove only that temporary database:

```bash
docker compose exec -T postgres \
  dropdb -U app --if-exists movie_platform_test
```

### 2.9 Frontend route and interaction tests

#### Home `/`

- [ ] Hero, search input, and both catalog action links render.
- [ ] Search submits a GET request to `/search?q=...`.
- [ ] Search input stops at 120 characters.
- [ ] Statistics come from `/catalog/stats`, not development sync status.
- [ ] Twelve or fewer popular cards render from the database.
- [ ] Poster fallback, movie/series/miniseries badge, adult badge, year, rating fallback, and genres display correctly.

#### Movies `/movies`

- [ ] Only movies render.
- [ ] Query, year, country, genre, sort, and direction work alone and together.
- [ ] Country rejects non-two-letter browser input and API remains authoritative.
- [ ] Result count and page indicator match API metadata.
- [ ] Previous/next links preserve every active filter.
- [ ] A nonempty out-of-range page redirects to the last page.

#### Television `/tv`

- [ ] Only series render.
- [ ] Miniseries are labeled when `seriesKind=LIMITED`.
- [ ] The same filter, sort, empty-state, and pagination checks pass.

#### Search `/search`

- [ ] Movies and series can appear together.
- [ ] Search is case-insensitive.
- [ ] `%` and `_` behave literally rather than as SQL wildcards.
- [ ] No-result filters render the empty panel without layout failure.

#### Detail `/title/[slug]`

- [ ] Dynamic page title/description and poster Open Graph data are correct.
- [ ] Backdrop and poster render or fall back without layout shift/failure.
- [ ] Original title appears only when different.
- [ ] Adult marker, date, runtime, rating, status, genres, and overview/fallback are correct.
- [ ] Country display falls back safely to a code when a human name is unavailable.
- [ ] Season summaries render and do not imply individual episode rows exist.
- [ ] Release rows show newest first; the count note appears when more than 30 exist.
- [ ] Only active offers render; the count note appears when more than 36 exist.
- [ ] Offers with a destination are links; null destinations remain nonclickable cards.
- [ ] TMDb source opens in a new tab with a safe `rel` attribute.
- [ ] Missing and malformed slugs render the application 404.

#### Credits `/credits`

- [ ] TMDb logo asset renders.
- [ ] The required TMDb non-endorsement notice is visible.
- [ ] JustWatch-through-TMDb availability attribution is visible.

#### Development sync `/dev/sync`

- [ ] Development mode shows counts, manual scheduler state, and up to ten recent jobs.
- [ ] Empty job data renders its empty state.
- [ ] Success/failure status and record counts/errors render correctly.
- [ ] Production mode returns 404 and no header/footer sync link remains.

#### Shared states, events, responsiveness, and accessibility

- [ ] Global loading skeleton appears during slow route data loading.
- [ ] Stop the API, load a catalog page, and confirm the global error UI appears.
- [ ] Restart the API, select **Try again**, and confirm `reset()` recovers the route.
- [ ] Desktop and mobile navigation contain all intended public destinations.
- [ ] Native mobile `<details>` menu opens/closes with pointer and keyboard.
- [ ] Keyboard focus is visible on links, buttons, inputs, selects, and menu summary.
- [ ] At `<=780px`, desktop navigation is replaced by the mobile menu.
- [ ] At `<=560px`, hero, filters, cards, tables, and detail content stay within the viewport.
- [ ] Horizontal release-table overflow is usable on narrow screens.
- [ ] `prefers-reduced-motion: reduce` suppresses nonessential animation/transition duration.
- [ ] Test Chrome, Safari, and Firefox manually.
- [ ] Test keyboard-only navigation and at least VoiceOver or NVDA manually.

### 2.10 Production-mode smoke test

Use isolated ports so development processes are not disrupted. Ensure a 32+ character production JWT secret is present because API environment validation requires it.

```bash
corepack pnpm build
```

Start the built API and web in separate terminals using deliberate production environment values. The following local smoke-test values avoid the development ports; replace the example JWT value with any temporary value of at least 32 characters:

```bash
NODE_ENV=production \
PORT=4100 \
WEB_ORIGIN=http://localhost:3100 \
API_ORIGIN=http://localhost:4100 \
JWT_ACCESS_PRIVATE_KEY_OR_SECRET='local-production-smoke-secret-32chars' \
corepack pnpm --filter @movie-platform/api start:prod
```

```bash
NODE_ENV=production \
PORT=3100 \
API_ORIGIN=http://localhost:4100 \
corepack pnpm --filter @movie-platform/web start
```

Then verify:

- `/`, `/movies`, `/tv`, `/search`, `/credits`, and a valid detail page return 200.
- `/api/catalog/stats` and public catalog routes return 200.
- `/dev/sync` and `/api/sync/status` return 404.
- Header/footer HTML contains no sync-status links.
- TMDb/database/JWT secrets do not appear in HTML, JavaScript, logs, or error responses.
- CORS allows only the configured production web origin.

### 2.11 Edge-case matrix

| Scenario                                | Expected outcome                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Empty catalog                           | Stats return zeros/null dates; list returns empty `data`, total 0, and `totalPages: 1`; UI renders empty state |
| Missing poster/backdrop                 | Placeholder/no backdrop; page remains usable                                                                   |
| Missing overview                        | Warning in ingestion and UI fallback text                                                                      |
| No votes                                | No rating row; list/detail show rating fallback                                                                |
| Adult title                             | Imported and displayed with adult badge under current approved policy                                          |
| Invalid calendar date                   | Persisted date becomes null rather than an invalid date                                                        |
| Duplicate scalar query                  | HTTP 400                                                                                                       |
| Unknown query key                       | Currently ignored; documented hardening gap                                                                    |
| Out-of-range nonempty page              | Web redirects to final valid page                                                                              |
| High page on empty result               | API returns empty page metadata; web currently leaves requested page unchanged                                 |
| Detail with many releases/offers        | Payload capped at 30/36 with full count fields and UI note                                                     |
| Provider offer disappears               | Existing active offer is expired on next refresh                                                               |
| Provider offer returns                  | Matching offer is reactivated/upserted                                                                         |
| Stale season/release/country relation   | Currently retained; reconciliation policy is pending                                                           |
| Same successful idempotency key         | Replayed without provider refetch                                                                              |
| Same failed/dead-letter key             | Atomically reclaimed for retry                                                                                 |
| Same key with different requested title | Existing job is replayed; caller must prevent key/input mismatch                                               |
| TMDb 429/5xx/network error              | Bounded retry, then sanitized failure                                                                          |
| API unavailable to web                  | 10-second maximum attempt then global error UI                                                                 |
| PostgreSQL unavailable                  | Readiness/catalog fail; liveness remains process-only                                                          |
| Production sync route                   | 404 by design                                                                                                  |

### 2.12 Troubleshooting

| Symptom                               | Likely cause                                     | Action                                                                        |
| ------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| Docker daemon unavailable             | Docker Desktop/Engine stopped                    | Start Docker, then rerun `docker compose ps`                                  |
| PostgreSQL connection refused         | Container unhealthy, wrong URL, or port conflict | Check Compose health, port 5432, and `DATABASE_URL`                           |
| Migration targets wrong database      | Custom URL was not exported for `db:migrate`     | Prefix migration command with the intended `DATABASE_URL`                     |
| Web API 404 or doubled `/api`         | Base URL contract is wrong                       | Use `API_ORIGIN=http://localhost:4000`; a full public base must end in `/api` |
| Web API timeout                       | API stopped/wrong host/port                      | Check `/api/health/ready` and the web process environment                     |
| Browser CORS rejection                | `WEB_ORIGIN` differs from browser origin         | Set the exact scheme/host/port and restart API                                |
| TMDb 401/403                          | Missing, invalid, or expired credential          | Replace ignored `.env` credential; never print/commit it                      |
| TMDb 429/5xx                          | Provider throttling/outage                       | Let bounded retries finish, then wait before intentional retry                |
| Worker `continuous` appears idle      | Queue/scheduler not implemented                  | Expected; use sample or one-shot mode                                         |
| Same-day sample does not refresh      | Daily idempotency key replays success            | Use a deliberate one-shot key or wait for a later UTC date                    |
| Provider link absent on existing rows | Sample predates destination persistence          | Run an intentional refresh after accepting DB mutation                        |
| Existing release says `FESTIVAL`      | Row predates corrected type-1 mapping            | Refresh affected title; new mapping stores `OTHER`                            |
| Detail shows only 30/36 rows          | Deliberate response bound                        | Check `releaseCount`/`offerCount`; dedicated pagination is future work        |
| `/dev/sync` is 404                    | Production mode                                  | Expected behavior                                                             |
| Rate-limit test affects later calls   | Window was intentionally exhausted               | Wait at least 60 seconds                                                      |
| Font download/build network error     | Next font/build requires network/cache           | Retry with network access or use already cached dependencies                  |

### 2.13 Master verification checklist

#### Setup and infrastructure

- [ ] Correct Node and pnpm versions are active.
- [ ] Frozen install succeeds.
- [ ] `.env` is ignored and contains one valid TMDb credential.
- [ ] PostgreSQL, Redis, and Mailpit are healthy.
- [ ] Migrations and idempotent seed complete.

#### Automated quality

- [ ] Format check passes.
- [ ] Type checking passes.
- [ ] Lint passes.
- [ ] API and worker unit tests pass.
- [ ] API E2E passes.
- [ ] All workspaces build.
- [ ] Production dependency audit is clean or reviewed.
- [ ] `git diff --check` reports no whitespace errors.

#### Data and integration

- [ ] Credential-only TMDb check passes.
- [ ] Controlled sample/one-shot works on the intended database.
- [ ] Idempotent replay creates no duplicates.
- [ ] Database constraints/integrity queries return expected results.
- [ ] Fresh isolated database migrates and seeds successfully.
- [ ] Temporary database cleanup targets only the disposable database.

#### API

- [ ] Identity, liveness, readiness, stats, list, detail, and development sync endpoints behave as documented.
- [ ] Pagination, every filter, every sort, and both directions are verified.
- [ ] Nulls-last and stable ordering are verified.
- [ ] Cache and rate-limit headers are verified.
- [ ] 400, 404, 429, provider failure, and database failure behavior is verified.
- [ ] Public projections contain no workflow/secrets.

#### Frontend

- [ ] Every implemented route is tested.
- [ ] Filters and pagination preserve URL state.
- [ ] Loading, empty, error/retry, and not-found states work.
- [ ] Detail limits/count notes and external links behave correctly.
- [ ] Development-only UI is absent in production.
- [ ] Responsive, keyboard, reduced-motion, and screen-reader checks pass.
- [ ] Chrome, Safari, and Firefox checks pass.

## 3. Anything Needed From the Project Owner

### Required for local testing now

Nothing further is currently required. Docker is available, the preserved local database is healthy, and a valid ignored TMDb credential has already been verified. Default ports can be used unless another local process claims them.

### Historical synchronization decisions now resolved

The project owner approved the 1990-forward movie/TV scope, date eligibility, pending treatment for unknown dates, automatic publication, unrestricted adult inclusion, unbounded future-title discovery, 120-day superseded-payload retention, local 1,000-title canary, recurring schedule, and phased verification gates on 2026-10-11.

No additional credential or service is required to begin Phase 1 locally. Before implementation starts, the remaining required input is explicit approval of the formal [`HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md`](./HISTORICAL_SYNC_IMPLEMENTATION_PLAN.md). The plan intentionally requires another approval after the 1,000-title canary before starting the complete backfill.

### Decisions/services still required for later production work

| Topic                  | Decision or input needed                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Release visibility     | Decide whether `release_events.is_published` must gate public detail output before editorial workflows go live     |
| Adult-content controls | Current sync is unrestricted; public launch still needs legal/product, regional, and possible age-gating decisions |
| Auth/admin             | Identity provider or first-party auth decision, RBAC workflow, self-approval policy, and admin scope               |
| Hosting                | Web/API/worker/database/Redis providers, domains, TLS, network topology, scaling, and measured post-canary budget  |
| Secrets                | Production secret manager and rotation procedure                                                                   |
| Email                  | Production email provider, sender domain, DNS verification, and delivery policy                                    |
| Operations             | Backup/restore objectives, monitoring, logging, tracing, alerting, incident ownership, and CI/CD                   |
| Compliance/attribution | Recheck then-current TMDb and JustWatch terms and branding before public launch                                    |

No missing package dependency blocks current local testing after `pnpm install --frozen-lockfile`. Redis and Mailpit are intentionally unused foundations, not missing integrations.

## 4. Authoritative External References

- [TMDb API documentation](https://developer.themoviedb.org/docs/getting-started)
- [TMDb release type and region support](https://developer.themoviedb.org/docs/region-support)
- [TMDb rate-limiting guidance](https://developer.themoviedb.org/docs/rate-limiting)
- [TMDb daily ID exports](https://developer.themoviedb.org/docs/daily-id-exports)
- [TMDb attribution FAQ](https://developer.themoviedb.org/docs/faq)
- [TMDb logos and attribution](https://www.themoviedb.org/about/logos-attribution?language=en-US)
- [TMDb watch-provider endpoint and JustWatch attribution note](https://developer.themoviedb.org/reference/tv-series-watch-providers)
