-- Karhutla Guardian migration 005: provenance registry and quality observability.
create table if not exists public.kg_data_sources (
 id uuid primary key default gen_random_uuid(),
 source_code text not null unique,
 provider_name text not null,
 product_name text not null,
 endpoint_url text,
 documentation_url text,
 license_note text,
 expected_refresh_minutes integer check(expected_refresh_minutes is null or expected_refresh_minutes > 0),
 connection_status text not null default 'planned'
   check(connection_status in ('planned','configured','connected','validated','paused')),
 last_success_at timestamptz,
 last_attempt_at timestamptz,
 last_error_code text,
 last_error_at timestamptz,
 source_metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists idx_kg_data_sources_status on public.kg_data_sources(connection_status,source_code);
alter table public.kg_data_sources enable row level security;

create table if not exists public.kg_data_quality_checks (
 id uuid primary key default gen_random_uuid(),
 source_code text not null references public.kg_data_sources(source_code) on update cascade on delete restrict,
 dataset_name text not null,
 checked_at timestamptz not null default now(),
 check_name text not null,
 check_status text not null check(check_status in ('pass','warning','fail','not_run')),
 records_examined integer not null default 0 check(records_examined>=0),
 records_flagged integer not null default 0 check(records_flagged>=0),
 threshold_definition jsonb not null default '{}'::jsonb,
 result_summary jsonb not null default '{}'::jsonb,
 execution_version text,
 created_by uuid references auth.users(id) on delete set null
);
create index if not exists idx_kg_quality_source_time on public.kg_data_quality_checks(source_code,checked_at desc);
create index if not exists idx_kg_quality_status_time on public.kg_data_quality_checks(check_status,checked_at desc);
alter table public.kg_data_quality_checks enable row level security;

create or replace function public.kg_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
 new.updated_at := now();
 return new;
end;
$$;
drop trigger if exists trg_kg_data_sources_updated_at on public.kg_data_sources;
create trigger trg_kg_data_sources_updated_at before update on public.kg_data_sources
for each row execute function public.kg_touch_updated_at();

-- Registry entries describe intended sources; they do not claim that feeds are connected.
insert into public.kg_data_sources
(source_code,provider_name,product_name,endpoint_url,documentation_url,license_note,expected_refresh_minutes,connection_status,source_metadata)
values
('NASA_FIRMS_VIIRS_NOAA20_NRT','NASA FIRMS','VIIRS NOAA-20 Near Real-Time',
 'https://firms.modaps.eosdis.nasa.gov/api/area',
 'https://firms.modaps.eosdis.nasa.gov/api/area',
 'Review current NASA FIRMS terms and attribution requirements before operational redistribution.',
 60,'planned','{"data_role":"satellite_detection","verification_required":true}'::jsonb),
('BMKG_WEATHER','BMKG','Weather observations',
 'https://data.bmkg.go.id/',
 'https://data.bmkg.go.id/',
 'Use official BMKG data terms and preserve station/product provenance.',
 180,'planned','{"data_role":"weather_context","operational_feed_configured":false}'::jsonb),
('ESA_WORLDCOVER','European Space Agency','WorldCover land cover',
 'https://esa-worldcover.org/',
 'https://esa-worldcover.org/',
 'Preserve product version, resolution, attribution and licensing metadata.',
 null,'planned','{"data_role":"land_cover_context","operational_feed_configured":false}'::jsonb)
on conflict(source_code) do nothing;

-- Server-only operational metadata; no client policies are created.
-- Connection status may only be advanced after an authenticated integration test.
