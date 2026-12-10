# NASA FIRMS ingestion — controlled server workflow

## Current state
This repository now contains an Edge Function scaffold and an audit-table migration. They are **not deployed or connected** to a live Supabase project. No NASA key or Supabase credentials are stored in Git.

## Official NASA FIRMS contract
- Area endpoint: `/api/area/csv/[MAP_KEY]/[SOURCE]/[west,south,east,north]/[DAY_RANGE]`.
- Bounding-box order is west, south, east, north.
- Day range is 1–5 days per request.
- Supported sources are listed in the official API page; the function allowlists VIIRS NRT/standard and MODIS NRT/standard products.
- MAP_KEY is required. NASA's current Area API page states 5,000 transactions per 10-minute interval; larger requests may consume multiple transactions. Use a conservative schedule and inspect the official status endpoint.
- Official references: https://firms.modaps.eosdis.nasa.gov/api/area and https://firms.modaps.eosdis.nasa.gov/content/academy/data_api/firms_api_use.html

## Function
Path: `supabase/functions/ingest-firms/index.ts`

Required secrets (set only in the dedicated Supabase project):
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `FIRMS_MAP_KEY`

Optional environment:
- `KG_FIRMS_BBOX`: explicit bounding box, W,S,E,N. Do not assume the pilot boundary from a city label; set this only after GIS boundary confirmation.
- `KG_FIRMS_SOURCE`: default `VIIRS_NOAA20_NRT`.
- `KG_FIRMS_DAY_RANGE`: default `1`, maximum `5`.
- `KG_ALLOWED_ORIGIN`: restrict browser origin; default GitHub Pages origin.

The function requires a valid Supabase access token and an existing `kg_user_roles` row with `role_name='admin'`. It records an ingestion run, requests NASA CSV, validates coordinate/time fields, creates a deterministic SHA-256 fingerprint, and upserts into `public.hotspot_data`. Detections always enter with `verification_status='unverified'`.

## Apply / deploy only after review
1. Create a dedicated Supabase project for Karhutla Guardian. Do not reuse the unrelated game project.
2. Review and apply `backend/supabase_schema.sql`, then migrations 002 and 003 in order.
3. Review the function and deploy it to the dedicated project.
4. Set the secrets above. Configure a verified study bounding box and permitted source.
5. Assign an admin role through a trusted administrator process; never allow public role self-assignment.
6. Test with a narrow bounding box and 1 day. Compare counts and sample metadata with NASA FIRMS web map/download.
7. Only then add a scheduled trigger and a read-only, freshness-aware portal view.

## Safeguards / known limitations
- The function is an ingestion scaffold; no live feed is active until deployed with secrets.
- It does not send public alerts or verify fires.
- It does not perform spatial clustering or merge nearby detections.
- It stores raw source attributes in metadata and preserves provider confidence as text.
- Audit rows have RLS enabled and no client policies. Service role access is server-only.
- The fingerprint is deterministic from source, sensor, acquisition timestamp, rounded coordinates, and product version. It is an ingestion idempotency key, not an authoritative NASA record ID.
- Confirm source licensing, NASA endpoint response fields, data latency, and local operational SOP before production use.

## Security hardening added (repository commit 8cdcc2b)
- Enforces the configured browser origin when an Origin header is present; CORS is an additional browser boundary, not a replacement for bearer-token and admin-role authorization.
- Requires JSON POST requests and returns no-store / nosniff response headers.
- Adds a 25-second upstream request timeout and a 10 MB NASA CSV response ceiling.
- Validates CSV headers, quoted-field closure, real calendar dates, and HHMM time ranges before ingestion.
- Marks a run `partial` when some provider rows are rejected; records rejected-row counts in audit metadata.
- Keeps all satellite detections `unverified`; no automated alert is issued.
- These are source-level safeguards only. The Edge Function has not yet been deployed or integration-tested against a dedicated Supabase project and live NASA credentials.


## Operational semantics clarified (10 December 2026)
- The API response reports `records_submitted_to_upsert`: the number of validated rows sent to Postgres upsert batches. It is **not** a database-confirmed count of newly inserted versus updated rows; the legacy audit column `records_upserted` currently stores this submitted-row count for compatibility.
- Provider/database exception details remain in the restricted ingestion audit record for administrator diagnosis. The public function response returns a generic failure message and does not echo internal error strings.
- These source changes still require deployment and integration tests before they affect the hosted service.
