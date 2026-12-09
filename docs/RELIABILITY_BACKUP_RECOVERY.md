# Reliability, Backup and Recovery Plan

## Service state contract
Every external data source must expose one of four states:
- `not_configured`: integration has not been configured.
- `healthy`: recent successful request and required quality checks pass.
- `degraded`: source responds but is stale, partial, or quality checks warn.
- `unavailable`: request/authentication fails or the source cannot be used.

A missing feed must never be shown as zero detections. Show last successful timestamp, last attempt, provider, and reason category without exposing credentials.

## Data durability
- Treat raw provider attributes and ingestion audit as evidence; do not overwrite them with derived summaries.
- Use idempotent ingestion keys and retain provider product/version and acquisition timestamp.
- Preserve field verification as separate evidence records.
- Store derived risk outputs with model version, input snapshot, run timestamp and validation state.
- Keep evidence objects in private storage with least-privilege access and retention rules approved by the data owner.

## Backup policy to configure
The project owner must select a recovery point objective (RPO) and recovery time objective (RTO) based on operational needs and Supabase plan capabilities. Do not assume point-in-time recovery or automated backup retention is available on the current plan.
- Schedule database backups/exports appropriate to the selected plan.
- Keep encrypted exports in a separate controlled location.
- Include schema/migration version and export timestamp in each backup manifest.
- Never store service-role keys or MAP_KEY in backup manifests.
- Restrict backup access and record restore activity.

## Restore drill
1. Restore into a separate non-production project.
2. Apply/verify migration history.
3. Compare row counts and key constraints for core tables.
4. Check spatial indexes, triggers, RLS and role assignments.
5. Validate a sample of hotspot provenance and verification history.
6. Run source-quality checks and a controlled test ingestion.
7. Record restore duration, data gap, failures and corrective actions.

## Release and rollback
- Deploy schema changes before application code that depends on them.
- Use additive migrations where practical.
- Review destructive changes manually and take a verified backup first.
- Keep previous portal release and function source available for rollback.
- Do not automatically reverse migrations that could destroy evidence.
- After deployment, verify database connectivity, ingestion audit, data freshness and UI state.

## Service objectives to measure before setting targets
Measure portal availability, API success rate, ingestion completion latency, freshness lag, quality-check pass rate, verification turnaround, alert approval delay and restore duration. Establish numerical SLOs only after a representative operating period and stakeholder agreement.
