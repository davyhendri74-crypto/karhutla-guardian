-- KARHUTLA GUARDIAN — schema awal
-- Jalankan HANYA pada proyek Supabase khusus Karhutla Guardian.
-- Jangan jalankan pada game-kebanksentralan-2026.
create extension if not exists pgcrypto;
create table if not exists public.incident_reports (
 id uuid primary key default gen_random_uuid(), category text not null, description text not null, location_text text,
 latitude double precision check(latitude is null or latitude between -90 and 90),
 longitude double precision check(longitude is null or longitude between -180 and 180),
 observed_at timestamptz, reported_at timestamptz not null default now(),
 reporter_id uuid references auth.users(id) on delete set null,
 verification_status text not null default 'pending' check(verification_status in ('pending','verified','rejected')),
 data_source text not null default 'field_report' check(data_source in ('field_report','simulation','imported'))
);
create table if not exists public.hotspot_data (
 id uuid primary key default gen_random_uuid(), source_name text not null, source_record_id text, detected_at timestamptz not null,
 latitude double precision not null check(latitude between -90 and 90), longitude double precision not null check(longitude between -180 and 180),
 confidence text, satellite_name text, metadata jsonb not null default '{}'::jsonb,
 verification_status text not null default 'unverified' check(verification_status in ('unverified','verified','false_positive')),
 imported_at timestamptz not null default now(), unique(source_name,source_record_id)
);
create table if not exists public.fire_risk_assessments (
 id uuid primary key default gen_random_uuid(), assessed_at timestamptz not null default now(), area_name text not null,
 latitude double precision, longitude double precision, risk_score numeric check(risk_score is null or risk_score between 0 and 100),
 risk_level text check(risk_level is null or risk_level in ('low','moderate','high','very_high','extreme')),
 method_name text, input_data jsonb not null default '{}'::jsonb,
 data_source text not null default 'not_assessed' check(data_source in ('observed','external','simulation','not_assessed')),
 verified boolean not null default false, created_by uuid references auth.users(id) on delete set null
);
create table if not exists public.water_monitoring (
 id uuid primary key default gen_random_uuid(), measured_at timestamptz not null, station_name text not null,
 latitude double precision, longitude double precision, ph numeric, turbidity_ntu numeric, water_level_cm numeric,
 water_temperature_c numeric, device_id text,
 data_source text not null default 'sensor_pending' check(data_source in ('sensor','manual','simulation','sensor_pending')),
 quality_status text not null default 'unverified' check(quality_status in ('unverified','valid','flagged'))
);
create table if not exists public.device_telemetry (
 id uuid primary key default gen_random_uuid(), device_id text not null, recorded_at timestamptz not null default now(),
 battery_voltage numeric, battery_percent numeric check(battery_percent is null or battery_percent between 0 and 100),
 solar_power_w numeric, connectivity_status text, device_health text,
 data_source text not null default 'device_pending' check(data_source in ('device','manual','simulation','device_pending'))
);
create table if not exists public.alert_notifications (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 alert_level text not null check(alert_level in ('information','caution','warning','emergency')),
 title text not null, message text not null,
 related_incident_id uuid references public.incident_reports(id) on delete set null,
 related_assessment_id uuid references public.fire_risk_assessments(id) on delete set null,
 area_name text, status text not null default 'draft' check(status in ('draft','approved','sent','cancelled')),
 approved_by uuid references auth.users(id) on delete set null, sent_at timestamptz,
 data_source text not null default 'manual' check(data_source in ('manual','rule_based','simulation'))
);
create index if not exists idx_incident_reported on public.incident_reports(reported_at desc);
create index if not exists idx_hotspot_detected on public.hotspot_data(detected_at desc);
create index if not exists idx_risk_assessed on public.fire_risk_assessments(assessed_at desc);
create index if not exists idx_water_measured on public.water_monitoring(measured_at desc);
create index if not exists idx_telemetry_recorded on public.device_telemetry(recorded_at desc);
create index if not exists idx_alert_created on public.alert_notifications(created_at desc);
alter table public.incident_reports enable row level security;
alter table public.hotspot_data enable row level security;
alter table public.fire_risk_assessments enable row level security;
alter table public.water_monitoring enable row level security;
alter table public.device_telemetry enable row level security;
alter table public.alert_notifications enable row level security;
-- Belum ada policy: akses klien tetap tertutup sampai role/auth dan kebijakan disiapkan.
