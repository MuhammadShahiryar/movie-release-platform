# 04 — Database and Data Model

**Database:** PostgreSQL 16 initially
**ORM/migrations:** Drizzle
**Identifiers:** UUIDv7 or another sortable application-generated UUID consistently used

This document is authoritative for canonical entities, constraints, provenance, publication, ingestion, and notification persistence. It is a logical model; implementation must turn it into reviewed Drizzle schema and migrations.

## 1. Modeling principles

1. PostgreSQL is canonical for all business facts.
2. External provider shapes do not become the internal schema.
3. Movies and series are top-level works; seasons and episodes are children.
4. Release facts are events with type, territory, date precision, and source.
5. Production status is separate from date-derived UI state.
6. Manual overrides are field-specific and survive provider synchronization.
7. Exact provider IDs auto-match; heuristics create review candidates, not automatic merges.
8. Every retryable process is idempotent and protected by database constraints.
9. Important async intent is written to an outbox in the same transaction as the state change.
10. Source-specific retention/deletion never destroys unrelated canonical history.
11. All timestamps are `timestamptz`; provider calendar dates are `date`, not fictional midnight timestamps.
12. Soft deletion is used only where restoration/audit has value; retention jobs eventually purge data under approved policy.

## 2. Core enums

Use PostgreSQL enums or text columns with check constraints consistently:

```text
work_type             MOVIE | SERIES
series_kind           REGULAR | LIMITED | ANTHOLOGY | SOAP | WEB_SERIES | OTHER
production_status     RUMORED | PLANNED | IN_PRODUCTION | RETURNING | ENDED | CANCELLED | UNKNOWN
publication_status    DRAFT | IN_REVIEW | PUBLISHED | UNPUBLISHED | REJECTED
release_type          GLOBAL_THEATRICAL_PREMIERE | THEATRICAL | STREAMING | DIGITAL_PURCHASE | PHYSICAL | TV_BROADCAST | FESTIVAL | OTHER
date_precision        DAY | MONTH | YEAR | TBA
source_name           TMDB | MANUAL | TVMAZE | OMDB | WIKIDATA | WATCHMODE | TRAKT | THETVDB | IMDb_LICENSED | JUSTWATCH_PARTNER
job_status            PENDING | RUNNING | SUCCEEDED | FAILED | PARTIAL | CANCELLED | DEAD_LETTER
review_status         PENDING | APPROVED | REJECTED
user_role             SUPER_ADMIN | ADMIN | EDITOR | VIEWER | USER
user_status           ACTIVE | SUSPENDED | PENDING_DELETION | DELETED
watchlist_status       WANT_TO_WATCH | WATCHING | WATCHED | NOT_INTERESTED
notification_type     RELEASE_ADDED | RELEASE_CHANGED | RELEASE_TODAY | NEW_SEASON | NEW_EPISODE
```

Disabled source enum values do not authorize collection from those sources.

## 3. Identity and sessions

### `users`

```text
id                    uuid primary key
email                 citext not null unique
password_hash         text not null
display_name          text null
role                  user_role not null default USER
status                user_status not null
preferred_country     char(2) null references countries(code)
preferred_locale      text null
email_verified_at     timestamptz null
password_changed_at   timestamptz not null
created_at            timestamptz not null
updated_at            timestamptz not null
deletion_requested_at timestamptz null
deleted_at            timestamptz null
```

Normalize email for lookup but preserve only the chosen canonical representation. Define whether changed emails require reverification before implementation.

### `auth_sessions`

Represents a device/session family.

```text
id                    uuid primary key
user_id               uuid not null references users
family_id             uuid not null unique
user_agent_summary    text null
ip_prefix_or_hash     text null
created_at            timestamptz not null
last_seen_at          timestamptz not null
absolute_expires_at   timestamptz not null
revoked_at            timestamptz null
revoke_reason         text null
```

Do not store a raw refresh token, full IP indefinitely, or sensitive browser fingerprint.

### `refresh_tokens`

