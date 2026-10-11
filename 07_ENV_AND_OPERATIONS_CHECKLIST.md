# 07 — Environment and Operations Plan

**Cost direction:** Free/local first
**Validation targets:** RPO 24 hours, RTO 4 hours, 99.5% cached-public-page availability
**Caution:** Free tiers are development/validation tools, not production SLAs.

This document is authoritative for environments, deployment selection, observability, backup, retention, and incident response.

## 1. Environments

### Local

- Developer machine.
- Compose PostgreSQL, Redis, and local SMTP capture.
- TMDb development token in ignored local environment storage.
- Disposable spike/test data.

### Test/CI

- Isolated, ephemeral services and deterministic fixtures.
- No production credentials or data.
- Provider network tests are opt-in/manual, not default CI.

### Preview

- Per-branch web preview where practical.
- Shared or isolated non-production API/database based on cost, with no production user data.
- Preview origins explicitly allowlisted.
- Robots disallow indexing.

### Production

- Separate credentials, database, Redis, email domain, monitoring, and retention.
- Custom domain and TLS.
- No shared development secrets or provider token.

Environment identity is explicit (`APP_ENV`); `NODE_ENV` alone is insufficient.

## 2. Initial service direction

No external account is created until the relevant deployment phase is authorized.

| Capability          | Initial choice                   | Free-tier caveat / upgrade trigger                                                                                                                              |
| ------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                 | Vercel Hobby                     | Permitted for the approved non-commercial personal project. Service can pause at limits; monetization requires plan/terms review.                               |
| API preview         | Render free web service          | Sleeps after 15 minutes and may take about one minute to wake. Suitable for preview, not reliable production.                                                   |
| Worker              | Local/one-shot during validation | Render has no free continuously running background-worker plan. Use scheduled one-shot validation jobs or budget a paid worker before production notifications. |
| PostgreSQL          | Neon free candidate              | Verify current compute, storage, backup, region, connection, and retention limits before selection. Do not use an expiring database.                            |
| Redis               | Upstash free candidate           | Current published free limits: 256 MB and 500k commands/month; no production SLA. Validate BullMQ behavior and monitor command usage.                           |
| Transactional email | Resend free candidate            | Verification/reset only. Verify sender domain, daily/monthly limit, logs, retention, and regional/legal fit.                                                    |
| Errors              | Sentry free candidate            | Scrub PII/secrets; verify event and retention limits.                                                                                                           |
| Uptime              | Free external monitor            | Monitor web and API independently from outside the hosting provider.                                                                                            |

If the API/worker cannot meet launch targets on free tiers, reliability wins over “free.” Record and approve the smallest paid baseline rather than hiding worker work inside an unsuitable service.

## 3. Accounts and credentials

Required before their phase:

- TMDb developer account/token.
- Git hosting/CI.
- Vercel account for web preview/launch.
- API host account.
- managed PostgreSQL account.
- Redis account if queue work is deployed.
- transactional email account and verified sender/domain.
- error monitoring and uptime monitoring.

Rules:

- Use the provider’s secret manager/environment store.
- Separate local/preview/production values.
- Least-privilege credentials where supported.
- Document owner, creation date, purpose, rotation, and revocation.
- Rotate immediately after suspected leakage.
- Never paste secrets into issues, chat, documentation, logs, fixtures, or client variables.

## 4. Availability and recovery targets

Initial non-commercial validation targets:

| Measure                                 | Target                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------- |
| Cached public-page monthly availability | 99.5% internal target                                                  |
| API p95 list/read latency               | < 500 ms cached; < 1 s uncached at agreed validation load              |
| Recovery point objective                | 24 hours                                                               |
| Recovery time objective                 | 4 hours                                                                |
| Provider outage behavior                | Serve stored data; ingestion degrades without taking public reads down |
| Restore exercise                        | Monthly once real user data exists, and before destructive migrations  |

These are internal objectives, not guarantees from free providers. Reassess before a public launch advertised as reliable.

## 5. Backup plan

- Managed daily PostgreSQL backup at minimum.
- Point-in-time recovery preferred when affordable.
- Encrypted export fallback during validation if the provider lacks suitable backups.
- Backup access is restricted and audited.
- Restore into an isolated environment and verify schema, row counts, authentication safety, publication data, and recent release events.
- Record restore date, backup used, duration, outcome, and corrective actions.
- Redis is not backed up as the only copy of business events; PostgreSQL outbox permits redispatch.
- Backup retention aligns with account deletion/privacy commitments.

A provider claiming backups is not sufficient; restoration must be demonstrated.

## 6. Observability

### Metrics

- request count, error rate, and p50/p95/p99 latency by route group;
- active database connections, slow queries, locks, storage growth;
- Redis connections, memory, command count, queue depth, job age/failures;
- ingestion results and provider calls/errors/429s;
- outbox backlog and oldest unpublished event;
- notification duplicates/failures;
- auth failure/reset/verification rates without logging secrets;
- email delivery/bounce/complaint signals;
- deployment and migration status.

### Logs

- Structured JSON with request/job correlation.
- Central retention initially 14–30 days, subject to privacy/cost review.
- Audit logs have a separate approved retention period.
- Redaction tests cover headers, cookies, tokens, credentials, passwords, and provider payload errors.

### Health endpoints

- Liveness: process can serve.
- Readiness: required dependencies for that runtime are usable.
- Detailed provider/queue/admin diagnostics require authentication; public health does not reveal secrets/topology.

