# Movie Release Platform — Master Implementation Plan

**Decision baseline:** 2026-10-10
**Launch model:** Non-commercial validation release
**Audience:** International from launch
**Current gate:** Documentation revision and TMDb data-quality spike

This file is the executive decision record and delivery map. Detailed requirements live in documents 01–08 and are not repeated here.

## 1. Product outcome

Build a fast, accessible, searchable website that helps people discover when movies and television series premiere theatrically, reach cinemas in a selected country, or first become available for streaming.

The product is metadata-only. It will not host or facilitate unauthorized streaming or downloads.

## 2. Accepted decisions

| Area              | Accepted decision                                                                                                                                                                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Revenue           | Launch non-commercial. Any ads, affiliate links, sponsorship, subscription, or other revenue requires a new provider-license review before activation.                                                                                                                                                     |
| Market            | International catalog and browsing from launch. Release facts remain country-specific.                                                                                                                                                                                                                     |
| Anonymous access  | Anyone may browse, search, filter, and view title details.                                                                                                                                                                                                                                                 |
| Accounts          | Login is required only for watchlists, notification preferences, notification inbox, and account settings.                                                                                                                                                                                                 |
| Authentication    | Email/password only for MVP. Use JWT access and rotating refresh tokens in secure HttpOnly cookies. Include verification, forgot/reset password, current-device logout, and all-device logout. No social login.                                                                                            |
| Catalog hierarchy | `MOVIE` and `SERIES` are top-level works. Seasons and episodes are children. `DRAMA` and `MINISERIES` are classifications/series kinds, not peer title types.                                                                                                                                              |
| Release state     | A work is considered released when at least one qualifying release event has occurred: global theatrical premiere, theatrical/cinema release in a country, or first legal streaming availability. The UI must label the event type and country; these dates are never collapsed into one unexplained date. |
| Publication       | Manual content uses `DRAFT -> IN_REVIEW -> PUBLISHED`. The initial super-admin may self-approve, but author/reviewer/publisher data is still recorded.                                                                                                                                                     |
| Providers         | TMDb only for MVP. Other providers are disabled until the gate in `01_API_RESEARCH_AUDIT.md` is satisfied.                                                                                                                                                                                                 |
| Architecture      | TypeScript modular monolith in a pnpm/Turborepo monorepo with separate Next.js web, NestJS API, and NestJS worker runtimes.                                                                                                                                                                                |
| Persistence       | PostgreSQL is canonical. Redis/BullMQ is used for disposable queue execution and cache data, never as the only record of a business event.                                                                                                                                                                 |
| Search            | PostgreSQL indexes and full-text/trigram search for MVP. External search service only after measured need.                                                                                                                                                                                                 |
| Accessibility     | WCAG 2.2 AA is the target for public and admin interfaces.                                                                                                                                                                                                                                                 |
| Operations        | Prefer free tiers for development and early non-commercial validation; free-tier limitations are not accepted as production reliability guarantees.                                                                                                                                                        |

## 3. Explicitly unresolved decisions

These do not block the TMDb feasibility spike, but they block public production launch:

- Adult-content policy and whether excluded records are retained internally.
- Trailer policy, YouTube embedding/link behavior, and attribution.
- Minimum account age and treatment of minors.
- Initial privacy-law jurisdiction and user-data residency requirements.
- Content correction, dispute, takedown, and appeal process.
- Final product name, visual identity, production domain, and support contact.
- Concrete monthly production budget and expected traffic envelope.

Track these as decisions, not implicit implementation assumptions.

## 4. Readiness gates

### Gate A — documentation baseline

- Topic documents contain no material contradictions.
- Provider policies are recorded with commercial use, attribution, caching, deletion, and image rules.
- Content taxonomy and release semantics are approved.
- Initial schema supports provenance, manual overrides, review, outbox processing, and regional release events.

### Gate B — TMDb data-quality spike

Before building the full application, use a development TMDb credential to fetch a small, disposable sample. This is a research exercise, not a production ingestion pipeline.

The spike must answer:

1. Can TMDb return useful current/upcoming movies and series across representative regions?
2. Are Pakistan/Urdu titles and release dates sufficiently complete?
3. Which endpoints are required for theatrical, regional, and streaming events?
4. How often are country, language, poster, status, and date fields absent or contradictory?
5. Can provider IDs and release records be normalized without guessing?
6. What attribution and image behavior is required in the UI?

Suggested representative regions: `PK`, `IN`, `KR`, `JP`, `US`, and `GB`. Suggested sample: at least 30 movies and 30 series per region/date scenario, plus a hand-curated set of known Pakistani titles. Record completeness percentages and specific mismatches. Do not put the API token or raw secret-bearing requests into documentation.

