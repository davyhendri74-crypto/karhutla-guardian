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
