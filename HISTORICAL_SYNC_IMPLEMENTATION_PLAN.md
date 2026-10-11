# Historical TMDb Synchronization — Formal Implementation Plan

Plan status: **Approved scope; awaiting explicit implementation approval**

Decision date: **2026-10-11 (Asia/Karachi)**
Implementation status: **Not started**

This document defines the implementation plan for moving Reel Atlas from manual/controlled TMDb ingestion to a durable, resumable catalog synchronization system covering eligible movies and television series from 1990 onward, currently known future titles, and continuing updates.

Nothing in this document means that the backfill, queues, or schedules are already running. The existing system still supports only targeted one-shot ingestion and the controlled sample importer. Implementation begins only after the project owner reviews this plan and gives explicit approval.

## 1. Approved decisions

| Decision              | Approved behavior                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog scope         | Import all eligible movies and television series from `1990-01-01` onward using currently supported metadata                                  |
| Date rule             | Movies qualify by primary/first-known release date; series qualify by first-air date                                                          |
| Unknown dates         | Keep the provider ID pending and retry later; do not publish or permanently discard it                                                        |
| Publishing            | Automatically publish successfully mapped eligible titles, including adult titles; missing optional artwork/overview is allowed with warnings |
| Adult content         | No discovery, storage, or display restriction in this phase                                                                                   |
| Future titles         | Import every currently discoverable future-dated title and continuously discover newly announced future titles without a fixed product cutoff |
| Raw payload retention | Retain the newest raw payload indefinitely; delete superseded payload versions after 120 days                                                 |
| Initial environment   | Build and test locally; run a 1,000-title canary locally before any full historical backfill                                                  |
| Ongoing schedule      | Hourly change synchronization, daily inventory/future reconciliation, weekly slower refresh, and five-minute recovery checks                  |
| Delivery method       | Implement phase by phase with a verification gate after foundation, canary, backfill, and scheduling                                          |

## 2. Scope now versus later

### 2.1 Included in this implementation

- Movie and television-series inventory from TMDb.
- Date eligibility from `1990-01-01` onward.
- Currently known future-dated titles and daily discovery of future additions.
- Normal and adult TMDb inventories.
- Current canonical metadata: titles, overview, language, origins, dates, artwork, adult flag, production status, runtime, popularity, genres, series kind, and season summaries.
- Current source metadata: TMDb identity/URL, raw payload, payload hash, field provenance, and rating observations.
- Movie regional release events.
- Regional watch-provider availability.
- Redis/BullMQ queues, schedulers, concurrency control, retries, and dead-letter handling.
- PostgreSQL synchronization runs, partitions, inventory, checkpoints, leases, heartbeats, counters, and failure summaries.
- Start, pause, resume, cancel, recover, and inspect operations for local development.
- Canary and full-backfill progress visibility in the development sync dashboard.
- Automated retention of superseded raw payloads after 120 days.
- Unit, database integration, queue integration, interruption/recovery, API, and UI tests appropriate to this phase.

### 2.2 Explicitly deferred to later phases

- Individual episode-detail ingestion. Season summaries remain included.
- People, cast, crew, character, and credit graphs.
- Videos, trailers, keywords, collections, networks, and production-company catalogs beyond fields already preserved in raw payloads.
- Additional artwork galleries beyond current poster/backdrop/provider-logo use.
- Authentication and production admin/RBAC controls.
- Watchlists, notifications, and outbox delivery consumers.
- Additional metadata providers beyond TMDb.
- Production hosting, autoscaling, shared operational dashboards, backups, alerting, and CI/CD.
- Public-launch adult age-gating, moderation, and jurisdiction-specific policy controls.

Deferred items must remain visible in the central implementation guide and must not be described as completed by this synchronization project.

## 3. Success criteria

The synchronization project is complete only when all of these are true:

1. An operator can create a backfill for movies and series from `1990-01-01` through the present and currently known future inventory.
2. The backfill can pause, resume, survive process/Redis restarts, and continue without duplicating canonical records.
3. PostgreSQL permanently records run scope, checkpoints, progress, failures, and final outcome.
4. Redis can be cleared and active work can be safely reconstructed from PostgreSQL.
5. Eligible records are published according to the approved rule; pre-1990 and unknown-date records are not incorrectly published.
6. An interrupted or stale partition is automatically recovered through lease expiry and heartbeat reconciliation.
7. A 1,000-title mixed canary completes and produces an accepted storage/throughput/error report.
8. The complete backfill is not started until the canary report receives a separate explicit approval.
9. Hourly, daily, weekly, and recovery schedules operate idempotently and do not overlap unsafely.
10. New/changed/future TMDb titles become visible without manually running the sample command.
11. Superseded payloads older than 120 days are purged while the latest snapshot for every source record is retained.
12. Tests and documentation accurately distinguish completed behavior, partial coverage, and provider limitations.

## 4. Architecture

```mermaid
flowchart LR
    Scheduler[BullMQ Job Schedulers]
    Control[Sync coordinator]
    Export[TMDb daily ID exports]
    Discover[TMDb discovery/change lists]
    Inventory[(Provider inventory<br/>PostgreSQL)]
    Runs[(Runs, partitions,<br/>checkpoints, leases)]
    Redis[(Redis / BullMQ)]
    Detail[Detail workers]
    Ingestion[Existing TMDb<br/>ingestion service]
    Catalog[(Canonical catalog<br/>PostgreSQL)]
    API[Catalog/status API]
    Web[Reel Atlas UI]

    Scheduler --> Control
    Control --> Export
    Control --> Discover
    Export --> Inventory
    Discover --> Inventory
    Control --> Runs
    Runs --> Redis
    Inventory --> Redis
    Redis --> Detail
    Detail --> Ingestion
    Ingestion --> Catalog
    Detail --> Runs
    Catalog --> API
    Runs --> API
    API --> Web
```

### 4.1 Ownership rules

- PostgreSQL is authoritative for business data and synchronization progress.
- Redis is disposable execution state and may never be the only record of pending work.
- The web app never calls TMDb.
- The public API remains read-only for catalog operations.
- The worker owns provider calls, queues, schedules, and provider-driven writes.
- The existing `TmdbIngestionService` remains the canonical title persistence boundary.
- Scheduler jobs create/reconcile work; they do not directly write canonical title fields.

## 5. Proposed durable data model

Exact names may be refined during implementation, but the following responsibilities are required.

### 5.1 `provider_inventory_items`

A lightweight row for every observed TMDb movie/TV ID, including IDs not yet eligible for publication.

Required data:

- Provider, media kind, and external ID with a unique constraint.
- Adult/export source marker and latest observed popularity when supplied.
- First and last export/discovery observation timestamps.
- Last successful detail fetch and next refresh time.
- Eligibility: `UNKNOWN`, `ELIGIBLE`, `INELIGIBLE_PRE_1990`, `PENDING_DATE`, or `REMOVED`.
- Observed qualifying date when known.
- Link to the canonical/source record when imported.
- Last failure class and retry-after time.

This table prevents unknown-date IDs from being lost and supports deletion/reappearance reconciliation.

### 5.2 `sync_runs`

One durable record per backfill, canary, hourly changes pass, daily inventory pass, future-discovery pass, refresh pass, recovery pass, or retention pass.

Required data:

- Run type, provider, media scope, date scope, and configuration snapshot.
- Status: pending, running, pausing, paused, succeeded, partially succeeded, failed, cancelled.
- Requested/started/heartbeat/finished timestamps.
- Requested-by/source metadata.
- Discovered, queued, processed, eligible, ineligible, created, updated, replayed, warning, failed, and dead-letter counters.
- Pause/cancel flags and terminal error summary.

### 5.3 `sync_partitions`

Resumable work units owned by a sync run.