Exit criteria:

- A written data-quality report exists.
- Required endpoints and fields are mapped.
- Missing-data rates and false release matches are understood.
- The team accepts TMDb-only MVP coverage or revises provider/product scope.

**Result (2026-10-10): conditional pass.** TMDb-only is accepted for the MVP with explicit unknown/coverage labels. Regional release evidence is uneven, particularly for Pakistan, so the product must not promise exhaustive local schedules. Evidence and implementation consequences are recorded in `reports/tmdb/README.md`.

### Gate C — setup review

Only after Gate A and the product decisions above are accepted may the existing project structure, package versions, configuration, and implementation be inspected. Reconcile the setup guide with what actually exists; do not rerun scaffolding commands blindly.

### Gate D — implementation

- Schema and migration plan approved.
- Auth topology, origins, cookies, CSRF control, and RBAC approved.
- Tests and acceptance criteria defined.
- Local infrastructure works reproducibly.
- No unresolved critical licensing or security risk affects the feature being built.

### Gate E — public launch

- Content-policy TODOs resolved.
- Provider terms rechecked and attribution visible.
- Admin MFA enabled.
- Backup and restore test passed.
- Monitoring, alerts, runbook, privacy/terms/source/correction pages, and accessibility checks complete.

## 5. Delivery sequence

### Phase 0 — decisions and feasibility

- Complete documentation revision.
- Obtain TMDb development access securely.
- Run the TMDb data-quality spike.
- Confirm that international scope is feasible with clear coverage disclaimers.

### Phase 1 — repository and local foundation

- Review—not recreate—the existing setup.
- Pin runtime and package-manager versions.
- Establish workspace conventions, configuration validation, local PostgreSQL/Redis/email capture, CI, and test harnesses.

### Phase 2 — catalog foundation and minimal admin

- Implement canonical schema and migrations.
- Add TMDb adapter, normalized DTOs, source records, release events, idempotent ingestion, and outbox.
- Add minimal admin title/source/release review and publication workflow.

### Phase 3 — public discovery MVP

- International anonymous browsing with selected-country context.
- Homepage, title detail, search, filters, current releases, and upcoming releases.
- Clear source, region, release-type, freshness, and coverage labels.
- SEO, responsive behavior, empty/loading/error states, and WCAG 2.2 AA acceptance checks.

### Phase 4 — accounts and watchlists

- Email verification, login, JWT refresh rotation, logout, reset, account settings, and watchlists.
- Admin MFA and session management before production.

### Phase 5 — notification MVP

- Start with per-title in-app reminders and release-date changes.
- Add rule-based preferences only after event semantics and matching performance are proven.

### Phase 6 — hardening and launch

- Security testing, load testing, backup/restore, observability, operational runbooks, legal/policy pages, accessibility audit, and provider compliance review.

### Post-MVP

- Seasons/episodes UI and TV schedule enrichment.
- Carefully licensed additional providers.
- Email/push delivery.
- Advanced search, recommendations, user ratings/reviews, mobile clients, and monetization only after separate approvals.

## 6. Success measures

Define numeric targets before launch. Initial engineering defaults are:

- Public cached-page availability target: 99.5% monthly during validation.
- API p95 latency target: under 500 ms for cached/list reads and under 1 second for uncached catalog reads at the agreed test load.
- Zero duplicate notifications for the same occurrence and user.
- No provider outage prevents serving already stored public data.
- RPO: 24 hours during validation.
- RTO: 4 hours during validation.
- Restore test: at least monthly once real user data exists.

These are internal targets, not paid-provider SLAs.

## 7. Document ownership

- Providers and licensing: `01_API_RESEARCH_AUDIT.md`
- Architecture and stack: `02_ARCHITECTURE_AND_TECH_STACK.md`
- Product behavior and roadmap: `03_PRODUCT_SCOPE_AND_ROADMAP.md`
- Schema and data rules: `04_DATABASE_AND_DATA_MODEL.md`
- Authentication, security, RBAC, publication: `05_AUTH_SECURITY_ADMIN.md`
- Setup/version procedure: `06_PROJECT_SETUP_COMMANDS.md`
- Environments, deployment, SLOs, backup, incident response: `07_ENV_AND_OPERATIONS_CHECKLIST.md`
- Executable sequence: `08_BOOTSTRAP_TODO.md`

## 8. Current readiness

- Documentation revision: in progress.
- TMDb feasibility spike: pending credentials and explicit execution approval.
- Existing setup review: not yet performed.
- Feature implementation: not yet authorized.
- Production launch: blocked by policy, security, operations, and compliance gates.
