-- Karhutla Guardian migration 006: append-only operational event audit.
-- This table records state transitions; it does not itself perform workflow actions.
create table if not exists public.kg_event_audit (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null
    check (entity_type in (
      'hotspot', 'incident', 'verification', 'risk_assessment',
      'ingestion_run', 'data_source', 'alert', 'field_task', 'model_run'
    )),
  entity_id uuid not null,
  event_type text not null
    check (event_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  actor_id uuid, -- Historical actor UUID; intentionally not FK-cascaded so immutable history survives account deletion.
  actor_role text,
  occurred_at timestamptz not null default now(),
  correlation_id uuid,
  source_system text not null default 'karhutla_guardian',
  reason text,
  event_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(event_metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists idx_kg_event_audit_entity_time
  on public.kg_event_audit(entity_type, entity_id, occurred_at desc);
create index if not exists idx_kg_event_audit_actor_time
  on public.kg_event_audit(actor_id, occurred_at desc);
create index if not exists idx_kg_event_audit_correlation
  on public.kg_event_audit(correlation_id)
  where correlation_id is not null;
create index if not exists idx_kg_event_audit_type_time
  on public.kg_event_audit(event_type, occurred_at desc);

alter table public.kg_event_audit enable row level security;
revoke all on table public.kg_event_audit from anon, authenticated;
grant select, insert on table public.kg_event_audit to service_role;

-- Defense in depth: even privileged application roles cannot rewrite history.
-- A controlled database-owner maintenance procedure is required for exceptional repair.
create or replace function public.kg_reject_event_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'kg_event_audit is append-only; % is not permitted', tg_op
    using errcode = '55000';
end;
$$;

drop trigger if exists trg_kg_event_audit_immutable on public.kg_event_audit;
create trigger trg_kg_event_audit_immutable
before update or delete on public.kg_event_audit
for each row execute function public.kg_reject_event_audit_mutation();

comment on table public.kg_event_audit is
  'Append-only operational event history. No public client access; writes are server-side only.';
comment on column public.kg_event_audit.event_metadata is
  'Non-sensitive structured context only. Never store credentials, tokens, or private evidence bytes.';