Required data:

- Run ID and media kind.
- Partition strategy: date window, export batch, change page, inventory batch, or maintenance batch.
- Date range, page/cursor, or ID boundary.
- Status and attempt count.
- Lease owner, lease expiry, heartbeat, and next-attempt time.
- Partition counters and bounded error sample.
- Parent/split relationship for adaptive date-window subdivision.

### 5.4 `sync_checkpoints`

Named durable cursors for ongoing schedules.

Examples:

- Last successful movie change-list timestamp/page.
- Last successful TV change-list timestamp/page.
- Last reconciled movie/TV/adult export date and checksum.
- Last completed future-discovery window.
- Last successful recovery and retention run.

Checkpoint advancement occurs only after the corresponding work is durably represented in PostgreSQL.

### 5.5 Existing table changes

- Associate `ingestion_jobs` with optional sync run and partition IDs.
- Add indexes for run/status/lease and inventory eligibility/refresh scans.
- Preserve the existing unique ingestion idempotency key.
- Continue using `source_records`, `source_payloads`, `field_provenance`, `source_ratings`, and `outbox_events` rather than duplicating their roles.
- Use `source_payloads.retention_until` for superseded versions.

### 5.6 Raw payload retention behavior

When a changed payload is inserted:

1. The new payload becomes the latest snapshot and has no retention deadline.
2. Previous snapshots for that source receive `retention_until = superseded_at + 120 days` if they do not already have an earlier valid deadline.
3. A scheduled retention job selects only superseded, expired snapshots.
4. The job rechecks that a newer snapshot exists before deletion.
5. Expired payload JSON rows are hard-deleted to reclaim storage; counts and run outcome remain in synchronization/audit records.
6. The newest payload for each source record is never removed by this retention job.

## 6. Queue design

| Queue               | Responsibility                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| `tmdb-sync-control` | Create/resume/pause/cancel runs, construct partitions, finalize counters                          |
| `tmdb-inventory`    | Download/stream normal and adult ID exports and reconcile inventory                               |
| `tmdb-discovery`    | Process date windows, future windows, and TMDb change-list pages                                  |
| `tmdb-detail`       | Fetch, classify, and ingest one movie/series ID per job                                           |
| `tmdb-maintenance`  | Recover stale leases, retry eligible dead letters, reconcile counters, and purge expired payloads |

Queue job IDs will be deterministic and safe for BullMQ. Queue identity and PostgreSQL idempotency are separate protections. A queue duplicate must not create a database duplicate even after completed BullMQ jobs are eventually removed.

### 6.1 Default queue controls

- Start detail concurrency at 4.
- Permit configuration only within a reviewed safe range.
- Use bounded attempts with exponential backoff and jitter.
- Honor numeric and HTTP-date `Retry-After` responses.
- Apply shared backpressure when TMDb returns HTTP 429.
- Pause provider work on authentication failures rather than repeatedly consuming retries.
- Retain a bounded number of successful/failed queue jobs for diagnosis while PostgreSQL retains durable summaries.
- Use graceful worker shutdown so active leases and checkpoints remain recoverable.

## 7. Eligibility and publication flow

```mermaid
flowchart TD
    ID[Observed TMDb ID] --> Fetch[Fetch detail]
    Fetch --> Valid{Valid ID and title?}
    Valid -- No --> Failed[Retry or dead letter]
    Valid -- Yes --> Date{Qualifying date known?}
    Date -- No --> Pending[Inventory: PENDING_DATE<br/>not published]
    Date -- Before 1990 --> Old[Inventory: INELIGIBLE_PRE_1990<br/>not published]
    Date -- 1990 or later --> Eligible[Inventory: ELIGIBLE]
    Eligible --> Ingest[Existing transactional ingestion]
    Ingest --> Publish[Published catalog work]
```

Rules:

- Movie qualifying date: primary/first-known release date.
- TV qualifying date: first-air date.
- Boundary is inclusive: `1990-01-01` qualifies.
- Future dates qualify.
- Adult status does not disqualify a title.
- Missing poster or overview creates warnings, not rejection.
- Unknown-date IDs remain in inventory and receive future rechecks.
- A pre-1990 title is not imported merely because it later receives a regional re-release; changing this rule requires a new approved scope decision.

The current ingestion service auto-publishes every successfully mapped title, so the eligibility gate must execute before canonical persistence during queued synchronization.

## 8. Historical inventory and backfill strategy

### 8.1 Inventory sources

Use a hybrid approach:

1. Stream normal and adult TMDb movie/TV daily ID export files into `provider_inventory_items` without loading an entire file into memory.
2. Use adaptive date-window discovery to prioritize all titles dated from 1990 onward and currently known future titles.
3. Queue detail fetches for discovered eligible candidates.
4. Run a lower-priority classification sweep over still-unknown exported IDs to catch records omitted or ambiguously dated by discovery.
5. Use subsequent exports to identify new, removed, and reappearing IDs.

Daily exports are an inventory, not a complete metadata source. Complete detail retrieval remains necessary before eligibility and canonical persistence can be finalized.

### 8.2 Backfill order

The recommended order maximizes useful catalog coverage early:

1. Currently discoverable future titles.
2. Current calendar year.
3. Previous years in reverse chronological order.
4. Continue to and include 1990.
5. Low-priority classification sweep for inventory IDs still marked unknown.

Movies and TV use independent partitions so one media type cannot block the other.

### 8.3 Adaptive partitions

- Start with month-sized date windows.
- If a result set approaches TMDb's discover page limit, split the window into smaller windows.
- Continue splitting to a day where necessary.
- Persist every split before enqueueing it.
- Never mark a parent complete until all child partitions reach terminal states.
- Use stable ordering/page checkpoints only within one provider request snapshot; database idempotency protects replay when provider ordering changes.

### 8.4 Future coverage without a fixed product cutoff

- Run current/future discovery daily.
- Extend future date partitions dynamically as far as TMDb currently returns dated results.
- Fetch every newly observed export ID regardless of whether it was found in the previous future window, then classify its date.
- Keep far-future and unknown-date IDs in inventory for re-evaluation.
- Do not claim that TMDb itself contains every future production; coverage means all records currently exposed by the approved provider mechanisms.

## 9. Automatic schedule

All durable scheduler timestamps and checkpoints use UTC. The UI may display Asia/Karachi local time.

| Schedule                    | UTC                 | Asia/Karachi        | Job                                                                                           |
| --------------------------- | ------------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| Recovery                    | Every 5 minutes     | Every 5 minutes     | Reclaim expired leases, reconcile stale runs, and restore missing Redis jobs from PostgreSQL  |
| Change synchronization      | Hourly at minute 10 | Hourly at minute 10 | Retrieve changed movie/TV IDs since the durable checkpoint with a safety overlap              |
| Daily export reconciliation | 08:15 daily         | 13:15 daily         | Process normal/adult movie and TV ID exports after TMDb's expected publication time           |
| Future/near-term discovery  | 09:00 daily         | 14:00 daily         | Discover newly announced future and changed near-term titles                                  |
| Volatile refresh            | 10:00 daily         | 15:00 daily         | Refresh imminent/recent releases, availability, ratings, and popularity according to priority |
| Slow refresh                | Sunday 02:00        | Sunday 07:00        | Refresh older stable records in bounded batches and retry eligible dead letters               |
| Payload retention           | Daily 03:30         | Daily 08:30         | Delete verified superseded payloads whose 120-day retention has expired                       |

### 9.1 Change synchronization

- Track movie and TV checkpoints independently.
- Use an overlap window so boundary timing does not lose IDs.
- Deduplicate IDs in inventory and queue jobs deterministically.
- TMDb change APIs support only a limited lookback window; if an outage exceeds it, daily export reconciliation and refresh policies provide recovery rather than advancing a false checkpoint.
- Update the checkpoint only after all discovered IDs are durably recorded.

