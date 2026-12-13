-- Karhutla Guardian migration 008: atomic, idempotent candidate-event persistence.
-- Callable only by the trusted service role. This function never verifies fires or emits alerts.

alter table public.kg_event_audit
  drop constraint if exists kg_event_audit_entity_type_check;
alter table public.kg_event_audit
  add constraint kg_event_audit_entity_type_check
  check (entity_type in (
    'hotspot', 'incident', 'verification', 'risk_assessment',
    'ingestion_run', 'data_source', 'alert', 'field_task', 'model_run',
    'fire_event'
  ));

create or replace function public.kg_persist_candidate_fire_event(
  p_event jsonb,
  p_memberships jsonb,
  p_correlation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_event_id uuid;
  v_inserted boolean := false;
  v_membership_inserted integer := 0;
  v_item jsonb;
  v_hotspot_id uuid;
  v_active_event_id uuid;
  v_event_code text;
  v_event_status text;
  v_expected_count integer;
  v_existing_count integer;
begin
  v_role := current_setting('request.jwt.claim.role', true);
  if v_role is distinct from 'service_role' then
    raise exception 'Trusted service role required'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_event) is distinct from 'object' or
     jsonb_typeof(p_memberships) is distinct from 'array' then
    raise exception 'Event must be an object and memberships must be an array'
      using errcode = '22023';
  end if;

  v_event_code := p_event->>'event_code';
  v_event_status := p_event->>'event_status';
  v_expected_count := (p_event->>'detection_count')::integer;

  if v_event_code is null or v_event_code !~ '^KGE-[A-F0-9]{32}$' or
     v_event_status is distinct from 'candidate' or
     v_expected_count is null or v_expected_count < 2 or
     jsonb_array_length(p_memberships) <> v_expected_count then
    raise exception 'Invalid candidate event identity, status, or membership count'
      using errcode = '22023';
  end if;

  if coalesce(p_event->>'cluster_method','') <> 'complete_link_spatiotemporal' or
     coalesce(p_event->>'cluster_version','') = '' or
     coalesce((p_event->>'spatial_window_m')::integer,0) not between 1 and 100000 or
     coalesce((p_event->>'temporal_window_minutes')::integer,0) not between 1 and 10080 then
    raise exception 'Invalid clustering method, version, or window'
      using errcode = '22023';
  end if;

  -- Serialize retries and concurrent workers for the same deterministic event key.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_event_code, 0));

  insert into public.kg_fire_events (
    event_code, event_status, first_detected_at, last_detected_at,
    center_latitude, center_longitude, detection_count, sensor_count,
    source_names, cluster_method, cluster_version, spatial_window_m,
    temporal_window_minutes, candidate_metadata
  ) values (
    v_event_code, 'candidate',
    (p_event->>'first_detected_at')::timestamptz,
    (p_event->>'last_detected_at')::timestamptz,
    (p_event->>'center_latitude')::double precision,
    (p_event->>'center_longitude')::double precision,
    v_expected_count,
    (p_event->>'sensor_count')::integer,
    array(select jsonb_array_elements_text(p_event->'source_names')),
    p_event->>'cluster_method',
    p_event->>'cluster_version',
    (p_event->>'spatial_window_m')::integer,
    (p_event->>'temporal_window_minutes')::integer,
    coalesce(p_event->'candidate_metadata','{}'::jsonb)
  )
  on conflict (event_code) do nothing
  returning id into v_event_id;

  v_inserted := v_event_id is not null;

  if not v_inserted then
    select id into v_event_id
    from public.kg_fire_events
    where event_code = v_event_code
    for update;

    if not found then
      raise exception 'Candidate event conflict could not be resolved'
        using errcode = '40001';
    end if;

    if exists (
      select 1 from public.kg_fire_events e
      where e.id = v_event_id and (
        e.event_status <> 'candidate' or
        e.first_detected_at <> (p_event->>'first_detected_at')::timestamptz or
        e.last_detected_at <> (p_event->>'last_detected_at')::timestamptz or
        e.detection_count <> v_expected_count or
        e.cluster_version <> p_event->>'cluster_version'
      )
    ) then
      raise exception 'Idempotency key already exists with incompatible event data'
        using errcode = '23505';
    end if;
  end if;

  -- Validate all membership records before mutating membership rows.
  for v_item in select value from jsonb_array_elements(p_memberships)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' or
       coalesce(v_item->>'linking_method','') <> 'spatiotemporal_rule' or
       coalesce(v_item->>'algorithm_version','') <> p_event->>'cluster_version' then
      raise exception 'Invalid membership payload'
        using errcode = '22023';
    end if;
    v_hotspot_id := (v_item->>'hotspot_id')::uuid;
    if not exists (select 1 from public.hotspot_data h where h.id = v_hotspot_id) then
      raise exception 'Membership references an unknown hotspot'
        using errcode = '23503';
    end if;
    if (v_item->>'distance_m') is null or
       (v_item->>'distance_m')::numeric < 0 or
       (v_item->>'time_delta_minutes') is null or
       (v_item->>'time_delta_minutes')::integer < 0 then
      raise exception 'Invalid membership distance or time delta'
        using errcode = '22023';
    end if;
  end loop;

  if (select count(distinct (value->>'hotspot_id'))
      from jsonb_array_elements(p_memberships)) <> v_expected_count then
    raise exception 'Membership hotspot IDs must be unique'
      using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_memberships)
  loop
    v_hotspot_id := (v_item->>'hotspot_id')::uuid;
    select event_id into v_active_event_id
    from public.kg_fire_event_detections
    where hotspot_id = v_hotspot_id and unlinked_at is null
    for update;

    if found and v_active_event_id <> v_event_id then
      raise exception 'Hotspot already belongs to another active candidate event'
        using errcode = '23505';
    end if;

    if not found then
      insert into public.kg_fire_event_detections (
        event_id, hotspot_id, linking_method, algorithm_version,
        distance_m, time_delta_minutes, link_metadata
      ) values (
        v_event_id, v_hotspot_id, 'spatiotemporal_rule',
        v_item->>'algorithm_version',
        (v_item->>'distance_m')::numeric,
        (v_item->>'time_delta_minutes')::integer,
        coalesce(v_item->'link_metadata','{}'::jsonb)
      );
      v_membership_inserted := v_membership_inserted + 1;
    end if;
  end loop;

  select count(*) into v_existing_count
  from public.kg_fire_event_detections
  where event_id = v_event_id and unlinked_at is null;

  if v_existing_count <> v_expected_count then
    raise exception 'Persisted membership count does not match candidate event'
      using errcode = '23514';
  end if;

  if v_inserted or v_membership_inserted > 0 then
    insert into public.kg_event_audit (
      entity_type, entity_id, event_type, actor_role,
      correlation_id, source_system, reason, event_metadata
    ) values (
      'fire_event', v_event_id, 'candidate_persisted',
      'service_role', p_correlation_id, 'cluster_events_worker',
      'Deterministic candidate event persistence',
      jsonb_build_object(
        'event_code', v_event_code,
        'cluster_version', p_event->>'cluster_version',
        'detection_count', v_expected_count,
        'membership_rows_added', v_membership_inserted
      )
    );
  end if;

  return jsonb_build_object(
    'event_id', v_event_id,
    'event_code', v_event_code,
    'created', v_inserted,
    'membership_rows_added', v_membership_inserted,
    'membership_count', v_existing_count,
    'idempotent_replay', not v_inserted and v_membership_inserted = 0,
    'event_status', 'candidate'
  );
end;
$$;

revoke all on function public.kg_persist_candidate_fire_event(jsonb,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.kg_persist_candidate_fire_event(jsonb,jsonb,uuid) to service_role;

comment on function public.kg_persist_candidate_fire_event(jsonb,jsonb,uuid) is
  'Atomic service-role-only persistence for deterministic candidate events. Does not verify fires or issue alerts.';
