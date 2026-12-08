# Quality Gates and Release Checklist

## What CI checks

The GitHub Actions workflow `.github/workflows/quality.yml` runs on pushes to the main/feature/chore branches, pull requests to main, and manual dispatch.

- Validates the portal manifest JSON and required PWA assets.
- Parses every inline JavaScript block in `portal/index.html` and checks `portal/sw.js` syntax.
- Checks that the portal keeps its prototype / verification caveats visible.
- Fails if server-only credential assignments are introduced into public portal assets.
- Checks that the core operational tables have row-level security enabled.
- Runs Deno's type checker on the NASA FIRMS Edge Function.

These are static quality gates, not an end-to-end production certification. They do not prove that Supabase, NASA FIRMS, GitHub Pages, map tiles, email, sensors, or field workflows are live.

## PWA cache behavior

The service worker uses a versioned cache. Navigations are network-first with an offline shell fallback; same-origin static assets use cache-first with background refresh. API, REST, and JSON responses are excluded from caching. External Leaflet and basemap services still require internet access.

When changing the precached shell assets, update the cache version in `portal/sw.js`. Users may need to close/reopen the installed PWA once for the new service worker to activate.

## Release checklist

- [ ] CI passes on the exact commit intended for release.
- [ ] GitHub Pages source and published URL are confirmed in repository Settings.
- [ ] Dedicated Supabase project is confirmed; never reuse the unrelated game project.
- [ ] Base schema and migrations are reviewed and applied in order.
- [ ] RLS positive and negative tests are completed for every role.
- [ ] Service-role key and NASA FIRMS MAP_KEY exist only as server-side secrets.
- [ ] FIRMS bounding box is derived from an approved GIS boundary, not guessed from a place name.
- [ ] NASA ingestion is tested with a narrow area and one-day window; counts are reconciled with the provider.
- [ ] Hotspots remain unverified until an authorized officer records a field check.
- [ ] Public alerts require supervisor/authority approval and an incident-response SOP.
- [ ] Mobile, accessibility, offline shell, backup, monitoring, and incident-response tests are completed.

## Not yet production-ready

No live hotspot feed, weather feed, validated fire-risk score, device telemetry, CCTV, push notification, or field-report synchronization should be represented as active until independently deployed and tested. The static portal is not an emergency dispatch channel.
