# 05 — Authentication, Security, Admin, and Compliance

**MVP identity:** Email/password
**Token decision:** JWT access + rotating refresh token
**Browser storage:** Secure HttpOnly cookies
**Public browsing:** Anonymous

This document is authoritative for authentication, authorization, admin publication, and application-security requirements.

## 1. Access model

### Anonymous users

May browse, search, filter, select country/locale, view title details, and read public policy/source pages.

### Authenticated users

May manage only their own profile, sessions, watchlist, notification preferences, and notification inbox.

### Administrative users

Use the same identity system but require an administrative role, verified email, and MFA before production access. Admin authorization is enforced by the API on every operation; hiding UI controls is not authorization.

## 2. Authentication flows

- Signup.
- Email verification and resend with abuse controls.
- Login.
- Access-token refresh with rotation.
- Logout current session.
- Logout all sessions.
- Forgot password with non-enumerating response.
- Reset password; revoke all existing sessions on success.
- View/revoke active sessions.
- Change password after reauthentication.
- Change email with reauthentication and reverification; exact behavior must be accepted before implementation.
- Account deletion request and cancellation window, pending final privacy policy.

No social login in MVP.

## 3. Password requirements

- Argon2id with parameters benchmarked on the deployment environment; record algorithm and parameters in the hash.
- Password-only accounts require at least 15 Unicode code points.
- Permit at least 64 characters and spaces; do not silently truncate.
- No composition rules or routine forced rotation.
- Reject common/expected/known-compromised passwords using a privacy-preserving check.
- Allow paste and password-manager autofill.
- Never log passwords or password fields.
- Rate limit by account and network signals without enabling trivial account denial of service.
- Return generic login/reset/signup conflict messaging where enumeration would create risk.

## 4. Token topology

### Access token

- Signed JWT with a 10–15 minute lifetime.
- Stored only in a `Secure`, `HttpOnly` cookie in production.
- Include minimal claims: subject, session ID, role/authorization version if used, `jti`, issuer, audience, issued-at, and expiry.
- Verify a fixed allowlist of algorithms plus signature, issuer, audience, expiry, and required claims.
- Do not place email, provider keys, or unnecessary personal data in the token.

### Refresh token

- Opaque high-entropy value or tightly scoped signed token; the server stores only its hash and rotation lineage.
- Stored in a separate `Secure`, `HttpOnly` cookie restricted to the narrow refresh path where feasible.
- Absolute session lifetime: initial default 30 days.
- Idle policy and “remember me” behavior must be specified before implementation; do not silently create indefinite sessions.
- Rotate once on every successful refresh.
- Reuse of an already replaced token revokes the entire session family and records a security event.
- Concurrent refresh is handled deliberately so two browser requests do not falsely trigger reuse response; use single-flight client behavior and/or a narrow server grace design with tests.

### Logout behavior

- Current logout revokes the session/refresh family and clears cookies.
- All-device logout revokes all of the user’s sessions.
- Short-lived access tokens may remain cryptographically valid until expiry unless the API checks session revocation. For admin/sensitive endpoints, session revocation must be checked.

## 5. Cookie, origin, and CSRF requirements

Production cookies:

- `Secure`;
- `HttpOnly`;
- `SameSite=Lax` or stricter where the final same-site topology permits;
- host-only, without a broad `Domain` attribute by default;
- narrowly scoped `Path` and explicit expiry.

Cookie authentication requires CSRF protection for state-changing requests:

- validate `Origin`/`Referer` against an exact allowlist;
- use a synchronizer or signed double-submit CSRF token as appropriate;
- reject unsafe content types for JSON APIs;
- never treat CORS as the only CSRF defense.

Credentialed CORS permits only configured web origins. Localhost origins are explicitly separate from preview/production origins.

## 6. Email flows

- Verification/reset tokens are random, single-use, short-lived, and stored hashed.
- Links use the configured web origin and never accept arbitrary redirect destinations.
- Resend behavior is rate limited and invalidates/supersedes older active tokens under a documented rule.
- Reset responses do not reveal account existence.
- Email changes notify the old address where operationally possible.
- Transactional email contains no sensitive password/token value beyond the one-time URL token.
- Delivery logs retain minimum required metadata and follow retention policy.

## 7. RBAC

