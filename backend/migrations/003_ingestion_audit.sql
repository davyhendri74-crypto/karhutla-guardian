-- KARHUTLA GUARDIAN — Migration 003
-- Auditable NASA FIRMS ingestion runs. Apply only to the dedicated KG project.
create table if not exists public.kg_ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  area_bbox text not null,
  day_range integer not null check (day_range between 1 and 5),
  records_received integer not null default 0 check (records_received >= 0),
  records_upserted integer not null default 0 check (records_upserted >= 0),
  run_status text not null default 'running' check (run_status in ('running','success','partial','failed')),
  error_message text,
  requested_by uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists idx_kg_ingestion_runs_requested on public.kg_ingestion_runs(requested_at desc);
alter table public.kg_ingestion_runs enable row level security;
-- No client policies: ingestion audit remains server-only until a reviewed read policy is added.
