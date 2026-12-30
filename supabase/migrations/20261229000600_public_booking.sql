-- Public online booking (visitors without an account). docs/architecture.md sec. 5 and sec. 8.
--
-- The visitor never touches tables. The `anon` role may only execute the
-- functions below, each narrow and `security definer` with a fixed
-- search_path. Availability is computed in the application from a snapshot
-- that carries no personal data (only busy intervals); the booking function
-- re-validates what a forged call could abuse (service, window, resources,
-- working hours) and the constraints from 20261229000500 do the rest.

------------------------------------------------------------------------------
-- Helpers (not granted to anyone)
------------------------------------------------------------------------------

-- Mirror of domain/availability.ts openWindows + resourceVerdict for one
-- resource: a date exception replaces the day; no hours rows = unconstrained;
-- the session must fit inside one open window of its local day.
create function app.resource_open(p_resource uuid, p_start timestamptz, p_end timestamptz, p_tz text)
returns boolean
language sql stable set search_path = '' as $$
  with l as (
    select (p_start at time zone p_tz) as ls, (p_end at time zone p_tz) as le
  ), d as (
    select ls::date as day,
           ls::time as t0,
           case when le = (ls::date + 1)::timestamp then time '24:00' else le::time end as t1,
           le <= (ls::date + 1)::timestamp as same_day
    from l
  )
  select case
    when not d.same_day then false
    when exists (select 1 from public.schedule_exceptions x
                 where x.resource_id = p_resource and x.on_date = d.day) then
      exists (select 1 from public.schedule_exceptions x
              where x.resource_id = p_resource and x.on_date = d.day
                and x.start_local is not null and x.start_local <= d.t0 and x.end_local >= d.t1)
    when not exists (select 1 from public.working_hours w where w.resource_id = p_resource) then true
    else exists (select 1 from public.working_hours w
                 where w.resource_id = p_resource
                   and w.weekday = extract(dow from d.day)
                   and (w.valid_from is null or w.valid_from <= d.day)
                   and (w.valid_to is null or w.valid_to >= d.day)
                   and w.start_local <= d.t0 and w.end_local >= d.t1)
  end
  from d
$$;
revoke all on function app.resource_open(uuid, timestamptz, timestamptz, text) from public;

-- The clinic of the public site, by slug.
create function app.public_clinic(p_slug text)
returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.clinics where slug = p_slug
$$;
revoke all on function app.public_clinic(text) from public;

-- A service bookable online: active, not archived, individual, online on.
create function app.public_service_ok(p_clinic uuid, p_service uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.services s
    where s.id = p_service and s.clinic_id = p_clinic and s.deleted_at is null
      and s.active and s.online_booking and s.modality = 'individual')
$$;
revoke all on function app.public_service_ok(uuid, uuid) from public;

------------------------------------------------------------------------------
-- Catalog for the booking page
------------------------------------------------------------------------------

-- Online services and, for each, the professionals who can take it.
create function app.public_services(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c uuid := app.public_clinic(p_slug);
begin
  if c is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'description', s.description,
      'durationMinutes', s.duration_minutes, 'confirmation', s.confirmation,
      'professionals', coalesce((
        select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name, r.id)
        from public.resources r
        where r.clinic_id = c and r.kind = 'professional' and r.deleted_at is null
          and not exists (
            select 1 from public.service_requirements q
            where q.service_id = s.id and q.resource_kind = 'professional'
              and q.resource_id is not null and q.resource_id <> r.id)
      ), '[]'::jsonb)
    ) order by s.name)
    from public.services s
    where s.clinic_id = c and app.public_service_ok(c, s.id)
  ), '[]'::jsonb);
end
$$;
revoke all on function app.public_services(text) from public;
grant execute on function app.public_services(text) to anon, authenticated;

------------------------------------------------------------------------------
-- Availability snapshot: what the domain needs, nothing personal
------------------------------------------------------------------------------

