# 02 — Architecture and Technology Stack

**Architecture:** Modular monolith
**Runtime shape:** Web + API + worker
**Canonical store:** PostgreSQL

This document is authoritative for technical architecture. Exact installed versions must be reconciled during the separately authorized setup review.

## 1. Architecture decision

Use one codebase with clear module boundaries and three deployable runtimes:

```text
apps/web      Next.js public site and admin UI
apps/api      NestJS public/admin HTTP API
apps/worker   NestJS scheduled and queued jobs

packages/db       Drizzle schema, migrations, database client
packages/shared   provider-neutral contracts, enums, utilities
packages/config   runtime-specific environment validation
```

This is not microservices. The API and worker share modules and one PostgreSQL database. Separate them operationally so provider sync and notification jobs cannot exhaust HTTP capacity.

## 2. Why this is appropriate

- One developer/small-team delivery remains practical.
- PostgreSQL transactions preserve catalog, publication, auth, and outbox consistency.
- Provider adapters isolate unstable external contracts.
- Worker load can scale independently without distributed-service ownership overhead.
- Future extraction remains possible when an observed scaling or team boundary exists.

Do not split into microservices based on hypothetical scale.

## 3. Technology baseline

| Layer            | Decision                                                        | Notes                                                                                                          |
| ---------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Runtime          | Node.js 24 LTS                                                  | Pin an exact supported 24.x patch in version files and CI. Do not use Node 20; it is EOL.                      |
| Package manager  | pnpm 12                                                         | Pin exact version using the root `packageManager` field/Corepack policy.                                       |
| Monorepo         | Turborepo                                                       | Useful for task graph and caching; not a runtime dependency.                                                   |
| Web              | Next.js 16 + TypeScript                                         | App Router, server rendering, metadata, and responsive public pages. Pin compatible React/TypeScript versions. |
| API/worker       | NestJS 12 + TypeScript                                          | Structured modules, DI, guards, jobs, and operational separation. Prefer ESM-compatible configuration.         |
| Database         | PostgreSQL 16 initially                                         | Supported through November 2028; reassess before that date.                                                    |
| ORM/migrations   | Drizzle ORM/Kit                                                 | SQL-first, version-pinned, migrations reviewed into source control.                                            |
| Queue            | BullMQ                                                          | Redis-backed execution; durable intent remains in PostgreSQL outbox.                                           |
| Redis            | Redis-compatible service                                        | Queue, rate-control, and later measured caching. Never canonical storage.                                      |
| Validation       | One Standard Schema-compatible runtime validator, initially Zod | Avoid maintaining both decorator validation and Zod for the same contract unless a module requires it.         |
| Logging          | Pino structured logs                                            | Redaction and request/job correlation required.                                                                |
| Error monitoring | Sentry free tier initially                                      | Revalidate limits/privacy before production.                                                                   |
| Search           | PostgreSQL FTS + `pg_trgm`                                      | External search only after relevance/latency measurements justify it.                                          |

Version targets are planning baselines, not authorization to alter the existing setup. Compatibility must be verified during setup review before upgrades.

## 4. Request and data flow

```text
Browser
  -> Next.js web
  -> NestJS API
  -> PostgreSQL

Scheduler/admin sync request
  -> PostgreSQL ingestion job + outbox event
  -> dispatcher
  -> BullMQ/Redis
  -> worker
  -> TMDb adapter
  -> normalized transaction in PostgreSQL
  -> publication/notification outbox events
```

Public page requests never call TMDb. Provider failure must not break already ingested pages.

## 5. Module boundaries

### API/domain modules

- `auth`
- `users`
- `sessions`
- `admin`
- `catalog`
- `releases`
- `taxonomy`
- `search`
- `watchlists`
- `notifications`
- `ingestion`
- `providers`
- `publication`
- `audit`
- `health`

### Worker responsibilities

- provider candidate discovery;
- title/detail/release synchronization;
- outbox dispatch;
- notification occurrence matching;
- retention cleanup;
- repair/reconciliation scans;
- scheduled health checks.

Do not create a class or pattern solely to mirror every table. Use repositories/query objects where they enforce a domain boundary, encapsulate complex SQL, or enable a transaction—not as mandatory ceremony.

## 6. Provider adapter contract

TMDb-specific shapes must stop at the provider boundary. A provider adapter returns normalized candidates containing:

- source identity and media kind;
- localized and original names;
- countries/languages;
- production status;
- release-event candidates with country, type, date, and precision;
- source rating/popularity values explicitly labeled;
- media paths and their source;
- raw payload hash and fetch timestamp;
- warnings for missing or contradictory fields.

Adapters do not publish directly and do not guess merges.

## 7. Ingestion reliability

### Idempotency

- Provider identities have database uniqueness constraints.
- Every job has a deterministic idempotency key.
- Release events have a source occurrence key.
- Writes use transactions and conflict-aware upserts.
- Retried jobs produce the same canonical outcome.

### Transactional outbox

When a transaction changes a work or release event, it also writes an `outbox_events` record. A dispatcher publishes that event to BullMQ. Processing marks the outbox event delivered; retries are safe.

Redis loss may require redispatch but must not lose the database event.

### Provider failures