### 9.2 Refresh tiers

Refresh frequency is data-sensitive:

- Future and near-release titles: daily.
- Recently released/airing titles: daily or weekly based on measured change rate.
- Older completed titles: slow rolling refresh.
- Pending-date and previously failed records: bounded periodic retry.
- Removed IDs: periodic confirmation before canonical unpublication decisions.

The full catalog is never redownloaded hourly.

## 10. Failure and recovery behavior

### 10.1 Process or machine restart

1. Active Redis jobs may stall or disappear.
2. PostgreSQL leases eventually expire.
3. The five-minute recovery job finds nonterminal partitions with stale leases.
4. Missing queue work is recreated using deterministic identity.
5. Existing ingestion/source uniqueness prevents duplicate canonical data.

### 10.2 Redis loss

- Reconstruct nonterminal work from sync runs, partitions, inventory, and ingestion status.
- Never infer completion solely from the absence of a Redis job.
- Do not advance checkpoints during reconstruction.

### 10.3 TMDb responses

| Condition                        | Planned behavior                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| 401/403                          | Pause provider schedules/runs and surface a credential fault; do not retry aggressively      |
| 404                              | Mark inventory/source as unavailable pending reconciliation; retain canonical data initially |
| 429                              | Honor `Retry-After`, apply shared backpressure, and retry within the bounded budget          |
| 5xx/network/timeout/invalid JSON | Exponential retry with jitter, then dead letter                                              |
| Malformed/incomplete title       | Pending or dead letter according to recoverability; preserve bounded diagnostic context      |

### 10.4 Database and worker conflicts

- Continue existing transaction boundaries and retry handling for serialization, deadlock, and lock-not-available failures.
- Use lease compare-and-set updates so only one worker owns a partition.
- Derive run counters from durable rows during reconciliation rather than trusting increment messages alone.

### 10.5 Dead letters

- Keep permanent failure identity and bounded error information in PostgreSQL.
- Support manual/bounded retry after the underlying issue is corrected.
- Never loop permanent errors indefinitely.
- Report dead-letter totals by run, media kind, error class, and age.

## 11. Operator controls and visibility

### 11.1 Local controls in this phase

Provide explicit CLI commands for:

- Create a 1,000-title canary.
- Start a historical run only after the canary gate.
- Show status.
- Request pause.
- Resume a paused run.
- Safely cancel remaining work.
- Retry selected dead letters.
- Run one daily reconciliation manually.
- Run recovery manually.

Commands must require deliberate run IDs or scope and must not silently reset/delete data.

### 11.2 Development dashboard

Extend `/dev/sync` and its development-only API with:

- Current/previous runs and status.
- Scope, start/end, duration, and last heartbeat.
- Partitions pending/running/succeeded/failed/dead-lettered.
- Titles discovered/processed/eligible/created/updated/replayed/failed.
- Queue depth and oldest-job age.
- Current concurrency/backpressure state.
- Last hourly/daily/weekly/recovery/retention outcome.
- Estimated completion only after sufficient measured throughput; never fabricate an estimate.

The dashboard remains read-only until authentication/admin authorization exists. Initial mutation controls remain CLI-only.

## 12. Implementation phases and verification gates

### Phase 0 — formal plan approval

Deliverables:

- This reviewed plan.
- Central guide updated with approved decisions and clear pending status.

Gate:

- Explicit project-owner approval to begin implementation.

### Phase 1 — schema, Redis, queues, and recovery foundation

Deliverables:

- New migrations and Drizzle schema.
- Validated sync/queue configuration.
- BullMQ connections and queue modules.
- Run/partition/inventory/checkpoint services.
- Lease, heartbeat, pause/resume/cancel, and recovery behavior.
- CLI controls and development status projection.
- Unit and Redis/PostgreSQL integration tests.