-- An allocation kept only by pending requests whose hold has passed.
create function app.held_by_lapsed_request(p_session uuid, p_enrollment uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_enrollment is not null then exists (
      select 1 from public.enrollments e
      where e.id = p_enrollment and e.status = 'pending' and e.hold_expires_at <= now())
    when p_session is not null then
      exists (select 1 from public.sessions s where s.id = p_session and s.capacity = 1)
      and exists (select 1 from public.enrollments e
                  where e.session_id = p_session and e.status = 'pending' and e.hold_expires_at <= now())
      and not exists (select 1 from public.enrollments e
                      where e.session_id = p_session
                        and (e.status in ('confirmed', 'checked_in', 'completed')
                             or (e.status = 'pending' and e.hold_expires_at > now())))
    else false
  end
$$;
revoke all on function app.held_by_lapsed_request(uuid, uuid) from public;

create function app.public_booking_snapshot(
  p_slug text, p_service uuid, p_from timestamptz, p_to timestamptz, p_ignore_session uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c uuid := app.public_clinic(p_slug);
  ids uuid[];
begin
  if c is null or not app.public_service_ok(c, p_service) then
    return null;
  end if;
  if p_to <= p_from or p_to - p_from > interval '16 days' then
    raise exception 'app:VALIDATION range too long' using errcode = 'P0001';
  end if;

  -- Every resource a requirement of the service could use, plus the
  -- professionals (the implicit requirement when the service names none).
  select array_agg(r.id) into ids
  from public.resources r
  where r.clinic_id = c and r.deleted_at is null
    and (r.kind = 'professional' or exists (
      select 1 from public.service_requirements q
      where q.service_id = p_service and q.resource_kind = r.kind
        and (q.resource_id is null or q.resource_id = r.id)
        and (q.equipment_type_id is null or q.equipment_type_id = r.equipment_type_id)));

  return jsonb_build_object(
    'policy', (
      select jsonb_build_object(
        'timeZone', cl.timezone, 'minLeadMinutes', st.min_lead_minutes,
        'maxLeadDays', st.max_lead_days, 'cancelDeadlineHours', st.cancel_deadline_hours,
        'lateCancelEffect', st.late_cancel_effect, 'noShowEffect', st.no_show_effect,
        'granularityMinutes', st.slot_granularity_minutes)
      from public.clinics cl join public.clinic_settings st on st.clinic_id = cl.id
      where cl.id = c),
    'service', (
      select jsonb_build_object(
        'id', s.id, 'name', s.name, 'modality', s.modality, 'durationMinutes', s.duration_minutes,
        'bufferBeforeMinutes', s.buffer_before_minutes, 'bufferAfterMinutes', s.buffer_after_minutes,
        'capacity', s.capacity, 'onlineBooking', s.online_booking, 'confirmation', s.confirmation,
        'holdMinutes', s.hold_minutes, 'active', true,
        'requirements', coalesce((
          select jsonb_agg(jsonb_build_object(
            'scope', q.scope, 'kind', q.resource_kind, 'resourceId', q.resource_id,
            'equipmentTypeId', q.equipment_type_id, 'quantity', q.quantity)
            order by q.resource_kind, q.id)
          from public.service_requirements q where q.service_id = s.id), '[]'::jsonb))
      from public.services s where s.id = p_service),
    'resources', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'name', r.name, 'equipmentTypeId', r.equipment_type_id,
        'sharing', r.sharing, 'capacity', r.capacity,
        'hours', (select jsonb_agg(jsonb_build_object(
                    'weekday', w.weekday, 'start', to_char(w.start_local, 'HH24:MI'),
                    'end', to_char(w.end_local, 'HH24:MI'),
                    'validFrom', w.valid_from, 'validTo', w.valid_to))
                  from public.working_hours w where w.resource_id = r.id),
        'exceptions', coalesce((select jsonb_agg(jsonb_build_object(
                    'date', x.on_date, 'start', to_char(x.start_local, 'HH24:MI'),
                    'end', to_char(x.end_local, 'HH24:MI')))
                  from public.schedule_exceptions x
                  where x.resource_id = r.id
                    and x.on_date between p_from::date - 1 and p_to::date + 1), '[]'::jsonb),
        'busy', coalesce((select jsonb_agg(jsonb_build_array(lower(a.during), upper(a.during)))
                  from public.allocations a
                  where a.active and a.resource_id = r.id
                    and a.during && tstzrange(p_from, p_to, '[)')
                    and not coalesce(a.session_id = p_ignore_session, false)
                    and not coalesce(a.enrollment_id in (
                      select e.id from public.enrollments e where e.session_id = p_ignore_session), false)
                    -- Lapsed requests still hold allocations until the next expiry run;
                    -- they are free for the purpose of offering times (booking expires them).
                    and not app.held_by_lapsed_request(a.session_id, a.enrollment_id)
                 ), '[]'::jsonb)
      ) order by r.name, r.id)
      from public.resources r where r.id = any (ids)), '[]'::jsonb)
  );
end
$$;
revoke all on function app.public_booking_snapshot(text, uuid, timestamptz, timestamptz, uuid) from public;
grant execute on function app.public_booking_snapshot(text, uuid, timestamptz, timestamptz, uuid)
  to anon, authenticated;

------------------------------------------------------------------------------
-- Booking
------------------------------------------------------------------------------

