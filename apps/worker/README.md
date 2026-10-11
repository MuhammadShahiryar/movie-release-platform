# Movie Release Platform Worker

The worker owns provider access and catalog ingestion. It supports targeted and controlled-sample TMDb movie/TV ingestion and persists normalized work data, raw source payload history, field provenance, ratings, country-scoped movie release events, watch offers, job status, and an outbox event in one database transaction.

## Local prerequisites

From the repository root:

```bash
docker compose up -d postgres redis mailpit
corepack pnpm db:migrate
corepack pnpm db:seed
```

The root `.env` must contain either `TMDB_BEARER_TOKEN` or `TMDB_API_KEY`. The legacy local names `API_Read_Access_Token` and `API_KEY` are also accepted, but canonical names should be used for new environments.

## Targeted ingestion

Run from the repository root with a caller-selected idempotency key:

```bash
INGEST_TMDB_MEDIA_KIND=movie \
INGEST_TMDB_EXTERNAL_ID=550 \
INGESTION_IDEMPOTENCY_KEY=tmdb:movie:550:2026-10-10 \
corepack pnpm worker:ingest:tmdb
```

Supported media kinds are `movie` and `tv`. Reusing the same idempotency key returns the original job result without another provider call or catalog write. Use a new, traceable key for an intentional refresh.

Provider updates do not change work fields with an approved manual override. Newly encountered country or language codes receive English display names and remain disabled until product availability is curated. Provider requests and retryable database conflicts use bounded retries.

## Controlled daily sample

```bash
WORKER_MODE=sample \
TMDB_SAMPLE_MOVIES=25 \
TMDB_SAMPLE_TV=25 \
TMDB_CONCURRENCY=1 \
corepack pnpm worker:sample:tmdb
```

Daily sample keys follow `tmdb:sample:v2:<YYYY-MM-DD>:<kind>:<id>`. A same-day rerun replays safely; a later day's run can refresh volatile source facts. Concurrency `1` is the conservative verification setting.

## Development checks

```bash
corepack pnpm --filter @movie-platform/worker typecheck
corepack pnpm --filter @movie-platform/worker lint
corepack pnpm --filter @movie-platform/worker test -- --runInBand
```

Continuous discovery, queue scheduling, source-owned stale-relationship reconciliation, and operator-facing dead-letter management are subsequent work; continuous mode currently starts the Nest application context only.