Gate:

- Fresh and existing database migration pass.
- Duplicate/retry tests pass.
- Worker/Redis interruption test resumes safely.
- No TMDb historical backfill starts.

### Phase 2 — inventory, discovery, classification, and 1,000-title canary

Deliverables:

- Streamed normal/adult export importer.
- Adaptive date-window discovery.
- Eligibility classifier and pending-date behavior.
- Detail queue integrated with existing ingestion.
- 1,000-title mixed canary command.
- Canary report with counts, failure classes, throughput, API rate behavior, database/raw-payload growth, and projected full-backfill requirements.

Gate:

- Project owner reviews the canary report.
- Full backfill requires a separate explicit approval.

### Phase 3 — full 1990-forward backfill

Deliverables:

- Future/current-first partition creation through 1990.
- Controlled local execution at accepted concurrency.
- Continuous progress and recovery monitoring.
- Reconciliation of failures and unknown-date inventory.
- Completion report with coverage and known provider gaps.

Gate:

- All planned partitions reach an accepted terminal state.
- Failed/dead-letter/pending-date records are quantified rather than hidden.
- Catalog API/web smoke, performance, and pagination tests pass at resulting scale.

### Phase 4 — automatic ongoing schedules and retention

Deliverables:

- BullMQ Job Schedulers for approved hourly/daily/weekly/five-minute tasks.
- Durable checkpoints and overlap handling.
- Export deletion/reappearance reconciliation.
- Tiered refresh selection.
- 120-day superseded-payload retention.
- Schedule health/status reporting.

Gate:

- Repeated schedule executions create no duplicate canonical records.
- Simulated missed hours/days recover without gaps.
- Retention preserves every latest payload and removes only eligible superseded payloads.

### Phase 5 — final verification and handoff

Deliverables:

- Full automated and manual regression pass.
- Updated central implementation/testing guide and tracker.
- Operator commands/runbook and recovery procedures.
- Remaining production requirements and later-scope roadmap.

Gate:

- Implementation documentation matches code and runtime evidence.
- No pending test failure is represented as complete.

## 13. Testing plan

### 13.1 Unit coverage

- Date boundary and unknown-date eligibility.
- Inventory/export parsing, including line streaming and malformed lines.
- Normal/adult ID deduplication.
- Deterministic queue identity.
- Adaptive date-window splitting.
- Checkpoint advancement rules.
- Lease ownership/expiry.
- Retry classification and backoff.
- Refresh-tier selection.
- 120-day payload retention and latest-snapshot protection.

### 13.2 Integration coverage

- Fresh migration and seed.
- Existing-data migration without losing the current catalog.
- PostgreSQL/Redis queue lifecycle.
- Duplicate jobs and concurrent workers.
- Pause/resume/cancel.
- Worker termination during discovery, detail fetch, and persistence.
- Redis restart and complete Redis data loss.
- PostgreSQL temporary outage.
- Rebuilding queue state from durable partitions.
- TMDb response simulations for 401, 403, 404, 429, 5xx, timeout, and invalid JSON.

### 13.3 Canary report

The 1,000-title report must include:

- Requested/discovered/processed/eligible/ineligible/pending/failed totals.
- Movies versus series and adult versus non-adult counts.
- Created, updated, and replayed records.
- API calls and observed 429/retry counts.
- Total duration and sustained titles/minute.
- Database size before/after.
- Raw payload size distribution.
- Release, season, rating, and offer row growth.
- Failure categories and dead letters.
- Projected storage and duration for the full run, explicitly labeled as estimates.

### 13.4 Scale and product verification

- Catalog query plans and latency at canary and later full scale.
- Pagination stability while ingestion continues.
- Home/catalog/detail rendering during active imports.
- Empty/missing/partial metadata presentation.
- `/dev/sync` accuracy against database counts.
- Application behavior while Redis is unavailable: public reads remain usable; sync work pauses/recoveries safely.

