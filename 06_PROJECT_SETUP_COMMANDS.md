# 06 — Project Setup and Version Policy

**Important:** The repository already exists. Do not execute the old scaffolding workflow. Review the existing setup first when that phase is explicitly authorized, then apply only necessary corrections.

This document is authoritative for toolchain policy and the intended setup shape. It is not evidence that the current repository already matches it.

## 1. Target toolchain

| Tool       | Planning baseline                                       | Pinning rule                                                                                                       |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Node.js    | `24.21.0` LTS                                           | Pinned in `.nvmrc`; update through reviewed security maintenance.                                                  |
| pnpm       | `12.10.0`                                               | Pin exact version in root `packageManager`; use Corepack/project tooling consistently.                             |
| Next.js    | Major 16                                                | Select and lock an exact compatible patch during setup review.                                                     |
| NestJS     | Major 12                                                | Keep all Nest first-party packages on a compatible exact release set.                                              |
| TypeScript | Major compatible with Next 16/Nest 12                   | One root-pinned version unless a demonstrated exception exists.                                                    |
| PostgreSQL | Major 16                                                | Pin a maintained minor/container digest in local and CI; managed production minor upgrades follow provider policy. |
| Redis      | Supported Redis-compatible version verified with BullMQ | Pin image/service version or compatibility tier.                                                                   |

Do not use `latest` in `package.json`, repeatable setup commands, CI images, or deployment manifests.

The exact framework/dependency patch set cannot be responsibly chosen until the current manifests and lockfile are inspected in the setup-review phase.

## 2. Intended workspace

```text
movie-release-platform/
  apps/
    web/
    api/
    worker/
  packages/
    db/
    shared/
    config/
  package.json
  pnpm-lock.yaml
  pnpm-workspace.yaml
  turbo.json
  compose.yaml
  .env.example
```

Package names are explicit and used consistently by filters, for example:

```text
@movie-platform/web
@movie-platform/api
@movie-platform/worker
@movie-platform/db
@movie-platform/shared
@movie-platform/config
```

Do not assume the existing names; verify and decide once.

## 3. Root policy

The root manifest should eventually contain:

- `private: true`;
- exact `packageManager`;
- `engines.node` matching the pinned Node major/range;
- workspace scripts for `dev`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, and formatting checks;
- database generate/migrate/check commands with unambiguous package filters;
- no runtime dependencies that belong to an app/package.

The lockfile is committed. CI uses frozen-lockfile installation.

## 4. Shared configuration

### TypeScript

- Shared strict base config.
- App-specific module/output settings only where needed.
- `noUncheckedIndexedAccess` and other strict options evaluated deliberately.
- No broad path aliases that work in the editor but fail at runtime/build.

### Lint and format

- One workspace lint policy with framework-specific extensions.
- Formatting check in CI; formatting write command for local use.
- Generated migration/output folders intentionally included or excluded.

### Environment validation

- Each runtime declares only the variables it consumes.
- Validate environment on startup with Zod/compatible schema.
- Client-exposed variables require an explicit public prefix and separate schema.
- Server secrets are never imported into shared/client bundles.
- `.env.example` contains safe placeholders and descriptions, never usable credentials.

## 5. Local services

Local development uses Compose for:

- PostgreSQL;
- Redis;
- Mailpit or another actively maintained local SMTP capture service.

Requirements:

- explicit image versions/digests chosen during setup review;
- health checks;
- named volumes only for intended persistent local data;
- no production-like secret committed in Compose;
- ports configurable to avoid collisions;
- service dependencies wait for health, not container start;
- documented start, stop, reset, and backup behavior;
- destructive reset command is separate, explicit, and never part of normal startup.

Mailhog is removed from the recommendation because the setup should use an actively maintained local mail-capture tool.

## 6. Database package

`packages/db` owns:

- Drizzle schema definitions;
- migrations and migration journal;
- database client/transaction factory;
- seed fixtures separated into development/test/bootstrap categories;
- schema validation/check scripts.

