# Geospatial Intelligence — Karhutla Guardian

## Spatial database layer
Migration `20261209000300_spatial_intelligence.sql` adds PostGIS in the dedicated `extensions` schema, spatial geography points, GiST indexes, coordinate-sync triggers, and a registry for authoritative Areas of Interest (AOI).

The migration does not create a pilot boundary. `kg_areas_of_interest` starts empty; boundaries must be supplied from an authoritative GIS source, with source name/version/date recorded before an AOI is activated.

## Coordinate contract
- Source coordinates remain in decimal degrees (WGS84 / EPSG:4326).
- Point construction uses longitude as X and latitude as Y.
- `geog` is a geography(Point,4326) field for distance-aware spatial queries.
- GiST indexes support scalable spatial filtering.
- Original source fields and provenance remain intact.

## Operational data states
1. Satellite detection: `hotspot_data.verification_status = unverified`.
2. Field evidence: append-only `field_verifications` record with officer, time, outcome, GPS and evidence paths.
3. Reviewed outcome: only a trusted workflow may update the hotspot's verification status.
4. Risk assessment: must reference a model run, version, input provenance and validation status. A score is not a confirmed fire.

## Deployment gate
- Apply migrations in timestamp order on the dedicated Karhutla Guardian project only.
- Confirm PostGIS is installed in schema `extensions`.
- Verify the five geography triggers and GiST indexes.
- Test coordinate order using a known, non-sensitive test point in a non-production environment.
- Do not activate an AOI until an authoritative polygon and metadata are provided.
- Keep RLS deny-by-default until explicit user-role policies are reviewed.
- No NASA data ingestion is active until Edge Function secrets, admin role provisioning and live API tests are complete.
