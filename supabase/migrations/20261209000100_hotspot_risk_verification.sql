-- Karhutla Guardian migration 002: intelligence inputs and auditable field verification.
create table if not exists public.weather_observations (
 id uuid primary key default gen_random_uuid(), source_name text not null, observed_at timestamptz not null,
 latitude double precision, longitude double precision, area_name text, rainfall_mm numeric, temperature_c numeric,
 relative_humidity_pct numeric check(relative_humidity_pct is null or relative_humidity_pct between 0 and 100),
 wind_speed_ms numeric, wind_direction_deg numeric check(wind_direction_deg is null or wind_direction_deg between 0 and 360),
 drought_index numeric, raw_attributes jsonb not null default '{}'::jsonb, imported_at timestamptz not null default now(),
 data_quality text not null default 'unreviewed' check(data_quality in ('unreviewed','accepted','rejected'))
);
create index if not exists idx_weather_time_area on public.weather_observations(observed_at desc,area_name);
create table if not exists public.landcover_observations (
 id uuid primary key default gen_random_uuid(), source_name text not null, source_version text, observed_at date,
 latitude double precision not null check(latitude between -90 and 90), longitude double precision not null check(longitude between -180 and 180),
 class_code text not null, class_label text, resolution_m numeric, raw_attributes jsonb not null default '{}'::jsonb,
 imported_at timestamptz not null default now()
);
create index if not exists idx_landcover_location on public.landcover_observations(latitude,longitude);
create table if not exists public.terrain_slope_observations (
 id uuid primary key default gen_random_uuid(), source_name text not null, source_version text, observed_at date,
 latitude double precision not null check(latitude between -90 and 90), longitude double precision not null check(longitude between -180 and 180),
 elevation_m numeric, slope_degrees numeric check(slope_degrees is null or slope_degrees between 0 and 90),
 aspect_degrees numeric check(aspect_degrees is null or aspect_degrees between 0 and 360), resolution_m numeric,
 raw_attributes jsonb not null default '{}'::jsonb, imported_at timestamptz not null default now()
);
create index if not exists idx_slope_location on public.terrain_slope_observations(latitude,longitude);
create table if not exists public.risk_model_runs (
 id uuid primary key default gen_random_uuid(), model_name text not null, model_version text not null,
 run_at timestamptz not null default now(), area_name text not null, period_start timestamptz, period_end timestamptz,
 weather_window_hours integer, hotspot_lookback_days integer, input_summary jsonb not null default '{}'::jsonb,
 feature_sources jsonb not null default '{}'::jsonb, output_summary jsonb not null default '{}'::jsonb,
 validation_status text not null default 'development' check(validation_status in ('development','validated','retired')),
 created_by uuid references auth.users(id) on delete set null
);
alter table public.fire_risk_assessments add column if not exists model_run_id uuid references public.risk_model_runs(id) on delete set null;
create index if not exists idx_risk_model_runs_area_time on public.risk_model_runs(area_name,run_at desc);
create table if not exists public.kg_user_roles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role_name text not null check(role_name in ('field_officer','supervisor','admin')),
 assigned_at timestamptz not null default now(), assigned_by uuid references auth.users(id) on delete set null
);
create table if not exists public.field_verifications (
 id uuid primary key default gen_random_uuid(), hotspot_id uuid references public.hotspot_data(id) on delete restrict,
 incident_report_id uuid references public.incident_reports(id) on delete restrict,
 officer_id uuid not null references auth.users(id) on delete restrict,
 outcome text not null check(outcome in ('confirmed_fire','not_fire','inconclusive')),
 verified_at timestamptz not null default now(), notes text not null, evidence_paths text[] not null default '{}',
 latitude double precision check(latitude is null or latitude between -90 and 90),
 longitude double precision check(longitude is null or longitude between -180 and 180), location_accuracy_m numeric,
 created_at timestamptz not null default now(),
 constraint field_verification_target_check check((hotspot_id is not null and incident_report_id is null) or (hotspot_id is null and incident_report_id is not null))
);
create index if not exists idx_field_verifications_hotspot on public.field_verifications(hotspot_id,verified_at desc);
create index if not exists idx_field_verifications_incident on public.field_verifications(incident_report_id,verified_at desc);
alter table public.weather_observations enable row level security;
alter table public.landcover_observations enable row level security;
alter table public.terrain_slope_observations enable row level security;
alter table public.risk_model_runs enable row level security;
alter table public.kg_user_roles enable row level security;
alter table public.field_verifications enable row level security;
drop policy if exists "kg officers read own role" on public.kg_user_roles;
create policy "kg officers read own role" on public.kg_user_roles for select to authenticated using(user_id=auth.uid());
drop policy if exists "kg officers read verification records" on public.field_verifications;
create policy "kg officers read verification records" on public.field_verifications for select to authenticated using(
 exists(select 1 from public.kg_user_roles r where r.user_id=auth.uid() and r.role_name in ('field_officer','supervisor','admin'))
);
drop policy if exists "kg field officers submit verification" on public.field_verifications;
create policy "kg field officers submit verification" on public.field_verifications for insert to authenticated with check(
 officer_id=auth.uid() and exists(select 1 from public.kg_user_roles r where r.user_id=auth.uid() and r.role_name in ('field_officer','supervisor','admin'))
);
-- Roles are provisioned only by trusted administrators; no client role self-assignment.
-- Satellite detections remain unverified until a reviewed workflow records field evidence.
