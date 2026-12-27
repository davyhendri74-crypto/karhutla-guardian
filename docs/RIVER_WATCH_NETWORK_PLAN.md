# River Watch Network — Balai Gadang / Sungai Bangek

**Project:** Karhutla Guardian · River Watch Intelligence  
**Status:** Field-planning baseline; not an activated sensor network  
**Last reviewed:** 2026-12-27

## 1. Purpose

Establish a staged river-observation network to record relative water level, field evidence, GPS position, observation time, and later sensor telemetry. The initial phase uses manual readings from a natural rock gauge. Radar water-level sensing is a later upgrade.

## 2. Candidate stations

| Station ID | Candidate location | Current location evidence | Initial role | Activation status |
|---|---|---|---|---|
| RW-SB-001 | Sungai Bangek bridge / large stable boulder | GPS supplied: **-0.813661, 100.366929**; Plus Code **59P8+GQM, Balai Gadang, Kota Padang** | First manual natural-rock gauge; later radar pilot candidate | Candidate; field photo and QR/location record still required |
| RW-SB-002 | Confluence of Batang Kandis and Batang Sako | No verified coordinate supplied | Observe combined flow downstream of the confluence | Candidate only; GPS and stable gauge surface required |
| RW-SB-003 | Upstream Lubuak Ngalauan | Approximate coordinate supplied: **-0.796944, 100.374444**; not field-verified | Observe upstream condition from protected-forest catchment | Candidate only; confirm exact river reach, access, and gauge surface |

Do not activate RW-SB-002 or RW-SB-003 as operational stations until their exact coordinates, site photos, safe access, and physical reference surfaces are checked in the field. RW-SB-001 also remains a candidate until its physical site and QR record are matched.

## 3. Field method — natural rock gauge

1. Select a stable, exposed rock face that remains visible during ordinary flow and is not in an active scour or sediment-deposition zone.
2. Clean and mark a clear centimetre scale on the rock. Photograph the scale with a readable reference.
3. Record the observed waterline and the time of observation. Record the reading as a **relative staff-gauge reading** until a fixed zero/reference has been formally established.
4. Do not convert the previously reported 1 m water depth at the boulder base into a permanent datum or absolute elevation. It is a field observation at that time only.
5. Repeat readings from the same viewing position and document any changes to the rock, paint, or reference mark.

## 4. Observation record

Minimum manual observation fields:

- station/location ID;
- water-level reading in cm and the stated reference method;
- observed time (WIB) and recorder;
- GPS latitude/longitude and GPS accuracy;
- site/gauge photo;
- notes on rainfall, flow appearance, obstruction, and site condition;
- status only when calibrated station thresholds exist.

A water-level reading in cm is not river discharge in m³/s. Discharge estimation requires a suitable cross-section, velocity observations, and a locally established rating relationship.

## 5. Staged implementation

### Stage A — field validation
- Visit RW-SB-001, photograph the boulder and bridge context, and capture fresh GPS.
- Survey RW-SB-002 at a stable point slightly downstream of the confluence, not on an unstable sediment bar.
- Verify the exact RW-SB-003 reach and whether a durable natural gauge surface exists.
- Assign QR codes only after the physical site and database location record are matched.

### Stage B — manual monitoring
- Enable only field-verified locations.
- Record manual readings with photo, GPS, time, and observer.
- Keep warning/danger thresholds unset until a local reference and operational criteria are agreed and calibrated.

### Stage C — telemetry pilot at the selected site
- Non-contact radar level sensor, ESP32, 4G LTE, solar panel and battery.
- Target sampling interval: 5 minutes, subject to field power and connectivity tests.
- Store device identity, timestamp, water-level reading, battery/health, signal status, and sensor-quality flags.
- Retain offline readings and synchronize when connectivity returns.
- Keep human review and sensor/manual comparison before operational alerts.

### Stage D — network integration
- Display station freshness, last observation time, and measurement only when a real record exists.
- Distinguish current, delayed, and unavailable data.
- Add spatial relationships and upstream/downstream interpretation only after field verification; do not infer flow order solely from the proposed station IDs.

## 6. Data integrity and safety

- Never fabricate water levels, sensor uptime, hotspot detections, or station status.
- Do not expose Supabase service-role credentials in browser code, GitHub, QR payloads, or device firmware.
- Keep the `ingest-firms` Edge Function setting `verify_jwt = true`.
- Public views should expose only approved, minimal read-only status fields; raw observations and field reports remain protected by their existing access policies.
- A station with no verified site or no valid observations must be shown as pending/unavailable, not as normal.

## 7. Next field evidence needed

1. RW-SB-001: fresh GPS, overview photo, gauge-face photo, and safe observer standing position.
2. RW-SB-002: GPS at the selected stable boulder downstream of the confluence, plus upstream/downstream photos.
3. RW-SB-003: GPS at the actual upstream reach, photo of candidate gauge surface, and access notes.

This document is a planning and field-validation record. It does not itself create database stations, enable public reporting, calibrate thresholds, or claim that sensors are installed.