-- Checks that `p_resources` satisfies the service's requirements with
-- resources of the clinic, and nothing else. Returns the professional.
create function app.public_check_resources(p_clinic uuid, p_service uuid, p_resources uuid[])
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  q record;
  pro uuid;
  matched integer;
  covered uuid[] := '{}';
begin
  if p_resources is null or cardinality(p_resources) = 0
     or cardinality(p_resources) <> (select count(distinct x) from unnest(p_resources) x)
     or exists (select 1 from unnest(p_resources) x
                where not exists (select 1 from public.resources r
                                  where r.id = x and r.clinic_id = p_clinic and r.deleted_at is null)) then
    raise exception 'app:VALIDATION resources' using errcode = 'P0001';
  end if;

  select array_agg(r.id) into covered from public.resources r
  where r.id = any (p_resources) and r.kind = 'professional';
  if cardinality(coalesce(covered, '{}')) <> 1 then
    raise exception 'app:VALIDATION exactly one professional' using errcode = 'P0001';
  end if;
  pro := covered[1];

  for q in select * from public.service_requirements where service_id = p_service loop
    select count(*) into matched from public.resources r
    where r.id = any (p_resources) and r.kind = q.resource_kind
      and (q.resource_id is null or r.id = q.resource_id)
      and (q.equipment_type_id is null or r.equipment_type_id = q.equipment_type_id);
    if matched < q.quantity then
      raise exception 'app:VALIDATION requirement not met' using errcode = 'P0001';
    end if;
    select array_agg(distinct x) into covered from (
      select unnest(covered) as x
      union
      select r.id from public.resources r
      where r.id = any (p_resources) and r.kind = q.resource_kind
        and (q.resource_id is null or r.id = q.resource_id)
        and (q.equipment_type_id is null or r.equipment_type_id = q.equipment_type_id)
    ) u;
  end loop;

  if exists (select 1 from unnest(p_resources) x where not x = any (covered)) then
    raise exception 'app:VALIDATION resource not required' using errcode = 'P0001';
  end if;
  return pro;
end
$$;
revoke all on function app.public_check_resources(uuid, uuid, uuid[]) from public;

create function app.public_book_slot(
  p_slug text,
  p_service uuid,
  p_starts_at timestamptz,
  p_resources uuid[],
  p_full_name text,
  p_phone_e164 text,
  p_email text,
  p_idempotency_key text,
  p_request_hash bytea,
  p_token_hash bytea
)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c uuid := app.public_clinic(p_slug);
  s public.services;
  st public.clinic_settings;
  tz text;
  ends timestamptz;
  pro uuid;
  pat uuid;
  ses uuid;
  enr uuid;
  pending boolean;
  hold timestamptz;
  existing public.idempotency_keys;
  res jsonb;
  r uuid;
