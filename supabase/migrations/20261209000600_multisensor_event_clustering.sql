-- Karhutla Guardian migration 007: multi-sensor candidate event clustering.
-- Raw provider observations remain immutable source records in hotspot_data.
-- Candidate events are analytical groupings, never automatic fire confirmations.

create table if not exists public.kg_fire_events (
  id uuid primary key default gen_random_uuid(),
  event_code text not null unique,
  event_status text not null default 'candidate'
    check (event_status in ('candidate','under_review','verified_fire','not_fire','inconclusive','closed')),
  first_detected_at timestamptz not null,
  last_detected_at timestamptz not null,
  center_latitude double precision
    check (center_latitude is null or center_latitude between -90 and 90),
  center_longitude double precision
    check (center_longitude is null or center_longitude between -180 and 180),
  detection_count integer not null default 0 check (detection_count >= 0),
  sensor_count integer not null default 0 check (sensor_count >= 0),
  source_names text[] not null default '{}',
  cluster_method text not null,
  cluster_version text not null,
  spatial_window_m integer not null check (spatial_window_m between 1 and 100000),
  temporal_window_minutes integer not null check (temporal_window_minutes between 1 and 10080),
  candidate_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(candidate_metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text,
  constraint kg_fire_event_time_order check (last_detected_at >= first_detected_at),
  constraint kg_fire_event_verified_requires_review check (
    event_status not in ('verified_fire','not_fire','inconclusive')
    or (reviewed_at is not null and reviewed_by is not null)
  )
);

create index if not exists idx_kg_fire_events_status_time
  on public.kg_fire_events(event_status, last_detected_at desc);
create index if not exists idx_kg_fire_events_time_range
  on public.kg_fire_events(first_detected_at, last_detected_at);

drop trigger if exists trg_kg_fire_events_updated_at on public.kg_fire_events;
create trigger trg_kg_fire_events_updated_at before update on public.kg_fire_events
for each row execute function public.kg_touch_updated_at();

create table if not exists public.kg_fire_event_detections (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.kg_fire_events(id) on delete restrict,
  hotspot_id uuid not null references public.hotspot_data(id) on delete restrict,
  linked_at timestamptz not null default now(),
  unlinked_at timestamptz,
  linking_method text not null
    check (linking_method in ('spatiotemporal_rule','analyst_review','manual_assignment')),
  algorithm_version text,
  distance_m numeric check (distance_m is null or distance_m >= 0),
  time_delta_minutes integer check (time_delta_minutes is null or time_delta_minutes >= 0),
  link_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(link_metadata) = 'object'),
  constraint kg_event_detection_link_time check (unlinked_at is null or unlinked_at >= linked_at)
);

create index if not exists idx_kg_event_members_event
  on public.kg_fire_event_detections(event_id, linked_at desc);
create index if not exists idx_kg_event_members_hotspot
  on public.kg_fire_event_detections(hotspot_id, linked_at desc);
create unique index if not exists idx_kg_event_one_active_membership
  on public.kg_fire_event_detections(hotspot_id)
  where unlinked_at is null;

alter table public.kg_fire_events enable row level security;
alter table public.kg_fire_event_detections enable row level security;
revoke all on table public.kg_fire_events from anon, authenticated;
revoke all on table public.kg_fire_event_detections from anon, authenticated;
grant select, insert, update on table public.kg_fire_events to service_role;
grant select, insert, update on table public.kg_fire_event_detections to service_role;

comment on table public.kg_fire_events is
  'Analytical candidate event assembled from detections; never a fire confirmation by itself.';
comment on table public.kg_fire_event_detections is
  'Links source hotspot observations to candidate events while preserving raw observations and assignment history.';
comment on column public.kg_fire_events.candidate_metadata is
  'Store algorithm diagnostics and uncertainty only; never store credentials or claim a verified fire without review.';
