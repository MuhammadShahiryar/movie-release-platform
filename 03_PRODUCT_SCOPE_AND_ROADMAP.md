# 03 — Product Scope and Roadmap

**Launch positioning:** International, non-commercial, metadata-only discovery
**MVP provider:** TMDb
**Public access:** Anonymous

This document is authoritative for user-visible behavior, content taxonomy, release semantics, and feature priority.

## 1. Product promise

Help a user answer:

- What movies or series have just been released?
- What is scheduled next in my selected country?
- Was this date a global premiere, a local cinema release, or first streaming availability?
- Which titles match my language, country, genre, year, date, and rating preferences?
- Can I save a title or receive an in-app reminder?

The platform does not provide playback or unauthorized download/streaming links.

## 2. International scope

The catalog may contain works from any country from launch. International scope does **not** mean every country is equally complete.

Requirements:

- Every user-facing release query has a selected country context or is explicitly labeled global.
- Initial country selection can be inferred from locale only as a suggestion; the user can change it.
- Persist a guest’s country preference in a non-essential preference cookie/local storage subject to the final privacy policy.
- Account users may save a preferred country and locale.
- Missing regional data is shown as unavailable/unknown, never silently replaced without a label.
- The Data Sources page explains provider coverage limitations.
- Dates are formatted for the user’s locale but stored as source date facts.

The initial validation set is `PK`, `IN`, `KR`, `JP`, `US`, and `GB`; the product remains capable of additional ISO 3166-1 countries.

## 3. Content taxonomy

### Top-level works

- `MOVIE`
- `SERIES`

### Series hierarchy

```text
Series
  -> Season
      -> Episode
```

Seasons and episodes are not top-level title types.

### Classifications

- `series_kind`: regular series, limited/miniseries, anthology, soap, web series, other.
- `genres`: drama, action, comedy, etc.
- `editorial_collections`: Pakistani dramas, Korean series, Japanese titles, Indian regional cinema, and other curated groupings.

“Drama” is not used as a country or entity type. A Pakistani drama is normally a series with drama genre, Pakistani origin/production information, relevant language, and optional curated collection membership.

## 4. Release semantics

### Qualifying event types

The requested OR behavior is implemented across distinct facts:

1. `GLOBAL_THEATRICAL_PREMIERE` — earliest known theatrical premiere worldwide.
2. `THEATRICAL` — cinema/theatrical availability in a specific country.
3. `STREAMING` — first known legal streaming availability in a specific country or explicitly global service context.

A work is “released” for a query when at least one qualifying event matches that query and its date is on or before today.

### Rules

- Do not combine these into one unexplained `release_date`.
- A country page prioritizes that country’s qualifying event.
- If no local event exists, the UI may show a global event only with a label such as “Global premiere; local date unavailable.”
- “Upcoming” means the relevant qualifying event is after today.
- “Released today” is calculated in the selected country/time context. Most provider release facts are date-only and must not be converted into fictional midnight timestamps.
- Conflicting provider/manual dates are preserved with provenance; the published choice is explicit.
- Streaming availability must name the country and provider where known and must not imply that a subscription or legal access is included.

### Homepage sections

- Released so far this month in the selected country.
- Coming later this month in the selected country.
- Upcoming in the next 7 days.
- Upcoming in the next 30 days.
- Featured and curated international collections.
- Top TMDb-rated recent releases, labeled with source and minimum vote count.

This removes the previous duplicate “released this month” sections.

## 5. Anonymous user journeys

Anonymous users can:

- select country and locale;
- browse home, movies, series, upcoming, and editorial collection pages;
- search;
- apply filters and sorting;
- open title details;
- view source, release type, country, freshness, and coverage notes;
- begin signup/login when choosing watchlist or notification actions.

Anonymous users cannot create persistent watchlists, preferences, or notifications.

## 6. Search and filters

### Shared filters

- work type: movie or series;
- qualifying release-event type;
- release country;
- release date range;
- production/origin country;
- original/spoken language as separately labeled filters;
- genre;
- year;
- TMDb rating range and minimum vote count;
- production status for series;
- series kind;
- publication freshness where useful for admin only.

### Semantics

- Different filter fields combine with `AND`.
- Multiple values within a field use `OR` by default and are visibly summarized.
- Empty values mean no restriction.
- Invalid combinations return a validation error, not silently ignored parameters.
- Results use stable pagination and deterministic sorting.
- Rating displays always include source and vote count.
- No-results pages preserve active filters and offer a clear reset.

## 7. Title detail page

Required MVP content:

- localized title and original title;
- movie/series type and series kind;
- overview;
- poster/backdrop where permitted;
- genres;
- production/origin countries;
- original and spoken languages where available;
- production status;
- labeled release timeline by country/type;
- TMDb rating, vote count, and popularity only when correctly labeled;
- data source and last-updated time;
- coverage/correction notice;
- login-gated watchlist/reminder actions.

Season/episode browsing is post-MVP even if the schema can store it earlier.

## 8. Account journeys

Accounts support:

- signup with email/password;
- email verification;
- login/logout;
- forgot/reset password;
- all-device logout;
- saved country/locale preferences;
- watchlist management;
- notification inbox/preferences;
- account deletion and later data export requirements.

Browsing does not require verification. Persistent user actions require a verified account unless a documented exception is approved.

## 9. Watchlists and notifications

### Watchlist

MVP statuses:

- want to watch;
- watching;
- watched;
- not interested.

One status per user/work. Watchlists are private in MVP.

### Notification MVP

Start with:

- a saved work receives a new qualifying release date;
- a saved work’s published release date changes;
- a saved work releases today in the user’s selected country.

Channel: in-app only.

Rule-based preferences such as country + genre + rating are a later phase because they require mature event semantics and more expensive matching.

Notifications reference an immutable occurrence, preventing retry duplicates while allowing a later genuine date change or new event.

## 10. Admin product scope

### Minimal pre-public admin

- admin login with MFA before production;
- dashboard/provider health;
- title list and detail;
- source-record inspection;
- release-event inspection/correction;
- duplicate/merge-candidate review;
- manual work creation/editing;
- `DRAFT -> IN_REVIEW -> PUBLISHED` workflow;
- publication/unpublication;
- ingestion job history;
- audit history.

### Later admin

- user support/status management;
- notification occurrence inspection;
- taxonomy/collection management;
- CMS/policy pages;
- provider configuration UI only if secrets remain in a secret manager and the UI stores references/settings, not plaintext credentials.

## 11. Publication behavior

- Provider ingestion creates or updates source records and canonical candidates.
- Low-risk provider updates may auto-update a published work only under explicit field rules.
- Manual records begin as draft.
- Manual overrides are field-specific and survive provider refresh.
- Review records author, reviewer, timestamps, and notes.
- Initial super-admin may self-review/self-publish; the separate states remain.
- Unpublishing removes public/search visibility but preserves audit/source history.
- Destructive merges require preview and an audit record; rollback strategy must be defined before enabling them.

## 12. UI states and accessibility

Every page or action defines:

- initial loading/skeleton;
- empty state;
- recoverable provider/data error;
- validation error;
- unauthorized/forbidden/not-found state;
- stale-data indicator where material;
- success confirmation for mutations.

Acceptance target: WCAG 2.2 AA, responsive from 320 CSS pixels upward, keyboard-accessible dialogs/menus/filters, reduced-motion support, logical focus, semantic markup, adequate contrast, and meaningful alternative text.

## 13. MVP scope

### Included

- TMDb-only ingestion.
- International catalog with explicit country context and coverage disclaimers.
- Movies and top-level series.
- Three qualifying release-event types.
- Anonymous homepage/browse/search/filter/title detail.
- Minimal admin curation and publication.
- Email/password JWT auth.
- Private watchlist.
- Simple in-app per-title notifications.
- Source/attribution/correction placeholder pages completed before launch.

### Excluded from first release

- Full historical 1980+ backfill.
- Guaranteed complete global/country coverage.
- User reviews or ratings.
- Recommendation engine.
- Social login.
- Social/public watchlists.
- Email, push, WhatsApp, or Telegram notifications.
- Advanced rule-based notification matching.
- Seasons/episodes public UI.
- Additional metadata providers.
- Paid ratings, streaming playback, or unofficial provider wrappers.
- Monetization.

## 14. Content-policy launch TODO

The following is intentionally unresolved but cannot remain unresolved at public launch:

- adult-content exclusion, discovery, and admin policy;
- official trailer links/embeds and media-source rules;
- age eligibility and minors;
- governing privacy/data jurisdiction;
- content correction evidence and response target;
- copyright/trademark/takedown contact and workflow;
- appeal/escalation process;
- user-data export/deletion response targets.

Implementation must not silently invent these policies.

## 15. Acceptance criteria for international launch

- Country selection is visible and changeable.
- Release claims always show event type and country/global label.
- Unknown local availability is represented as unknown.
- The product does not promise complete global coverage.
- Locale formatting does not alter source dates.
- Search/filter URLs are shareable and validated.
- Public core journeys work without an account.
- Watchlist/notification actions preserve intended destination through login.
- Provider attribution is visible.
- A documented correction route exists before launch.