- Explicit connection/read timeout.
- Bounded exponential backoff with jitter.
- `Retry-After` support.
- Per-provider concurrency and circuit breaker.
- Dead-letter state after bounded attempts.
- Admin-visible failure details without secrets.
- Repair job for missed TMDb change windows.

## 8. Caching

Start with the smallest coherent cache strategy:

- PostgreSQL is the source of truth.
- Next.js may cache public rendered/fetch results with tagged invalidation after publication.
- Redis is initially for BullMQ and rate control, not general result caching.
- Add Redis response caching only after profiling identifies a repeated expensive query.
- Cache keys include country, locale, filter set, sort, page/cursor, and publication version.
- A publication/release update emits invalidation events.

Avoid two independent caches with unrelated TTL-only invalidation.

## 9. Web/API topology and cookies

### Local development

- Web: `http://localhost:3000`
- API: `http://localhost:4000`
- Explicit local CORS allowlist containing only the web origin.
- Development cookie settings differ from production only where HTTPS requires it.

### Preview/production

- Web deploys to Vercel initially.
- API uses a conventional Node web service; Render free may be used for previews but sleeps after inactivity and is not a production reliability guarantee.
- Background workers are local during development. A continuously running hosted worker may require a paid service; do not disguise a worker as a free web server. A scheduled one-shot job is acceptable for early validation if it preserves the same idempotent job contract.
- Final custom domains should use same-site subdomains where possible, such as `www.example.com` and `api.example.com`.
- Use host-only secure cookies; do not set a broad parent-domain cookie unless a documented need exists.
- Credentialed CORS uses an exact origin allowlist; never `*`.

## 10. Deployment direction

Cost-first early validation candidate:

| Component        | Initial candidate                                 | Constraint                                                                                                                                 |
| ---------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Web              | Vercel Hobby                                      | Non-commercial/personal only; usage limits can pause service.                                                                              |
| API preview      | Render free web service                           | Sleeps after 15 minutes and can take about a minute to wake; not production-grade.                                                         |
| PostgreSQL       | Neon free tier or another managed free PostgreSQL | Verify current storage, compute, backup, and retention limits before account creation.                                                     |
| Redis            | Upstash free                                      | Current free limits include 256 MB and 500k commands/month; no production SLA. Confirm BullMQ connection/command compatibility in a spike. |
| Email            | Resend free tier                                  | Transactional verification/reset only; verify domain and current limits before deployment.                                                 |
| Error monitoring | Sentry free                                       | Apply PII scrubbing and retention review.                                                                                                  |
| Uptime           | A free external monitor                           | Must monitor web and API health separately.                                                                                                |

Provider pricing and limits are volatile. `07_ENV_AND_OPERATIONS_CHECKLIST.md` owns the approval gate; no account is created automatically.

## 11. Search and filtering

MVP query behavior:

- PostgreSQL normalized equality/range filters.
- `pg_trgm` for tolerant title/alternate-title matching.
- FTS for title, original title, and overview where useful.
- Stable cursor pagination for changing release feeds; offset pagination is acceptable only for small admin lists.
- Deterministic secondary sorting by internal ID.
- Search index contains only published, non-deleted records allowed by content policy.

Move to Meilisearch/Typesense only when measured relevance, typo tolerance, or facet latency cannot meet acceptance targets.

## 12. SEO and accessibility architecture

- Server-rendered indexable public pages.
- Canonical URLs and redirect history for changed slugs.
- XML sitemaps partitioned when necessary.
- `robots.txt`, Open Graph, and appropriate schema.org structured data.
- Country/locale variants do not create uncontrolled duplicate pages.
- Keyboard operation, visible focus, semantic landmarks/headings, skip links, accessible names, contrast, reduced motion, zoom/reflow, alt text, and error association target WCAG 2.2 AA.
- Admin UI follows the same accessibility baseline.

## 13. Testing architecture

| Layer                | Required coverage                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------- |
| Unit                 | release-state derivation, matching, permissions, token-family behavior, transformations. |
| Database integration | constraints, transactions, migrations, outbox, overrides, publication, dedupe.           |
| Provider contract    | recorded/sanitized fixtures and schema-drift/error cases; no real secrets.               |
| Worker integration   | retry, idempotency, dead letter, redispatch, concurrency.                                |
| API integration      | validation, auth, authorization, pagination, conditional errors.                         |
| End-to-end           | anonymous discovery, auth/reset, watchlist, admin review/publish, notifications.         |
| Accessibility        | automated checks plus keyboard/screen-reader-oriented manual scenarios.                  |
| Performance          | representative catalog/filter data and agreed concurrent load.                           |
| Security             | dependency audit, secret scan, auth/CSRF/CORS tests, permission matrix, abuse cases.     |

CI must run deterministic lint, typecheck, unit/integration tests as appropriate, migration validation, and build. Full external-provider calls are not CI dependencies.

## 14. Architecture decision triggers

Revisit this architecture only with evidence such as:

- sustained worker load harms API latency despite process separation;
- PostgreSQL search misses documented relevance/latency targets;
- team ownership needs independent deployments;
- queue volume exceeds the selected Redis/service limits;
- mobile/public API requirements justify a different identity/token architecture;
- international traffic or data residency requires multiple regions.
