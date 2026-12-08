# Karhutla Guardian — Landscape Intelligence Portal

Premium responsive web experience for the Karhutla Guardian pilot concept in Balai Gadang–Sungai Bangek, Padang.

## Experience
- Dark forest visual system, responsive command-center landing hero, mobile-first navigation.
- Command center with keyboard command palette (`Ctrl/⌘ + K`), local status bar, GIS workspace, Hotspot Intelligence, Fire Risk Analytics, Field Verification, field reports, data readiness, and official source references.
- GIS workspace supports OpenStreetMap and Esri imagery basemaps, browser geolocation, coordinate readout, and local GeoJSON import (15 MB limit) with feature popups and zoom-to-layer. Imported files are processed in-browser only; they are not uploaded or persisted.
- PWA manifest, custom SVG app identity, versioned service-worker shell cache.
- Field-report prototype with optional browser GPS, local-only storage, and JSON export.

## Current implementation truth
- Static GitHub Pages website; no production API or Supabase connection.
- No live hotspot feed, current weather feed, validated risk score, sensor telemetry, CCTV, or push alert.
- Map opens with a generic Padang orientation marker, not a verified pilot boundary or incident location. Users may switch basemaps and temporarily inspect their own GeoJSON layers; imported layers are session-only, must use WGS84 coordinates, and are not authoritative until independently checked.
- Field reports are stored in the current browser only and do not sync to a server.
- Verification form is intentionally disabled until authenticated field-officer roles and backend audit controls are deployed.
- Fire-risk panel is a data/model readiness view; it does not fabricate risk scores.
- External Leaflet and map tiles require connectivity. Service worker caches only the app shell; it does not make third-party tiles or external feeds available offline.

## Production roadmap
1. Provision a dedicated Supabase project; review migrations and RLS policies before use.
2. Configure authenticated officer roles, private evidence storage, and server-side verification transactions.
3. Add NASA FIRMS MAP_KEY as a server secret; never put it in client code or APK.
4. Implement official data ingestion, provenance, deduplication, freshness and quality logs.
5. Prepare versioned weather, land-cover, DEM/slope and hotspot-history features.
6. Train and validate a documented risk model using verified historical events; publish scores only with model version, input freshness, and uncertainty.
7. Conduct security, accessibility, mobile performance, and field usability testing.

## Files
- `index.html`: portal UI
- `manifest.webmanifest`: PWA metadata
- `icon.svg`: app icon
- `sw.js`: app-shell cache
- `../backend/supabase_schema.sql`: base schema
- `../backend/migrations/002_hotspot_risk_verification.sql`: intelligence and verification schema
- `../backend/DATA_PIPELINE.md`: ingestion rules
- `../docs/INTELLIGENCE_MODULES.md`: module specification

## Deployment
The portal is served from `/portal/` when GitHub Pages deploys the repository root. Keep the root `index.html` intact; the portal is deliberately maintained as a separate path.

## Operational safety
A satellite hotspot is a thermal anomaly detection, not a confirmed fire. Human field verification and authorized approval are required before an incident is marked verified or a public warning is issued. Do not use this prototype as an emergency dispatch system.