begin
  if c is null or not app.public_service_ok(c, p_service) then
    raise exception 'app:NOT_FOUND service' using errcode = 'P0001';
  end if;
  if p_token_hash is null or length(p_token_hash) <> 32
     or p_request_hash is null or char_length(coalesce(p_idempotency_key, '')) not between 8 and 200 then
    raise exception 'app:VALIDATION token or key' using errcode = 'P0001';
  end if;

  -- Invariant 6: same key and body -> same answer; same key, other body -> conflict.
  insert into public.idempotency_keys (clinic_id, scope, key, request_hash)
  values (c, 'public_booking', p_idempotency_key, p_request_hash)
  on conflict do nothing;
  if not found then
    select * into existing from public.idempotency_keys
    where clinic_id = c and scope = 'public_booking' and key = p_idempotency_key;
    if existing.request_hash <> p_request_hash or existing.response is null then
      raise exception 'app:IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    return existing.response || jsonb_build_object('replayed', true);
  end if;

  select * into s from public.services where id = p_service;
  select * into st from public.clinic_settings where clinic_id = c;
  select timezone into tz from public.clinics where id = c;
  ends := p_starts_at + make_interval(mins => s.duration_minutes);

  if p_starts_at < now() + make_interval(mins => st.min_lead_minutes)
     or p_starts_at > now() + make_interval(days => st.max_lead_days) then
    raise exception 'app:VALIDATION outside booking window' using errcode = 'P0001';
  end if;

  pro := app.public_check_resources(c, p_service, p_resources);
  foreach r in array p_resources loop
    if not app.resource_open(r, p_starts_at, ends, tz) then
      raise exception 'app:OUTSIDE_WORKING_HOURS' using errcode = 'P0001';
    end if;
  end loop;

  perform app.expire_stale_holds(c, p_resources, now());
  perform set_config('app.actor', '', true); -- back to the anonymous visitor for the audit

  -- The patient: matched by phone, then e-mail; otherwise created. Existing
  -- records are not changed from the public form. The answer is the same
  -- either way, so the form does not reveal who is a patient.
  select p.id into pat from public.patients p
  where p.clinic_id = c and p.deleted_at is null and p.anonymized_at is null
    and (p.phone_e164 = p_phone_e164 or (p_email is not null and p.email = lower(p_email)))
  order by (p.phone_e164 = p_phone_e164) desc, p.created_at
  limit 1;
  if pat is null then
    insert into public.patients (clinic_id, full_name, phone_e164, email, origin)
    values (c, p_full_name, p_phone_e164, lower(p_email), 'site')
    returning id into pat;
  elsif (select count(*) from public.enrollments e
         where e.patient_id = pat and e.status = 'pending' and e.hold_expires_at > now()) >= 2 then
    raise exception 'app:VALIDATION too_many_pending' using errcode = 'P0001';
  end if;

  insert into public.sessions (clinic_id, service_id, professional_resource_id, starts_at, ends_at, capacity)
  values (c, p_service, pro, p_starts_at, ends, 1)
  returning id into ses;
  foreach r in array p_resources loop
    insert into public.allocations (clinic_id, resource_id, session_id, during)
    values (c, r, ses, tstzrange(p_starts_at - make_interval(mins => s.buffer_before_minutes),
                                 ends + make_interval(mins => s.buffer_after_minutes), '[)'));
  end loop;

  pending := s.confirmation = 'manual';
  hold := case when pending
               then least(now() + make_interval(mins => s.hold_minutes), p_starts_at) end;
  insert into public.enrollments
    (clinic_id, session_id, patient_id, status, source, hold_expires_at,
     reschedule_token_hash, reschedule_token_expires_at)
  values (c, ses, pat, case when pending then 'pending' else 'confirmed' end, 'online', hold,
          p_token_hash, p_starts_at)
  returning id into enr;

  res := jsonb_build_object(
    'status', case when pending then 'pending' else 'confirmed' end,
    'startsAt', p_starts_at, 'endsAt', ends, 'holdExpiresAt', hold,
    'serviceName', s.name);
  update public.idempotency_keys set response = res
  where clinic_id = c and scope = 'public_booking' and key = p_idempotency_key;
  return res;
end
$$;
revoke all on function app.public_book_slot(text, uuid, timestamptz, uuid[], text, text, text, text, bytea, bytea)
  from public;
grant execute on function app.public_book_slot(text, uuid, timestamptz, uuid[], text, text, text, text, bytea, bytea)
  to anon, authenticated;

-- A retry with the same key: the stored answer, so the slot check (which now
-- sees the slot as taken by this very booking) does not refuse it.
create function app.public_booking_replay(p_slug text, p_idempotency_key text, p_request_hash bytea)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k public.idempotency_keys;
begin
  select i.* into k from public.idempotency_keys i
  join public.clinics c on c.id = i.clinic_id
  where c.slug = p_slug and i.scope = 'public_booking' and i.key = p_idempotency_key
    and i.expires_at > now();
  if k.key is null or k.response is null then
    return null;
  end if;
  if k.request_hash <> p_request_hash then
    raise exception 'app:IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
  end if;
  return k.response || jsonb_build_object('replayed', true);
end
$$;
revoke all on function app.public_booking_replay(text, text, bytea) from public;
grant execute on function app.public_booking_replay(text, text, bytea) to anon, authenticated;

------------------------------------------------------------------------------
-- Managing a booking with the secret link (only the SHA-256 is stored)
------------------------------------------------------------------------------

create function app.public_booking_by_token(p_slug text, p_token_hash bytea)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sessionId', se.id, 'serviceId', se.service_id, 'serviceName', sv.name,
    'professionalId', pr.id, 'professionalName', pr.name,
    'status', e.status, 'startsAt', se.starts_at, 'endsAt', se.ends_at,
    'holdExpiresAt', e.hold_expires_at,
    'cancelDeadline', se.starts_at - make_interval(hours => st.cancel_deadline_hours),
    'timeZone', cl.timezone,
    'reschedulable', se.series_id is null and se.capacity = 1,
    'resourceIds', (select coalesce(jsonb_agg(a.resource_id), '[]'::jsonb)
                    from public.allocations a where a.session_id = se.id and a.active))
  from public.enrollments e
  join public.sessions se on se.id = e.session_id
  join public.services sv on sv.id = se.service_id
  join public.resources pr on pr.id = se.professional_resource_id
  join public.clinics cl on cl.id = e.clinic_id
  join public.clinic_settings st on st.clinic_id = e.clinic_id
  where cl.slug = p_slug and e.reschedule_token_hash = p_token_hash
    and e.reschedule_token_expires_at > now()
