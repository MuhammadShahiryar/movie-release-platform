# 01 — API Research, Licensing, and Data Policy

**Verified:** 2026-10-10
**Launch model:** Non-commercial
**MVP provider:** TMDb only

This document is authoritative for external metadata providers. Provider terms can change; recheck the exact official terms before public launch, before enabling a provider, and before any monetization.

## 1. Provider policy

Every enabled source must have a recorded policy containing:

- approved product use and commercial status;
- authentication method and secret owner;
- quota/rate-limit behavior;
- attribution text, logo, and placement;
- fields/endpoints consumed;
- image/media rights and hotlinking rules;
- storage, cache, refresh, and deletion rules;
- outage behavior;
- data-quality owner;
- date terms were last reviewed.

Never assume that API access grants copyright permission for every returned poster, backdrop, trailer, review, or third-party image.

## 2. Decision matrix

| Source                | MVP status                 | Key policy facts                                                                                                                                                                                        | Product use                                                                                                                            |
| --------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| TMDb                  | Enabled after spike        | Developer use is non-commercial with attribution; commercial use requires agreement. No SLA. Approximate upper limits may change; handle `429`.                                                         | Primary movie/series metadata, regional release records, images, videos metadata, watch-provider summaries if attributed to JustWatch. |
| TVmaze                | Disabled                   | Public API is CC BY-SA; free limit is at least 20 calls/10 seconds/IP. ShareAlike implications require approval.                                                                                        | Possible later episode/schedule enrichment.                                                                                            |
| OMDb                  | Disabled                   | Free tier: 1,000/day; content marked CC BY-NC 4.0; poster API is patron-only.                                                                                                                           | Optional non-commercial admin comparison only, if explicitly approved.                                                                 |
| Wikidata              | Disabled by default        | Structured data is CC0; attribution is appreciated. Broad SPARQL workloads are unsuitable.                                                                                                              | Reviewed fallback for identifiers and missing local metadata.                                                                          |
| Watchmode             | Disabled                   | Free tier is non-commercial, 2,500 monthly credits, up to three countries, attribution, and 30-day cache limit. Third-party images are not rights-cleared and Watchmode image hotlinking is prohibited. | Later paid streaming-availability expansion.                                                                                           |
| Trakt                 | Disabled                   | OAuth/PKCE; catalog mirroring and bulk harvesting prohibited.                                                                                                                                           | User-authorized watch-history/list sync only.                                                                                          |
| TheTVDB               | Disabled                   | Current licensing can be free with attribution below the stated revenue threshold; higher tiers are paid. Account/key required.                                                                         | Later TV metadata option after terms review.                                                                                           |
| JustWatch Partner API | Disabled                   | Contract and partner token required; branded links required.                                                                                                                                            | Later direct availability integration.                                                                                                 |
| IMDb data             | Prohibited unless licensed | Non-commercial datasets cannot be republished into a public movie database; scraping prohibited. Commercial datasets are licensed.                                                                      | Store legally sourced IMDb identifiers and optional outbound links only.                                                               |
| Rotten Tomatoes       | Prohibited unless licensed | API/feed use requires approved business proposal.                                                                                                                                                       | Licensed scores only.                                                                                                                  |
| Metacritic            | Prohibited unless licensed | Developer approval and paid Fabric Origin core subscription required.                                                                                                                                   | Licensed scores/reviews only.                                                                                                          |

## 3. TMDb — approved MVP source

Official references:

- Authentication: https://developer.themoviedb.org/docs/authentication-application
- FAQ, commercial use, attribution: https://developer.themoviedb.org/docs/faq
- Terms: https://www.themoviedb.org/api-terms-of-use
- Rate limiting: https://developer.themoviedb.org/docs/rate-limiting
- Movie discovery: https://developer.themoviedb.org/reference/discover-movie
- TV discovery: https://developer.themoviedb.org/reference/discover-tv
- Regions and movie release types: https://developer.themoviedb.org/docs/region-support
- Change tracking: https://developer.themoviedb.org/docs/tracking-content-changes
- Daily ID exports: https://developer.themoviedb.org/docs/daily-id-exports
- Images: https://developer.themoviedb.org/docs/image-basics
- Watch providers: https://developer.themoviedb.org/reference/tv-series-watch-providers

