# Data provenance and quality observability

Migration `20261209000400_provenance_quality.sql` introduces a source registry and an append-only quality-check history.

## Source registry semantics
- `planned`: catalogued, not configured.
- `configured`: credentials/configuration have been entered but not proven.
- `connected`: a successful technical connection has been observed.
- `validated`: a source passed documented content, freshness and quality checks.
- `paused`: intentionally disabled.

Seed records are deliberately `planned`. They are not evidence that NASA FIRMS, BMKG or ESA feeds are connected. The registry stores documentation, product identity, expected cadence, operational state and last success/error timestamps.

## Quality-check history
Each check records its source, dataset, check name, pass/warning/fail/not_run status, number of rows examined and flagged, threshold definition, result summary and execution version. Do not overwrite prior check history to hide failures.

## Minimum checks before a source becomes validated
1. Authentication and endpoint availability.
2. Schema/header and coordinate validation.
3. Timestamp validity and freshness window.
4. Duplicate/idempotency rate.
5. Spatial coverage against an approved AOI.
6. Provenance completeness and provider attribution.
7. Reconciliation of source counts with the ingestion audit.
8. Documented sampling review by an operator.

## Security
RLS is enabled and no browser policies are granted for these operational tables. Keep service credentials server-side. Status transitions require a trusted administrative workflow; do not mark a source connected merely because its API key exists.


## Observation freshness metadata
Each accepted NASA FIRMS row stores the ingestion timestamp and the signed observation age in minutes at ingestion. Negative age is explicitly flagged as a provider timestamp later than the ingestion clock; it is not silently clamped to zero. The ingestion audit also records the count of future-dated observations and the oldest observation age in the batch.

These fields are point-in-time provenance, not a universal freshness verdict. A consumer must interpret age against the selected FIRMS product, its documented latency, acquisition cadence, and any provider clock limitations. Never infer that a batch is current solely because ingestion succeeded. Never reinterpret an empty response as proof of no fire without a separately verified provider response and coverage context.

## Configurable freshness policy
An optional server setting `KG_FIRMS_MAX_AGE_MINUTES` defines a product-specific maximum observation age. It must be a positive whole number of minutes. When absent, accepted observations are explicitly marked `not_assessed`; the system does not invent a universal latency threshold. With a configured limit, observations are classified as `within_policy`, `stale`, or `future_timestamp`. Future timestamps take precedence and are never considered within policy. Batch audit metadata reports counts for stale, within-policy and future-dated observations, together with the configured threshold. These labels assess age only; they do not confirm a fire or establish source coverage.