$$;
revoke all on function app.public_booking_by_token(text, bytea) from public;
grant execute on function app.public_booking_by_token(text, bytea) to anon, authenticated;

-- Locks and returns the enrollment behind a live token, or raises NOT_FOUND.
create function app.public_token_enrollment(p_slug text, p_token_hash bytea)
returns public.enrollments
language plpgsql volatile security definer set search_path = '' as $$
declare
  e public.enrollments;
begin
  select en.* into e from public.enrollments en
  join public.clinics cl on cl.id = en.clinic_id
  where cl.slug = p_slug and en.reschedule_token_hash = p_token_hash
    and en.reschedule_token_expires_at > now()
  for update of en;
  if e.id is null then
    raise exception 'app:NOT_FOUND booking' using errcode = 'P0001';
  end if;
  if e.status not in ('pending', 'confirmed') then
    raise exception 'app:INVALID_TRANSITION booking is %', e.status using errcode = 'P0001';
  end if;
  return e;
end
$$;
revoke all on function app.public_token_enrollment(text, bytea) from public;

-- Patient cancel: allowed until the cancellation deadline (domain/policy.ts).
create function app.public_cancel_by_token(p_slug text, p_token_hash bytea)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  e public.enrollments := app.public_token_enrollment(p_slug, p_token_hash);
  starts timestamptz;
  hours integer;
begin
  select se.starts_at, st.cancel_deadline_hours into starts, hours
  from public.sessions se join public.clinic_settings st on st.clinic_id = se.clinic_id
  where se.id = e.session_id;
  if now() > starts - make_interval(hours => hours) then
    raise exception 'app:TOO_LATE_TO_CANCEL' using errcode = 'P0001';
  end if;
  -- The link stops working once used to cancel.
  update public.enrollments
  set status = 'cancelled', status_reason = 'cancelled_by_patient_link',
      reschedule_token_hash = null, reschedule_token_expires_at = null
  where id = e.id;
  return jsonb_build_object('status', 'cancelled');
end
$$;
revoke all on function app.public_cancel_by_token(text, bytea) from public;
grant execute on function app.public_cancel_by_token(text, bytea) to anon, authenticated;

-- Patient reschedule of an online individual booking: same resources, new
-- time; until the cancellation deadline, inside the booking window and the
-- working hours. Overlaps are refused by the constraints (SLOT_TAKEN).
create function app.public_reschedule_by_token(p_slug text, p_token_hash bytea, p_starts_at timestamptz)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  e public.enrollments := app.public_token_enrollment(p_slug, p_token_hash);
  se public.sessions;
  st public.clinic_settings;
  tz text;
  ends timestamptz;
  r uuid;
begin
  select * into se from public.sessions where id = e.session_id for update;
  select * into st from public.clinic_settings where clinic_id = se.clinic_id;
  select timezone into tz from public.clinics where id = se.clinic_id;
  if se.series_id is not null or se.capacity <> 1 or se.status <> 'scheduled' then
    raise exception 'app:INVALID_TRANSITION not reschedulable online' using errcode = 'P0001';
  end if;
  if now() > se.starts_at - make_interval(hours => st.cancel_deadline_hours) then
    raise exception 'app:TOO_LATE_TO_CANCEL' using errcode = 'P0001';
  end if;
  if p_starts_at < now() + make_interval(mins => st.min_lead_minutes)
     or p_starts_at > now() + make_interval(days => st.max_lead_days) then
    raise exception 'app:VALIDATION outside booking window' using errcode = 'P0001';
  end if;
  ends := p_starts_at + (se.ends_at - se.starts_at);
  for r in select a.resource_id from public.allocations a where a.session_id = se.id and a.active loop
    if not app.resource_open(r, p_starts_at, ends, tz) then
      raise exception 'app:OUTSIDE_WORKING_HOURS' using errcode = 'P0001';
    end if;
  end loop;
  -- sessions_after_update moves the enrollment and the allocations (buffers kept).
  update public.sessions set starts_at = p_starts_at, ends_at = ends where id = se.id;
  update public.enrollments set reschedule_token_expires_at = p_starts_at where id = e.id;
  return jsonb_build_object('status', e.status, 'startsAt', p_starts_at, 'endsAt', ends);
end
$$;
revoke all on function app.public_reschedule_by_token(text, bytea, timestamptz) from public;
grant execute on function app.public_reschedule_by_token(text, bytea, timestamptz) to anon, authenticated;

grant usage on schema app to anon;