### Authentication and secrets

- Prefer a server-side read access bearer token.
- Never expose a TMDb key/token in a browser/public environment variable.
- Do not include credentials in logs, screenshots, fixtures, or reports.
- Direct browser calls to TMDb are not part of the architecture.

### Required attribution

Use an approved TMDb logo in the About/Credits or Data Sources experience and display the required notice:

> This product uses the TMDb API but is not endorsed or certified by TMDb.

When using watch-provider results, also visibly attribute JustWatch as required by the endpoint documentation.

### Allowed MVP use

- Discover movies and series for representative regions and languages.
- Fetch work details, genres, countries, languages, artwork paths, external IDs, credits as later approved, and videos metadata as later approved.
- Fetch movie regional release dates and types.
- Fetch TV first-air information and explicit season/episode details when that product phase begins.
- Store provider IDs, normalized fields, source provenance, hashes, and fetch timestamps.
- Serve stored data while TMDb is unavailable.

### Important limitations

- TMDb discover results are discovery candidates, not canonical release events.
- `region` can influence a returned movie date and can fall back to the primary date. The platform must fetch and normalize explicit regional release records before claiming a country-specific cinema release.
- TV `first_air_date` does not represent every season or episode release.
- Daily exports contain valid IDs and limited high-level attributes; they are not complete metadata dumps.
- Change-list windows are limited; missed windows require a repair scan.
- TMDb does not provide an SLA.
- Popularity and ratings are TMDb metrics and must be labeled as such, never as IMDb ratings.
- Coverage of Pakistani dramas, regional cinema, older works, and streaming dates is unverified until the spike is complete.

### Rate-limit behavior

- Apply per-provider concurrency limits.
- On `429`, honor `Retry-After` when present; otherwise use bounded exponential backoff with jitter.
- Use timeouts, circuit breaking, and dead-letter handling.
- Do not create multiple credentials to evade limits.
- Cache stable configuration/reference data and avoid repeatedly fetching unchanged details.

## 4. TMDb data-quality spike

The spike means testing the data source before designing the product around assumptions.

### Inputs

- A TMDb development account and server-side bearer token stored locally in an ignored environment file.
- Representative regions: Pakistan, India, South Korea, Japan, United States, and United Kingdom.
- Date windows: previous 30 days, current month, next 30 days, and selected older known titles.
- A manually prepared list of known Pakistani/Urdu movies and series for comparison.

### Procedure

1. Fetch discover candidates for movies and TV separately.
2. Fetch details for sampled records.
3. For movies, fetch regional release-date records and classify premiere/theatrical/digital/TV events.
4. For series, compare first-air dates with season/episode facts for a small sample.
5. Measure missing or ambiguous country, language, date, status, poster, overview, and rating fields.
6. Verify that adult filtering behaves as expected, without deciding the final adult-content policy.
7. Record provider requests, responses, and transformations only in temporary local test artifacts with no secrets.
8. Produce an aggregated Markdown report; do not commit bulk provider payloads unless later approved.

### Output metrics

- Candidate count by region and media type.
- Percentage with a usable selected-country release event.
- Percentage with poster, overview, language, country, and rating data.
- Known-title recall for the Pakistani comparison list.
- Incorrect duplicates and uncertain matches.
- Provider calls required per normalized record.
- Observed latency and `429`/error behavior.
- Examples of dates that differ between global, local theatrical, and streaming events.

### Pass/fail decision

There is no artificial percentage chosen in advance. The report must make the missing-data trade-off visible. Product scope is then accepted, reduced, or supplemented with a legally compatible source/manual workflow.

Running this spike is a later explicit action because it requires a credential and creates temporary data; it is not performed by documentation review alone.

## 5. Disabled-provider gates

### TVmaze

Official references:

- https://www.tvmaze.com/api
- https://www.tvmaze.com/api/plans

Enable only after:

- CC BY-SA impact on combined/derived data is accepted;
- attribution and ShareAlike implementation is documented;
- required schedules/episodes materially improve the TMDb-only result;
- source-specific fields and payloads can be isolated/deleted.

### OMDb

Official references:

- https://www.omdbapi.com/
- https://www.omdbapi.com/apikey.aspx

Enable only for a clearly non-commercial approved use. Do not use it as the canonical catalog, poster source, or an assumed license to republish third-party ratings.

### Wikidata

Official references:

- https://www.wikidata.org/wiki/Wikidata:Data_access
- https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service/Wikidata_Query_Help/en-us

Use narrowly scoped queries, caching, descriptive user-agent/contact information where required, and admin review. Prefer entity APIs/dumps over expensive broad SPARQL scans.

### Watchmode

Official references:

- https://api.watchmode.com/
- https://api.watchmode.com/docs
- https://api.watchmode.com/requestApiKey
- https://api.watchmode.com/tc

Do not enable the free plan for an international catalog assumption: it is limited to three countries and 2,500 monthly credits. Enforce the 30-day free-tier refresh/delete rule and account-termination deletion. Never hotlink Watchmode images.

### Trakt

Official references:

- https://developer.trakt.tv/docs/create-an-app
- https://developer.trakt.tv/docs/authentication-oauth
- https://developer.trakt.tv/docs/rate-limiting
- https://developer.trakt.tv/docs/api-use-policy

Use only for a feature initiated by a user connecting their Trakt account. Use PKCE, minimize retained user data, support disconnect/deletion, and do not mirror the catalog or community datasets.

### TheTVDB

Official references:

- https://thetvdb.com/api-information
- https://support.thetvdb.com/kb/faq.php?cid=12
- https://thetvdb.com/subscribe

The $11.99 user subscription is not the same as a project’s data license. Determine the project’s applicable revenue tier, obtain a project key, and implement required attribution before enabling it.

### IMDb, JustWatch, Rotten Tomatoes, and Metacritic

Official references:

- https://data.imdb.com/
- https://www.imdb.com/interfaces/
- https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX
- https://help.imdb.com/article/imdb/general-information/content-licensing/GZGA5HDQ8NE97LVR
- https://apis.justwatch.com/docs/content_partner/
- https://apis.justwatch.com/docs/api/
- https://www.rottentomatoes.com/help_desk
- https://developer.origin.fabricdata.com/origin/apis-all/metacritic-api-docs

These sources require a license, partner contract, or paid/approved access for the intended product use. Do not scrape them or substitute unofficial wrappers.

## 6. Source retention and deletion

Implement source-specific rules rather than one universal payload policy:

| Data                                 | Initial rule                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Canonical normalized TMDb fields     | Retain while the source remains enabled; refresh by freshness policy.                                     |
| Raw TMDb payloads                    | Short diagnostic retention, initially 30 days, then delete or archive only if terms and necessity permit. |
| Provider credentials                 | Secret manager/environment only; never database payloads or logs.                                         |
| Disabled-provider data               | Do not collect.                                                                                           |
| Watchmode free data if later enabled | Refresh or delete within 30 days; delete when the account ends.                                           |
| Trakt user data if later enabled     | Minimum required; delete/disconnect when authorization is withdrawn.                                      |
| Images                               | Store provider paths/URLs by default. Proxy/cache only where the provider and underlying rights allow it. |

Deletion jobs must be auditable and must not delete the canonical record when only one source payload must be removed.

## 7. Attribution UI requirements

- A public Data Sources page lists every enabled provider and the fields it supplies.
- Title details identify the source/freshness of material release facts.
- TMDb required notice/logo appears in an About/Credits or Data Sources area.
- JustWatch attribution appears wherever TMDb watch-provider data is displayed.
- Source attribution is configuration-driven so disabled providers do not appear.

## 8. Monetization change gate

Before introducing any revenue:

1. Stop rollout of the revenue feature.
2. Reclassify the product’s use with every enabled provider.
3. Obtain written commercial permission/licensing where required.
4. Reassess Vercel Hobby and every other non-commercial/free service term.
5. Update this document and retain evidence of the provider decision.
6. Only then enable monetization.