Migration rules:

- generate, inspect, and test migrations before applying;
- production migration is a distinct deployment step with one owner;
- application startup does not race to migrate;
- destructive changes use expand/migrate/contract;
- test both clean creation and supported upgrade path.

## 7. API baseline

Expected capabilities, installed only when required:

- Nest config and HTTP platform;
- Zod/selected validation integration;
- secure cookies and exact CORS configuration;
- JWT/signing library;
- Argon2id;
- Drizzle/PostgreSQL;
- Pino logging and redaction;
- rate limiting;
- health endpoints;
- OpenAPI generation for the public/admin contract;
- testing utilities.

Avoid installing optional providers, queues, Swagger plugins, or UI libraries before the feature needs them.

## 8. Worker baseline

The worker shares domain/provider/database packages but has a separate entry point and process lifecycle.

- graceful shutdown stops accepting new jobs and completes/returns active jobs safely;
- queue concurrency configured per provider/job type;
- schedules use one ownership mechanism to prevent duplicate enqueuing;
- health/heartbeat is observable without exposing a public admin surface;
- one-shot execution mode supports development/spikes and constrained preview scheduling.

## 9. Web baseline

- Next.js App Router.
- Server Components by default; client components only for browser interaction.
- Server-side API client that forwards only intended cookies/headers.
- Typed, validated URL search parameters.
- Accessible component primitives rather than a mandatory full UI kit.
- Image host allowlist limited to enabled providers.
- No provider secret or direct TMDb calls in browser code.

## 10. Environment variable contract

Planned names; final names must match actual implementation:

```dotenv
NODE_ENV=
APP_ENV=
WEB_ORIGIN=
API_ORIGIN=

DATABASE_URL=
REDIS_URL=

JWT_ACCESS_PRIVATE_KEY_OR_SECRET=
JWT_ACCESS_PUBLIC_KEY=
JWT_ISSUER=
JWT_AUDIENCE=
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL=30d

SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=

TMDB_BEARER_TOKEN=

SENTRY_DSN=
```

Prefer asymmetric access-token signing if operational key handling supports it; otherwise use a strong separate symmetric secret. Never reuse access/refresh/CSRF secrets.

Disabled-provider variables are not added to the initial environment contract.

## 11. Test projects

- Unit tests colocated or consistently mapped.
- Database integration tests use an isolated disposable PostgreSQL database.
- Queue integration tests use isolated Redis namespaces/instances.
- Provider contract tests use sanitized fixtures; a manual spike suite may use credentials but is excluded from default CI.
- End-to-end tests run web/API with controlled test data.
- Accessibility checks are part of component/E2E workflows.

Tests never point at development or production data by default.

## 12. CI sequence

Conceptual sequence:

```text
install pinned toolchain
install --frozen-lockfile
format check
lint
typecheck
unit tests
schema/migration validation
database integration tests
build
selected end-to-end/accessibility tests
dependency + secret scan
```

Cache only safe dependency/build artifacts; never cache `.env` files or credentials.

## 13. Setup review procedure

When source/setup review is authorized:

1. Inspect branch/status again with read-only Git commands.
2. Inventory existing manifests, lockfile, workspace/Turbo config, Compose, TypeScript/lint/test/CI config, and generated scaffolds.
3. Compare actual versions and package names to this document.
4. Report differences before destructive or broad changes.
5. Agree on the minimal correction set.
6. Apply changes in small verified groups.
7. Run proportionate lint/typecheck/test/build checks.

Do not rerun project generators over existing applications.

## 14. Commands policy

Exact commands will be generated from the verified repository state during setup review. The previous generic scaffold commands were intentionally removed because they could overwrite or conflict with the existing project.

Any future documentation command must:

- use pinned versions;
- name the intended workspace package exactly;
- distinguish local development from production;
- state whether it changes files/data;
- avoid production migration/reset ambiguity.
