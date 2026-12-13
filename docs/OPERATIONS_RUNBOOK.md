# Operational Runbook — Karhutla Guardian

## 1. Operating principles
- A satellite hotspot is a detection signal, not a confirmed fire.
- A risk score is a model output, not an incident confirmation.
- Public warning and emergency escalation require an approved human decision and a documented source trail.
- Missing, stale, or failed feeds must be displayed as unavailable, never as zero activity.
- Every operational event must retain source, timestamp, location, actor, model/version where applicable, and an audit reference.

## 2. Event lifecycle
1. **Detected** — provider observation is ingested with original provider attributes and stable source identifier.
2. **Quality screened** — validate coordinates, timestamp, product/sensor, source freshness, duplicates and AOI membership.
3. **Triaged** — an authorized operator reviews context; satellite confidence is retained as provider metadata, not treated as probability of a fire.
4. **Field dispatched** — supervisor assigns a field verification task using an approved workflow.
5. **Verified** — officer records outcome, timestamp, GPS accuracy, notes and evidence reference.
6. **Resolved** — supervisor records closure or follow-up. Preserve the original observation and verification history.

## 3. Event audit ledger
- Operational state transitions should append a row to `kg_event_audit` from a trusted server-side workflow.
- Each event records entity type/id, event type, actor where known, timestamp, correlation ID where available, source system, reason, and non-sensitive metadata.
- The ledger is append-only at the database trigger layer; ordinary clients have no table access.
- Do not store credentials, access tokens, private evidence bytes, or unnecessary personal data in event metadata.
- Audit rows are evidence of recorded application events, not proof that a field action occurred unless supported by verification evidence.

## 4. Candidate-event persistence transaction
- Migration `20261214000000_transactional_event_persistence.sql` adds the service-role-only `kg_persist_candidate_fire_event` RPC.
- The transaction serializes the deterministic event key, creates the candidate once, validates source hotspot IDs, prevents conflicting active membership, writes membership rows, checks final membership count, and appends an audit record.
- Replays with the same event key and same membership are no-ops. Incompatible event-key reuse or membership conflicts abort the whole transaction.
- The RPC accepts only `event_status=candidate`; it never changes verification outcomes or sends alerts.
- The RPC is a repository artifact until the migration is applied and database-level integration tests pass in the dedicated project.

## 5. Data-quality gates
A feed must not be promoted to validated until API authentication, schema, coordinate order, UTC timestamps, deduplication, freshness, approved AOI coverage, rejected-row accounting, and human sample review have all passed and been recorded.

## 6. Model governance
Before operational use, freeze and version the data snapshot; define prediction unit, spatial resolution, forecast horizon and target event; prevent temporal and spatial leakage; compare transparent baselines; report discrimination, calibration, precision-recall, false-alarm rate, missed-event rate, lead time and uncertainty; evaluate relevant geography and seasons; record model version, feature definitions, windows, metrics and limitations. Do not publish numerical risk scores until independent evaluation and operational review are complete.

## 7. Alert governance
- Alerts begin as drafts.
- A named authorized approver reviews evidence, freshness, location and intended audience.
- Keep an immutable record of who approved, when, what evidence was used and what was sent.
- Never trigger an emergency alert solely from a single unverified satellite detection.
- Define thresholds only after local calibration, stakeholder review and false-alarm cost assessment.
- Provide correction, cancellation and post-incident review procedures.

## 8. Service health and incident response
Classify technical states separately: healthy (recent successful check and quality checks pass), degraded (reachable but stale/partial/warnings), unavailable (failed check or missing required configuration), and not_configured (no operational integration). On failure preserve audit, stop dependent model updates, show last success, notify via an approved channel, and document recovery.

## 9. Current release caveats
- Database migrations, including the append-only event audit ledger, are repository artifacts until applied and verified in the dedicated Supabase project.
- NASA FIRMS ingestion remains inactive until secrets, role provisioning, deployment and real-response tests are complete.
- Source registry seed rows are planned, not connected.
- No pilot AOI boundary is active until an authoritative GIS polygon and metadata are approved.
- Browser-local report mode is not a secure field-reporting backend.