| Permission                  |   Super Admin |        Admin |       Editor |      Viewer | User | Anonymous |
| --------------------------- | ------------: | -----------: | -----------: | ----------: | ---: | --------: |
| Browse public content       |           Yes |          Yes |          Yes |         Yes |  Yes |       Yes |
| Own watchlist/notifications |           Yes |          Yes |          Yes |         Yes |  Yes |        No |
| View admin                  |           Yes |          Yes |          Yes |         Yes |   No |        No |
| Create/edit drafts          |           Yes |          Yes |          Yes |          No |   No |        No |
| Submit for review           |           Yes |          Yes |          Yes |          No |   No |        No |
| Review/publish              |           Yes |          Yes | No initially |          No |   No |        No |
| Self-review/publish         | Yes initially |           No |           No |          No |   No |        No |
| Run approved sync jobs      |           Yes |          Yes |     Optional |          No |   No |        No |
| Review merges/overrides     |           Yes |          Yes |     Optional |          No |   No |        No |
| Manage users                |           Yes | Yes, limited |           No |          No |   No |        No |
| Manage admin roles          |           Yes |           No |           No |          No |   No |        No |
| Manage provider settings    |           Yes |           No |           No |          No |   No |        No |
| View audit/security logs    |           Yes |  Yes, scoped |           No | Yes, scoped |   No |        No |

Implement permissions as named capabilities, with roles mapping to them. Do not scatter direct role comparisons through business logic.

## 8. Admin MFA and sensitive actions

Admin MFA is required before public production launch. Prefer WebAuthn/passkeys, with TOTP as a fallback if needed. SMS is not the primary factor.

Require recent reauthentication/MFA for:

- changing admin roles;
- disabling MFA;
- provider/secret-reference changes;
- destructive merges or bulk unpublication;
- changing email/password;
- deleting/exporting user data;
- creating recovery codes.

Recovery codes are hashed, single-use, and regenerated only after reauthentication.

## 9. Publication workflow

Manual content and material overrides follow:

```text
DRAFT -> IN_REVIEW -> PUBLISHED
           |              |
           -> REJECTED    -> UNPUBLISHED
```

- Initial super-admin may self-review and publish.
- Author, reviewer, publisher, timestamps, and notes remain distinct.
- Editors cannot publish by default.
- Provider-origin updates follow field-level auto-update rules; material conflicts create review work.
- Every publish/unpublish/override/merge action is audited.
- Bulk actions show an impact preview and require explicit confirmation.

## 10. API security controls

- TLS everywhere outside local development.
- Strict request-body and query validation; reject unknown/unsafe values where appropriate.
- Body-size, header-size, upload, and timeout limits.
- Parameterized SQL through Drizzle/raw prepared statements.
- Object-level authorization on every user/admin resource.
- Rate limits with defined buckets for login, signup, reset, verification, search, write actions, and admin actions.
- Uniform pagination limits and maximum date/filter ranges.
- Security headers including CSP appropriate to image/video providers, HSTS in production, frame restrictions, MIME sniffing protection, and referrer policy.
- SSRF protection: external URLs are not fetched from arbitrary user input.
- Redirect allowlist.
- Safe file policy; MVP should not accept user uploads unless separately designed.
- Dependency and secret scanning in CI.

## 11. Logging and auditing

Application logs use structured fields:

```json
{
  "requestId": "...",
  "userId": "...",
  "sessionId": "...",
  "method": "GET",
  "route": "/api/catalog",
  "statusCode": 200,
  "durationMs": 32
}
```

Redact:

- authorization/cookie headers;
- JWTs and one-time tokens;
- passwords and hashes;
- provider/API credentials;
- sensitive request bodies;
- full IP where not needed.

Audit admin authentication, role changes, publication, edits, overrides, merges, sync requests, provider-setting changes, user status changes, MFA changes, and security-significant session events.

## 12. Privacy and compliance requirements

Before launch, publish and implement:

- Privacy Policy.
- Terms of Use.
- Data Sources and attribution page.
- Contact/support page.
- Content correction request process.
- Copyright/trademark/takedown process.
- Cookie/analytics disclosure and consent where required.
- Account deletion and data export process.
- Data retention schedule and subprocessor list.

The exact jurisdiction, age policy, adult-content policy, and takedown workflow remain launch-blocking TODOs by user decision.

## 13. Threat-model scenarios to test

- Credential stuffing and password spraying.
- Email/account enumeration.
- Refresh-token theft/reuse and concurrent rotation.
- CSRF on watchlist/admin actions.
- XSS stealing non-HttpOnly state or performing authenticated actions.
- Broken object-level authorization between users.
- Editor escalating to publisher/admin.
- Stale admin access after role/session revocation.
- Provider payload containing malicious HTML/URLs.
- SSRF through image/source URLs.
- Queue replay causing duplicate writes/notifications.
- Audit-log leakage or tampering.
- Bulk admin action mistakes.
- Secrets appearing in logs/errors/client bundles.

## 14. Security launch gate

- [ ] Admin MFA enabled and recovery tested.
- [ ] Auth/refresh/logout/reset/session tests pass.
- [ ] CSRF and exact-origin tests pass.
- [ ] Permission matrix tested at API level.
- [ ] Rate limits and abuse responses tested.
- [ ] Secrets absent from repository, client bundles, logs, and fixtures.
- [ ] Dependency/secret scans pass.
- [ ] Security headers reviewed against actual image/video sources.
- [ ] Account deletion and session revocation tested.
- [ ] Incident contact and credential-rotation runbook exists.
