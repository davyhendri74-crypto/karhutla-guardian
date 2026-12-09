# Security Threat Model — Karhutla Guardian

## Scope and trust boundaries
Assets include NASA FIRMS credentials, Supabase service-role credentials, user identities and roles, field evidence references, hotspot records, AOI boundaries, risk-model artifacts, and alert approvals.

Trust boundaries:
1. Public static portal (untrusted browser, public network).
2. Authenticated operator session.
3. Supabase database with row-level security.
4. Edge Functions with server-only secrets.
5. External providers (NASA FIRMS, BMKG, satellite/land-cover products).
6. Field devices and user-submitted evidence.

## Primary threats and required controls
| Threat | Required control |
|---|---|
| Secret leakage in browser or repository | Server-side secret storage, repository secret scanning, key rotation procedure |
| Unauthorized role escalation | No client role self-assignment; trusted provisioning; least privilege |
| Forged or replayed ingestion requests | JWT validation, admin role check, bounded request parameters, audit run ID |
| Malicious or malformed provider response | Timeout, response-size limit, schema/coordinate/time validation, safe error handling |
| Duplicate or conflicting detections | Deterministic idempotency key, provenance retention, reconciliation |
| False public fire alarm | Human approval, unverified default, evidence and audit trail |
| Compromised field account | Short-lived sessions, role revocation, device/account offboarding, review evidence access |
| Data loss or accidental destructive migration | Backup before release, migration review, restore drills, no unreviewed destructive SQL |
| Stale feed interpreted as no fire | Explicit freshness state; unavailable is never represented as zero detections |\n| Operational history altered after the fact | Append-only event audit table, mutation-rejecting trigger, restricted server-side writes |
| Malicious uploaded GIS file | File-size limits, local-only processing until reviewed, GeoJSON validation, no automatic trust of attributes |

## Security invariants
- Service-role and NASA MAP_KEY secrets never appear in client code, HTML, logs, screenshots, or Git history.
- Public clients cannot assign roles or write operational verification outcomes.\n- Event audit history is append-only; metadata must not contain secrets or private evidence payloads.
- Satellite detections remain unverified until a controlled review process records evidence.
- Alert sending requires an authenticated approver and immutable audit reference.
- No single provider observation alone triggers an emergency notification.
- Every source status and risk output must disclose its last successful update and validation state.
- Least privilege applies to GitHub, Supabase, field accounts and deployment credentials.

## Release checklist
- Review RLS on every table and every policy.
- Verify Edge Function JWT and admin authorization with both allowed and denied accounts.
- Verify CORS allowlist, OPTIONS behavior and non-browser bearer-token access.
- Verify secret absence from built portal assets and repository history.
- Test malformed CSV, oversized response, timeout, invalid coordinates and repeated ingestion.
- Test role revocation and audit preservation.
- Verify backup restore in a non-production project.
- Record test evidence, commit SHA, reviewer and release date.

## Incident response
1. Contain: revoke affected user/session/key and pause ingestion/alerts if needed.
2. Preserve: keep relevant audit records and provider request metadata without exposing secrets.
3. Assess: identify affected data, users, time window and downstream outputs.
4. Recover: rotate secrets, restore trusted configuration, reconcile ingestion and re-run quality checks.
5. Communicate: notify authorized stakeholders through approved channels.
6. Learn: document root cause, corrective action, owner and due date.

## Current known limitations
This is a threat model and control plan, not a security certification. Supabase migrations and Edge Function deployment remain unverified until tested against the dedicated project. No production penetration test or backup restore drill has been performed.