## 14. Local canary assistance and operating procedure

The project owner will not be expected to design or diagnose the canary alone. After Phase 2 is implemented and separately approved to run, the implementation agent will:

1. Verify Docker, PostgreSQL, Redis, available disk space, and credentials without printing secrets.
2. Record pre-canary database counts and size.
3. Start the 1,000-title canary with conservative concurrency.
4. Monitor queue depth, failures, rate limits, memory, database connections, and disk growth.
5. Pause automatically if safety thresholds or credential/provider faults occur.
6. Verify website/API behavior during and after processing.
7. Produce the canary report and recommendation.
8. Stop before the full backfill and request the separate required approval.

The project owner will need to keep the Mac awake, Docker running, and the network available during a local canary. A complete backfill may later require a reliable hosted worker and database depending on measured duration/storage; no hosting purchase is authorized by this plan.

## 15. Risks and controls

| Risk                          | Control                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| Very large provider inventory | Stream exports, lightweight inventory rows, bounded partitions, and canary-based capacity decision       |
| TMDb rate limiting            | Conservative concurrency, shared backpressure, `Retry-After`, exponential backoff, and metrics           |
| Duplicate titles/jobs         | Provider/source uniqueness, deterministic queue identity, DB idempotency keys, and transactional upserts |
| Interrupted run               | Durable partitions/checkpoints, leases, heartbeats, and recovery scheduler                               |
| Redis loss                    | Rebuild active work from PostgreSQL                                                                      |
| Database growth               | Canary measurement, 120-day superseded-payload retention, indexes, and storage reporting                 |
| Incomplete TMDb dates/regions | Pending-date inventory, warnings, retries, and explicit coverage reporting                               |
| Unsafe deletion               | Tombstone source/inventory first; do not immediately delete canonical works                              |
| Scheduler overlap             | Stable scheduler IDs, run exclusivity/leases, and idempotent execution                                   |
| Local machine sleep/restart   | Recovery behavior; no false completion; consider hosted execution only after canary evidence             |
| Scope expansion               | Keep episodes/people/videos/etc. explicitly deferred and separately approved                             |

## 16. Documentation and change tracking

During implementation:

- Update this document at every phase gate with actual status and deviations.
- Update `IMPLEMENTATION_AND_TESTING_GUIDE.md` whenever runtime behavior, commands, schemas, schedules, or test evidence changes.
- Update `TMDB_SYNC_AND_FRONTEND_IMPLEMENTATION_TRACKER.md` with dated implementation decisions and outcomes.
- Record migration, canary, backfill, and schedule verification results without exposing credentials or raw sensitive configuration.
- Never label a phase complete solely because code exists; its acceptance tests and runtime evidence must pass.

## 17. External implementation references

- [TMDb daily ID exports](https://developer.themoviedb.org/docs/daily-id-exports)
- [TMDb tracking content changes](https://developer.themoviedb.org/docs/tracking-content-changes)
- [TMDb rate-limiting guidance](https://developer.themoviedb.org/docs/rate-limiting)
- [BullMQ Job Schedulers](https://docs.bullmq.io/guide/job-schedulers/)
- [BullMQ idempotent jobs](https://docs.bullmq.io/patterns/idempotent-jobs)
- [BullMQ retrying failing jobs](https://docs.bullmq.io/guide/retrying-failing-jobs)

## 18. Approval gates

The approvals are intentionally separate:

- [x] Scope and design decisions approved.
- [ ] Formal plan reviewed and approved for implementation.
- [ ] Phase 1 implementation approved.
- [ ] Phase 1 verification gate passed.
- [ ] Phase 2 implementation/canary approved.
- [ ] 1,000-title canary report accepted.
- [ ] Full 1990-forward backfill approved.
- [ ] Full-backfill verification gate passed.
- [ ] Automatic schedules/retention activation approved.
- [ ] Final synchronization phase accepted.

No unchecked approval is implied by approval of an earlier item.
