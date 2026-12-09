-- Karhutla Guardian migration 004: production-grade geospatial foundation.
-- PostGIS is installed in the dedicated extensions schema (never public).
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- Store spatial points alongside source coordinates; triggers keep them synchronized.
alter table public.hotspot_data add column if not exists geog extensions.geography(Point,4326);
alter table public.incident_reports add column if not exists geog extensions.geography(Point,4326);
alter table public.fire_risk_assessments add column if not exists geog extensions.geography(Point,4326);
alter table public.weather_observations add column if not exists geog extensions.geography(Point,4326);
alter table public.field_verifications add column if not exists geog extensions.geography(Point,4326);

create or replace function public.kg_sync_geog_point()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.latitude is null or new.longitude is null then
    new.geog := null;
  else
    new.geog := extensions.st_setsrid(
      extensions.st_makepoint(new.longitude, new.latitude), 4326
    )::extensions.geography;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_hotspot_sync_geog on public.hotspot_data;
create trigger trg_hotspot_sync_geog before insert or update of latitude,longitude
on public.hotspot_data for each row execute function public.kg_sync_geog_point();
drop trigger if exists trg_incident_sync_geog on public.incident_reports;
create trigger trg_incident_sync_geog before insert or update of latitude,longitude
on public.incident_reports for each row execute function public.kg_sync_geog_point();
drop trigger if exists trg_risk_sync_geog on public.fire_risk_assessments;
create trigger trg_risk_sync_geog before insert or update of latitude,longitude
on public.fire_risk_assessments for each row execute function public.kg_sync_geog_point();
drop trigger if exists trg_weather_sync_geog on public.weather_observations;
create trigger trg_weather_sync_geog before insert or update of latitude,longitude
on public.weather_observations for each row execute function public.kg_sync_geog_point();
drop trigger if exists trg_verification_sync_geog on public.field_verifications;
create trigger trg_verification_sync_geog before insert or update of latitude,longitude
on public.field_verifications for each row execute function public.kg_sync_geog_point();

-- Backfill existing observations, if any, without fabricating records.
update public.hotspot_data set geog = extensions.st_setsrid(extensions.st_makepoint(longitude,latitude),4326)::extensions.geography
where latitude is not null and longitude is not null and geog is null;
update public.incident_reports set geog = extensions.st_setsrid(extensions.st_makepoint(longitude,latitude),4326)::extensions.geography
where latitude is not null and longitude is not null and geog is null;
update public.fire_risk_assessments set geog = extensions.st_setsrid(extensions.st_makepoint(longitude,latitude),4326)::extensions.geography
where latitude is not null and longitude is not null and geog is null;
update public.weather_observations set geog = extensions.st_setsrid(extensions.st_makepoint(longitude,latitude),4326)::extensions.geography
where latitude is not null and longitude is not null and geog is null;
update public.field_verifications set geog = extensions.st_setsrid(extensions.st_makepoint(longitude,latitude),4326)::extensions.geography
where latitude is not null and longitude is not null and geog is null;

create index if not exists idx_hotspot_geog_gist on public.hotspot_data using gist(geog);
create index if not exists idx_incident_geog_gist on public.incident_reports using gist(geog);
create index if not exists idx_risk_geog_gist on public.fire_risk_assessments using gist(geog);
create index if not exists idx_weather_geog_gist on public.weather_observations using gist(geog);
create index if not exists idx_verification_geog_gist on public.field_verifications using gist(geog);

-- AOI boundaries are registered only after an authoritative GIS boundary is supplied.
create table if not exists public.kg_areas_of_interest (
 id uuid primary key default gen_random_uuid(),
 area_code text not null unique,
 area_name text not null,
 boundary extensions.geometry(MultiPolygon,4326),
 boundary_source text,
 source_version text,
 source_date date,
 is_active boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint kg_aoi_boundary_valid check(boundary is null or extensions.st_isvalid(boundary))
);
create index if not exists idx_kg_aoi_boundary_gist on public.kg_areas_of_interest using gist(boundary);
alter table public.kg_areas_of_interest enable row level security;
-- No client policies: boundary editing remains a trusted administrative operation.