## 7. Alerts and ownership

Initial owner: project owner/super-admin until a team exists.

Alert on:

- sustained API 5xx/error-rate breach;
- public/API health check failure;
- database connection/storage threshold;
- failed migration;
- oldest outbox event beyond target;
- repeated ingestion failure or provider circuit open;
- queue backlog/failed jobs beyond threshold;
- backup/restore failure;
- abnormal authentication/reset traffic;
- nearing free-tier quota or spend cap;
- email bounce/complaint threshold.

Each alert has severity, notification channel, response action, and escalation/acknowledgment expectation before launch.

## 8. Incident response

### Severity

- `SEV-1`: data exposure/loss, admin compromise, destructive corruption, or complete public outage.
- `SEV-2`: major degraded feature, provider sync stopped, auth unavailable, or significant stale data.
- `SEV-3`: limited defect with workaround or noncritical provider/admin issue.

### Process

1. Detect and record start time.
2. Assign incident owner.
3. Contain: revoke credentials, disable job/provider/feature, or roll back as appropriate.
4. Preserve necessary evidence without collecting excess personal data.
5. Restore service/data.
6. Communicate status through the selected channel when users are affected.
7. Complete a blameless review with root cause, timeline, impact, and actions.
8. Track actions to completion.

Security/privacy incidents additionally follow applicable notification law once jurisdiction is decided.

## 9. Deployment and rollback

- CI produces one tested artifact per runtime.
- Preview first; production requires successful required checks.
- Database migration has one owner and runs before incompatible code.
- Prefer backward-compatible expand/migrate/contract releases.
- Keep at least the last known-good deploy available.
- Rollback application independently where schema remains compatible.
- Feature flags/kill switches exist for provider ingestion, notifications, and risky publication behavior.
- Failed deployment/migration produces an alert and runbook step, not repeated automatic destructive retries.

## 10. Data/provider failure modes

### TMDb unavailable or rate limited

- Public reads use stored published data.
- Worker backs off and records degraded provider status.
- No endless retry loop.
- Admin can see freshness/backlog.
- Repair scan runs after recovery.

### PostgreSQL unavailable

- API readiness fails; public statically cached pages may continue where safe.
- Writes/jobs stop rather than acknowledge false success.
- Follow database incident/restore runbook.

### Redis unavailable

- API remains available for non-queue public reads where possible.
- New durable intent remains in PostgreSQL outbox.
- Dispatcher pauses and redispatches after recovery.

### Email unavailable

- Signup/reset reports a recoverable generic state.
- Do not create unbounded resend loops.
- Queue/retry within token validity; allow a new token request later.

## 11. Retention defaults

Subject to final privacy/legal decisions:

| Data                            | Initial default                                                               |
| ------------------------------- | ----------------------------------------------------------------------------- |
| Application logs                | 14–30 days                                                                    |
| Raw TMDb diagnostic payloads    | 30 days                                                                       |
| Completed ingestion-job detail  | 90 days, aggregate longer if useful                                           |
| Delivered outbox events         | 30 days after reconciliation                                                  |
| Email verification/reset tokens | Purge shortly after expiry/usage                                              |
| Revoked/expired refresh tokens  | Retain only through reuse-detection/security window, then purge               |
| Audit logs                      | Proposed 1 year; final privacy/security review required                       |
| User notifications              | User-visible retention decision required before launch                        |
| Database backups                | At least 7–30 days during validation, subject to provider and deletion policy |

Retention jobs are tested and observable.

## 12. Capacity and cost controls

Until concrete traffic/budget is provided:

- Start with a target infrastructure cost of $0 during local development and previews.
- Require explicit approval before enabling a paid resource.
- Configure provider quota/spend alerts and hard budgets where available.
- Avoid full historical/global backfill; ingest bounded current/upcoming windows first.
- Track calls and rows per provider job.
- Cap page size, date windows, queue concurrency, and retry attempts.
- Review actual usage before selecting production paid tiers.

Before public production launch, replace the $0 development target with an approved monthly ceiling that includes web, API/worker, database, Redis, email, monitoring, domain, and contingency.

## 13. Production launch checklist

### Infrastructure

- [ ] Custom domain and TLS configured.
- [ ] Web/API origins and cookies tested on real domains.
- [ ] Production database/Redis are non-expiring and meet recovery needs.
- [ ] Worker/schedule has reliable ownership.
- [ ] Secrets separated and rotation documented.
- [ ] Spend/quota alerts enabled.

### Reliability

- [ ] Health checks and external monitors active.
- [ ] Dashboard and alerts cover API, DB, queue, outbox, provider, email.
- [ ] Backup restore passed within RTO.
- [ ] Provider and Redis failure tests passed.
- [ ] Rollback and migration runbooks tested.

### Security/compliance

- [ ] Admin MFA enabled.
- [ ] Provider terms rechecked and evidence recorded.
- [ ] Attribution/source pages verified.
- [ ] Privacy, terms, correction, and takedown pages published.
- [ ] Adult/trailer/age/jurisdiction decisions complete.
- [ ] Retention/deletion jobs enabled.

### Product quality

- [ ] International country/release labels verified.
- [ ] Accessibility acceptance passes.
- [ ] Core mobile/responsive journeys pass.
- [ ] Load target passes.
- [ ] Data-quality limitations are communicated honestly.