```text
id                    uuid primary key
session_id            uuid not null references auth_sessions
jti                   uuid not null unique
token_hash            text not null unique
parent_token_id       uuid null references refresh_tokens
replaced_by_token_id  uuid null references refresh_tokens
issued_at             timestamptz not null
expires_at            timestamptz not null
used_at               timestamptz null
revoked_at            timestamptz null
```

Reuse of an already used/replaced refresh token revokes the session family.

### One-time tokens

Use separate `email_verification_tokens` and `password_reset_tokens` with:

```text
id, user_id, token_hash unique, expires_at, used_at, created_at
```

Only hashes are stored. Creating a new active token invalidates older active tokens for the same purpose.

## 4. Catalog hierarchy

### `works`

```text
id                    uuid primary key
work_type             work_type not null
series_kind           series_kind null                 -- only SERIES
canonical_title       text not null
original_title        text null
slug                  text not null unique
overview              text null
production_status     production_status not null
original_language     text null references languages(code)
runtime_minutes       integer null check > 0
start_year            smallint null
end_year              smallint null
poster_path           text null
backdrop_path         text null
is_adult              boolean null
publication_status    publication_status not null
published_at          timestamptz null
created_by_user_id    uuid null references users
reviewed_by_user_id   uuid null references users
published_by_user_id  uuid null references users
source_updated_at     timestamptz null
created_at            timestamptz not null
updated_at            timestamptz not null
deleted_at            timestamptz null
```

Constraints:

- `series_kind` is null for movies and required for series once classified.
- publication timestamp/actor constraints follow status transitions.
- there is no generic canonical `release_date`; public release state comes from `release_events`.
- source ratings do not live as ambiguously named generic rating columns.

### `work_translations`

```text
id, work_id, locale, title, overview, tagline, source_record_id, created_at, updated_at
unique(work_id, locale)
```

### `alternate_titles`

```text
id, work_id, title, country_code null, language_code null, title_kind, source_record_id, created_at
```

Use normalized/searchable text indexes. Do not make alternate titles canonical automatically.

### `slug_history`

```text
id, work_id, old_slug unique, changed_at
```

Old public slugs redirect permanently to the canonical URL.

### `seasons`

```text
id                    uuid primary key
series_work_id        uuid not null references works
season_number         integer not null check >= 0
name                  text null
overview              text null
poster_path           text null
publication_status    publication_status not null
created_at            timestamptz not null
updated_at            timestamptz not null
unique(series_work_id, season_number)
```

The referenced work must be `SERIES`.

### `episodes`

```text
id                    uuid primary key
season_id             uuid not null references seasons
episode_number        integer not null check >= 0
name                  text null
overview              text null
runtime_minutes       integer null check > 0
still_path            text null
publication_status    publication_status not null
created_at            timestamptz not null
updated_at            timestamptz not null
unique(season_id, episode_number)
```

Episode release/air dates use `release_events` with an `episode_id`; do not duplicate an unaudited date column.

## 5. Taxonomy

### `countries`

```text
code char(2) primary key, name, is_supported_for_selection, created_at, updated_at
```

### `languages`

Use a code representation that can handle the provider values actually observed by the spike. TMDb commonly uses ISO 639-1, but do not assume every future source fits it.

```text
code text primary key, name, english_name, created_at, updated_at
```

### `genres`, `work_genres`

```text
genres: id, name, slug unique, created_at, updated_at
work_genres: work_id, genre_id, primary key(work_id, genre_id)
```

Provider genre IDs belong in source mappings, not as a single TMDb-specific column on `genres`.

### `work_countries`

```text
work_id, country_code, relation_type (ORIGIN | PRODUCTION), source_record_id null
primary key(work_id, country_code, relation_type)
```

Release territory belongs in `release_events`, not `work_countries`.

### `work_languages`

```text
work_id, language_code, relation_type (ORIGINAL | SPOKEN), source_record_id null
primary key(work_id, language_code, relation_type)
```

### `editorial_collections`, `editorial_collection_works`

Support curated rails such as Pakistani dramas without corrupting genre/country taxonomy.

## 6. Release events

