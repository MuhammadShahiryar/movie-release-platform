# Bootstrap and Delivery Checklist

This checklist turns the planning documents into explicit readiness gates. Items are ordered by dependency rather than by an artificial day-by-day schedule. Do not begin full feature implementation until Gate A is complete.

## Gate A — Decisions and evidence

- [x] Confirm non-commercial launch intent.
- [x] Confirm international product scope from launch.
- [x] Confirm release inclusion uses OR logic across three separately labelled event types: theatrical premiere, theatrical/cinema release, and first streaming availability.
- [x] Confirm anonymous browsing; require accounts only for watchlists and notifications.
- [x] Confirm email/password authentication with JWT-backed sessions; no social login for MVP.
- [x] Confirm `draft -> review -> published` workflow, with superadmins allowed to self-approve.
- [x] Select TMDb as the only enabled MVP metadata provider.
- [x] Complete and record the TMDb international data-quality spike defined in `01_API_RESEARCH_AUDIT.md`; see `reports/tmdb/README.md`.
- [x] Use `PK`, `IN`, `KR`, `JP`, `US`, and `GB` as the initial validation cohort while allowing other territories on a clearly labelled best-effort basis.

**Gate A exit:** the data-quality spike meets its acceptance thresholds, required source fields/endpoints are mapped, and the initial country set is named. Deferred policy and branding decisions remain production-launch blockers, not spike or foundation-work blockers.

## Gate B — Repository and toolchain

- [ ] Record exact patch versions for Node.js, pnpm, Next.js, NestJS, and other direct dependencies in the repository-controlled version files and lockfile.
- [x] Create the workspace structure described in `02_ARCHITECTURE_AND_TECH_STACK.md`.
- [ ] Add root scripts for development, build, lint, type checking, unit tests, integration tests, and end-to-end tests.
- [x] Add shared TypeScript, lint, and formatting configuration.
- [x] Add `.env.example` files containing names and safe examples only.
- [x] Add local PostgreSQL, Redis, and email-capture services.
- [ ] Add CI checks for install reproducibility, linting, type checking, tests, builds, migration safety, and secret scanning.
- [ ] Document the dependency-update procedure and assigned owner.

**Gate B exit:** a fresh clone can be installed and validated using documented commands without unpinned `latest` dependencies or undocumented local services.

## Gate C — Data foundation and provider integration

- [x] Implement forward-only migrations for accounts, roles, works, seasons, episodes, releases, provenance, source records, ingestion runs, notifications, publication review, and the outbox.
- [x] Add schema constraints and indexes listed in `04_DATABASE_AND_DATA_MODEL.md`.
- [ ] Add migration tests against a clean database and an upgrade fixture.
- [x] Define the provider adapter and canonical DTO contracts.
- [ ] Implement the TMDb adapter with attribution metadata, retry/backoff, request budgeting, and raw-record provenance.
- [ ] Implement idempotent ingestion and reconciliation jobs.
- [ ] Add conflict detection and an admin merge-candidate queue.
- [ ] Verify that provider refreshes cannot overwrite protected editorial fields.
- [ ] Add fixtures covering movies, series, miniseries, dramas, seasons, episodes, and all three qualifying release-event types.

**Gate C exit:** repeat ingestion is idempotent, provenance is queryable, international release facts retain country and event type, and migration rollback/recovery procedures have been rehearsed in a non-production environment.

**Current evidence (2026-10-10):** both forward migrations applied to a clean local PostgreSQL 16 database; deterministic seeds can be rerun safely; and a real TMDb movie was ingested twice under one idempotency key with one job, work, source record, payload snapshot, and outbox event. Discovery scheduling, stale-fact reconciliation, merge detection, and broader fixtures remain open, so Gate C is not yet complete.

## Gate D — Identity, editorial workflow, and public product

- [ ] Implement email/password registration, verification, login, logout, forgot-password, and reset-password flows.
- [ ] Implement short-lived access tokens and rotating refresh tokens in secure cookies.
- [ ] Add CSRF, CORS, rate-limit, password-hashing, session-revocation, and audit-log protections.
- [ ] Seed RBAC roles and enforce permissions server-side.
- [ ] Require MFA for privileged admin roles before production access.
- [ ] Implement the `draft -> review -> published` workflow and superadmin self-approval audit path.
- [ ] Implement anonymous browse, search, filter, title detail, country-aware release facts, and source-labelled ratings.
- [ ] Implement authenticated watchlists and notifications.
- [ ] Implement admin dashboards for ingestion health, conflicts, publication review, and audit history.
- [ ] Add canonical URLs, metadata, structured data, sitemap behavior, and robots rules.
- [ ] Complete keyboard, focus, label, contrast, reduced-motion, and screen-reader checks against WCAG 2.2 AA.

**Gate D exit:** all primary user and admin journeys pass automated tests and a manual accessibility/security review in staging.

## Gate E — Production readiness

- [ ] Revalidate all current free-tier limits and terms for Vercel, Render, Neon, Upstash, email delivery, and monitoring before account creation.
- [ ] Decide initial traffic and monthly infrastructure budget assumptions.
- [ ] Decide launch domain, product name, and support contact before production email/DNS configuration.
- [ ] Confirm the chosen topology can run persistent web and worker processes without unacceptable sleeping, expiry, or SMTP constraints.
- [ ] Configure separate production credentials, least-privilege access, secret rotation, and environment protection.
- [ ] Configure monitoring, structured logs, tracing, error reporting, uptime checks, and alert routing.
- [ ] Configure PostgreSQL backups and complete a restore drill proving the initial RPO of 24 hours and RTO of 4 hours.
- [ ] Test provider outage, queue backlog, cache outage, email failure, rollback, and credential-compromise runbooks.
- [ ] Measure launch SLOs and alert thresholds using staging traffic tests.
- [ ] Complete privacy, terms, attribution, provider-policy, and content-policy review.
- [ ] Resolve the policy backlog for adult content, trailer embeds, age ratings, jurisdiction-specific notices, correction requests, and takedowns.
- [ ] Verify that no secrets, personal data, or provider-restricted payloads appear in logs or public responses.
- [ ] Create a named rollback owner and launch-day incident channel.

**Gate E exit:** launch sign-off is recorded with evidence links, named owners, rollback criteria, and no unresolved severity-one or severity-two findings.

## Post-launch checkpoints

- [ ] Review ingestion accuracy and correction volume after the first week.
- [ ] Review costs, quotas, cache hit rate, job lag, and notification delivery after the first month.
- [ ] Reassess whether a second metadata provider is justified by measured coverage gaps.
- [ ] Review RPO/RTO and SLO targets after real traffic is available.
- [ ] Prioritize deferred moderation, jurisdiction, age-rating, and mobile-app work from observed needs rather than assumptions.
