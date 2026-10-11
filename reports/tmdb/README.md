# TMDb Data-Quality Spike — 2026-10-10

## Decision

**Conditional pass for the TMDb-only MVP.** TMDb is suitable for initial catalog identity, titles, artwork paths, overview text, language, country, and primary-date candidates. It is not sufficiently complete to promise exhaustive country-specific theatrical or streaming schedules, especially for Pakistan.

Proceed with these constraints:

- keep `PK`, `IN`, `KR`, `JP`, `US`, and `GB` as the initial validation cohort;
- allow works from all countries, but describe non-validated territory coverage as best effort;
- show `unknown` when a regional fact is absent rather than substituting an unlabeled global/primary date;
- preserve release type, country, source, and fetch time for every release fact;
- never infer a country-specific TV air date from TMDb `first_air_date`;
- treat search results as merge candidates unless a trusted external ID or reviewed match confirms identity;
- retain TMDb as the sole enabled MVP source and reconsider a second provider only after measured correction/coverage demand.

## Method

- Date window: 2026-09-10 through 2026-11-09.
- Regions: Pakistan, India, South Korea, Japan, United States, and United Kingdom.
- Sample: 30 movies and 30 TV series for each region, 360 enriched records total.
- Movie evidence: regional premiere, theatrical, digital, and watch-provider records measured separately.
- TV evidence: regional watch-provider records measured separately; country-specific air-date coverage intentionally recorded as zero because TMDb does not expose that fact through `first_air_date`.
- Known-title check: six Pakistani movies and five Pakistani series, queried with expected media type and year.
- Credentials and raw provider payloads were not written to the report.

The machine-readable evidence is in `spike-2026-10-10T11-50-32.949Z.json`.

## Results

Metadata fields in this popular-title sample were complete for title, original language, overview, poster path, primary date, and origin country. This does not prove equal completeness for obscure or historical titles.

| Region | Movie local theatrical | Movie local digital | Movie watch provider | TV watch provider |
| ------ | ---------------------: | ------------------: | -------------------: | ----------------: |
| PK     |                   6.7% |                0.0% |                20.0% |             20.0% |
| IN     |                  40.0% |                6.7% |                23.3% |             56.7% |
| KR     |                  23.3% |               10.0% |                20.0% |             53.3% |
| JP     |                  23.3% |                0.0% |                16.7% |             70.0% |
| US     |                  53.3% |               43.3% |                46.7% |             83.3% |
| GB     |                  43.3% |               20.0% |                26.7% |             70.0% |

All 11 known Pakistani titles matched exactly after media type and year were included. A preliminary unconstrained search incorrectly preferred “Do Bol” for “Bol” and “Cake Boss” for “Cake”; the corrected probe demonstrates that name-only top-result matching is unsafe.

## Implementation consequences

1. Candidate discovery and canonical identity matching remain separate steps.
2. TMDb primary dates are candidates, not regional release events.
3. Movie release-date records may produce theatrical/digital facts only when their country and TMDb type are explicit.
4. Watch-provider data is availability evidence, not proof of a first-streaming date.
5. Missing regional records remain missing; the public API must expose coverage/freshness metadata.
6. Provider ingestion must be idempotent and retain source occurrence keys so corrections do not duplicate events.