### `release_events`

```text
id                    uuid primary key
work_id               uuid not null references works
season_id             uuid null references seasons
episode_id            uuid null references episodes
country_code          char(2) null references countries -- null only for explicitly global fact
release_type          release_type not null
release_date          date null
date_precision        date_precision not null
window_start          date null
window_end            date null
provider_id           uuid null references watch_providers
source_record_id      uuid not null references source_records
source_occurrence_key text not null
is_confirmed          boolean not null default false
is_published          boolean not null default false
notes                 text null
created_at            timestamptz not null
updated_at            timestamptz not null
unique(source_record_id, source_occurrence_key)
```

Rules:

- `work_id` is always populated for ownership/querying; the target scope is work-level when both child IDs are null, season-level when only `season_id` is populated, or episode-level when only `episode_id` is populated;
- `season_id` and `episode_id` cannot both be populated, and each selected child must belong to `work_id` (enforce with constrained keys or transactional validation plus database tests);
- `DAY` requires `release_date`;
- month/year/TBA precision follows documented window/null constraints;
- a global event has no country only when the source explicitly represents it as global;
- “first” global or country event is derived, not stored as an untraceable duplicate;
- manual corrections are represented through overrides or a manual source record.

### Derived release state

For country `C` and date `D`:

```text
released := exists published qualifying event matching C/global fallback policy with effective date <= D
upcoming := exists published qualifying event matching C/global fallback policy with effective date > D
```

The query must also return the selected event so the UI can label type, territory, date precision, and source.

## 7. Provider and provenance data

### `source_records`

```text
id                    uuid primary key
source                source_name not null
external_kind         text not null
external_id           text not null
canonical_entity_type text not null
canonical_entity_id   uuid null
source_url            text null
payload_hash          text null
fetched_at            timestamptz not null
source_updated_at     timestamptz null
retention_until       timestamptz null
deleted_at            timestamptz null
unique(source, external_kind, external_id)
```

An external record maps to at most one canonical entity. A canonical work may have many source records.

### `source_payloads`

```text
id, source_record_id, payload jsonb, payload_hash, fetched_at, retention_until, deleted_at
```

Payload storage is optional, source-specific, size-limited, and retention-controlled. Initial TMDb diagnostic retention is 30 days unless revised.

### `field_provenance`

Tracks which source/manual decision currently supplies a canonical field:

```text
id, entity_type, entity_id, field_name, source_record_id null, override_id null, selected_at
unique(entity_type, entity_id, field_name)
```

### `manual_overrides`

```text
id, entity_type, entity_id, field_name, value jsonb, reason,
status, created_by_user_id, reviewed_by_user_id, created_at, reviewed_at,
superseded_at
```

Only approved, non-superseded overrides affect published output. Provider sync does not overwrite them.

### `merge_candidates`

```text
id, left_source_record_id, right_source_record_id, score, evidence jsonb,
status, reviewed_by_user_id, reviewed_at, created_at
```

Heuristic similarity creates a candidate. Only exact trusted identifiers or an approved review merge canonical records.

## 8. Source-specific ratings and watch providers

### `source_ratings`

```text
id, work_id, source, rating_value, rating_scale, vote_count, measured_at,
source_record_id, unique(work_id, source, measured_at)
```

Public UI selects the latest source value and labels the source/scale/vote count. MVP accepts TMDb ratings only.

### `watch_providers`, `work_watch_offers`

Keep provider availability optional:

```text
watch_providers: id, source, external_id, name, logo_path, unique(source, external_id)

work_watch_offers: id, work_id, watch_provider_id, country_code,
offer_type, source_record_id, destination_url null, observed_at, expires_at
```

TMDb watch-provider display requires JustWatch attribution. Do not claim these offers are playback links or permanently current.

## 9. Publication workflow

### `publication_reviews`

```text
id, entity_type, entity_id, from_status, to_status, actor_user_id,
reviewer_user_id null, notes, created_at
```

Status changes are validated in the service and audited. The initial super-admin may be both actor and reviewer.

Published queries require:

- `publication_status = PUBLISHED`;
- `deleted_at is null`;
- content-policy eligibility once that policy is decided.

## 10. Ingestion and outbox

### `ingestion_jobs`

```text
id, provider, job_type, idempotency_key unique, status,
requested_by_user_id null, scheduled_for, started_at, heartbeat_at, finished_at,
attempt_count, records_found, records_created, records_updated,
warning_count, error_code, error_summary, metadata jsonb,
created_at, updated_at
```

Do not store secrets or full sensitive provider responses in errors/metadata.

### `outbox_events`

```text
id                    uuid primary key
event_type            text not null
aggregate_type        text not null
aggregate_id          uuid not null
dedupe_key            text not null unique
payload               jsonb not null
occurred_at           timestamptz not null
available_at          timestamptz not null
published_at          timestamptz null
attempt_count         integer not null default 0
last_error            text null
```

Write business state and outbox event in one transaction. Dispatcher ownership uses safe locking (`FOR UPDATE SKIP LOCKED` or equivalent).

## 11. Watchlists and notifications

### `user_watchlist`

```text
id, user_id, work_id, status, created_at, updated_at
unique(user_id, work_id)
```

### `notification_preferences`

MVP can store per-title reminder settings. Later rule preferences use a parent table and normalized relation tables for media types, countries, languages, and genres rather than unindexed JSON arrays.

```text
id, user_id, name, minimum_rating null, minimum_vote_count null,
notify_before_days null, is_active, created_at, updated_at
```

### `notification_occurrences`

Represents one real event that may notify many users:

```text
id, occurrence_key unique, work_id, release_event_id null,
notification_type, effective_date null, payload jsonb, created_at
```

### `user_notifications`

```text
id, user_id, occurrence_id, preference_id null, message, metadata jsonb,
read_at, created_at,
unique(user_id, occurrence_id, preference_id)
```

A changed date creates a new occurrence key containing the event/version; a retry uses the same occurrence key.

## 12. Audit logs

### `audit_logs`

```text
id, actor_user_id null, action, entity_type, entity_id,
before jsonb null, after jsonb null, request_id, ip_prefix_or_hash null,
user_agent_summary null, created_at
```

- Append-only to the application role.
- Redact credentials, hashes, tokens, secret fields, and unnecessary personal data.
- Audit authentication/admin/publication/merge/override/provider-setting/user-status actions.
- Define retention in operations policy.

## 13. Required indexes

At minimum:

- unique lower/citext email;
- published work type/status and updated date;
- work production status and original language;
- trigram indexes for canonical/original/alternate titles;
- release event `(country_code, release_type, release_date)` filtered to published/non-deleted parents;
- source record unique external identity and canonical mapping;
- active manual overrides by entity/field;
- pending merge candidates;
- ingestion status/schedule and stale running heartbeat;
- unpublished outbox `(available_at, occurred_at)`;
- notifications `(user_id, read_at, created_at desc)`;
- watchlist `(user_id, updated_at desc)`;
- audit `(entity_type, entity_id, created_at desc)` and `(actor_user_id, created_at desc)`.

Index choices are validated with representative query plans; do not add every conceivable index before measurement.

## 14. Deletion and retention

- Account deletion revokes sessions immediately and enters a documented deletion/anonymization workflow.
- Provider payload retention follows `01_API_RESEARCH_AUDIT.md`.
- Outbox events and completed jobs have bounded operational retention after reconciliation.
- Audit retention balances security/accountability with privacy policy; sensitive snapshots are minimized.
- Backup expiry must eventually remove deleted personal data within the documented window.
- Deleting a source record does not delete a work still supported by another source/manual record.

## 15. Migration policy

- Every schema change uses a reviewed Drizzle migration.
- Migration files are immutable after shared deployment.
- CI applies migrations to a clean database and tests upgrade from the previous release where risk warrants it.
- Destructive changes use expand/migrate/contract phases.
- Production migration ownership is singular and automated; web/API/worker do not race to migrate on startup.
- Backup and restore evidence is required before destructive production migrations.
