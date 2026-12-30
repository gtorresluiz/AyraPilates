-- Catalog and schedule (docs/database.md §2–§5). The guarantees live here:
--   1. exclusive resource: EXCLUDE on allocations (tstzrange '[)', buffers included)
--   2. shared resource: trigger that locks the resource row and counts the
--      highest simultaneous use
--   3. session capacity: counter + CHECK, maintained by trigger
--   4. patient overlap: EXCLUDE on enrollments.during
--   +  enrollment transitions validated again by trigger
-- The application checks first only to give a better message.

------------------------------------------------------------------------------
-- Helpers
------------------------------------------------------------------------------
-- Half-open, bounded ranges only: '[)' is what makes back-to-back sessions fit.
create function app.is_half_open(r tstzrange) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select not isempty(r) and lower(r) is not null and upper(r) is not null
     and lower_inc(r) and not upper_inc(r)
$$;

create function app.minutes_of(t time) returns integer
language sql immutable parallel safe set search_path = '' as $$
  select (extract(hour from t)::integer * 60 + extract(minute from t)::integer)
$$;

------------------------------------------------------------------------------
-- Catalog
------------------------------------------------------------------------------
create table public.equipment_types (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  unique (clinic_id, id)
);
create unique index equipment_types_name on public.equipment_types (clinic_id, lower(name))
  where deleted_at is null;

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  kind text not null check (kind in ('professional', 'room', 'equipment')),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  -- The professional's login, when they have one (agenda "a própria").
  user_id uuid references auth.users (id) on delete set null,
  equipment_type_id uuid,
  sharing text not null default 'exclusive' check (sharing in ('exclusive', 'shared')),
  capacity integer not null default 1 check (capacity between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  unique (clinic_id, id),
  foreign key (clinic_id, equipment_type_id) references public.equipment_types (clinic_id, id),
  constraint resources_exclusive_capacity check (sharing = 'shared' or capacity = 1),
  constraint resources_user_only_professional check (kind = 'professional' or user_id is null),
  constraint resources_type_iff_equipment check ((kind = 'equipment') = (equipment_type_id is not null)),
  constraint resources_professional_exclusive check (kind <> 'professional' or sharing = 'exclusive')
);
create unique index resources_user on public.resources (clinic_id, user_id)
  where user_id is not null and deleted_at is null;
create index resources_type on public.resources (clinic_id, equipment_type_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text check (char_length(description) <= 2000),
  modality text not null check (modality in ('individual', 'group')),
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes between 0 and 120),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes between 0 and 120),
  capacity integer not null default 1 check (capacity between 1 and 50),
  price_cents bigint check (price_cents >= 0),
  online_booking boolean not null default false,
  confirmation text not null default 'manual' check (confirmation in ('auto', 'manual')),
  hold_minutes integer not null default 720 check (hold_minutes between 15 and 4320),
  color text check (color ~ '^#[0-9a-f]{6}$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  unique (clinic_id, id),
  constraint services_individual_capacity check (modality = 'group' or capacity = 1)
);

create table public.service_requirements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  service_id uuid not null,
  scope text not null check (scope in ('session', 'per_enrollment')),
  resource_kind text not null check (resource_kind in ('professional', 'room', 'equipment')),
  -- A fixed resource, a pool of one equipment type, or (both null) any of the kind.
  resource_id uuid,
  equipment_type_id uuid,
  quantity integer not null default 1 check (quantity between 1 and 10),
  unique (clinic_id, id),
  foreign key (clinic_id, service_id) references public.services (clinic_id, id) on delete cascade,
  foreign key (clinic_id, resource_id) references public.resources (clinic_id, id),
  foreign key (clinic_id, equipment_type_id) references public.equipment_types (clinic_id, id),
  constraint service_requirements_one_target check (num_nonnulls(resource_id, equipment_type_id) <= 1),
  constraint service_requirements_type_is_equipment check (equipment_type_id is null or resource_kind = 'equipment'),
  constraint service_requirements_per_enrollment_equipment check (scope = 'session' or resource_kind = 'equipment')
);
create index service_requirements_service on public.service_requirements (clinic_id, service_id);
create index service_requirements_resource on public.service_requirements (clinic_id, resource_id);
create index service_requirements_type on public.service_requirements (clinic_id, equipment_type_id);

------------------------------------------------------------------------------
-- Hours, exceptions, blocks
------------------------------------------------------------------------------
create table public.working_hours (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  resource_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_local time not null,
  end_local time not null,
  valid_from date,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (clinic_id, id),
  foreign key (clinic_id, resource_id) references public.resources (clinic_id, id) on delete cascade,
  constraint working_hours_order check (end_local > start_local),
  constraint working_hours_validity check (valid_to is null or valid_from is null or valid_to >= valid_from),
  constraint working_hours_no_overlap exclude using gist (
    resource_id with =,
    weekday with =,
    daterange(coalesce(valid_from, '-infinity'::date), coalesce(valid_to, 'infinity'::date), '[]') with &&,
    int4range(app.minutes_of(start_local), app.minutes_of(end_local)) with &&
  )
);

create table public.schedule_exceptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  resource_id uuid not null,
  on_date date not null,
  -- Both null: closed all day. Otherwise an open window that replaces the day.
  start_local time,
  end_local time,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, resource_id) references public.resources (clinic_id, id) on delete cascade,
  constraint schedule_exceptions_pair check ((start_local is null) = (end_local is null)),
  constraint schedule_exceptions_order check (end_local is null or end_local > start_local)
);
create index schedule_exceptions_lookup on public.schedule_exceptions (clinic_id, resource_id, on_date);

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  scope text not null check (scope in ('clinic', 'resource')),
  resource_id uuid,
  during tstzrange not null check (app.is_half_open(during)),
  reason text not null check (reason in ('holiday', 'vacation', 'day_off', 'maintenance', 'other')),
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (clinic_id, id),
  foreign key (clinic_id, resource_id) references public.resources (clinic_id, id) on delete cascade,
  constraint blocks_scope_resource check ((scope = 'resource') = (resource_id is not null))
);
create index blocks_during on public.blocks using gist (clinic_id, during);

------------------------------------------------------------------------------
-- Series, sessions, enrollments
------------------------------------------------------------------------------
create table public.recurring_series (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  service_id uuid not null,
  professional_resource_id uuid not null,
  weekdays smallint[] not null
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  start_local time not null,
  starts_on date not null,
  ends_on date,
  capacity integer not null check (capacity between 1 and 50),
  split_from_series_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (clinic_id, id),
  foreign key (clinic_id, service_id) references public.services (clinic_id, id),
  foreign key (clinic_id, professional_resource_id) references public.resources (clinic_id, id),
  foreign key (clinic_id, split_from_series_id) references public.recurring_series (clinic_id, id),
  constraint recurring_series_dates check (ends_on is null or ends_on >= starts_on)
);
create index recurring_series_service on public.recurring_series (clinic_id, service_id);
create index recurring_series_professional on public.recurring_series (clinic_id, professional_resource_id);
create index recurring_series_split on public.recurring_series (clinic_id, split_from_series_id);

create table public.series_exceptions (
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  series_id uuid not null,
  occurrence_date date not null,
  reason text not null check (reason in ('block', 'conflict', 'manual_skip')),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (clinic_id, series_id, occurrence_date),
  foreign key (clinic_id, series_id) references public.recurring_series (clinic_id, id) on delete cascade
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  service_id uuid not null,
  series_id uuid,
  occurrence_date date,
  detached_from_series boolean not null default false,
  professional_resource_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  during tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'completed')),
  capacity integer not null constraint sessions_capacity_range check (capacity between 1 and 50),
  active_enrollments integer not null default 0,
  cancel_reason text check (char_length(cancel_reason) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (clinic_id, id),
  foreign key (clinic_id, service_id) references public.services (clinic_id, id),
  foreign key (clinic_id, series_id) references public.recurring_series (clinic_id, id),
  foreign key (clinic_id, professional_resource_id) references public.resources (clinic_id, id),
  constraint sessions_order check (ends_at > starts_at),
  -- Bounded length lets range lookups also bound starts_at from below
  -- (starts_at > window_start - 12h), which the btree index can use.
  constraint sessions_max_length check (ends_at - starts_at <= interval '12 hours'),
  constraint sessions_capacity_check check (active_enrollments between 0 and capacity),
  constraint sessions_series_date check ((series_id is null) = (occurrence_date is null)),
  constraint sessions_cancelled_empty check (status <> 'cancelled' or active_enrollments = 0),
  constraint sessions_series_occurrence unique (series_id, occurrence_date)
);
create index sessions_clinic_time on public.sessions (clinic_id, starts_at);
create index sessions_professional_time on public.sessions (clinic_id, professional_resource_id, starts_at);
create index sessions_service on public.sessions (clinic_id, service_id);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  session_id uuid not null,
  patient_id uuid not null,
  status text not null check (status in
    ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'expired', 'no_show')),
  -- Copy of the session's range, set and kept by trigger: the EXCLUDE below needs it.
  during tstzrange not null default 'empty',
  hold_expires_at timestamptz,
  source text not null check (source in ('admin', 'online', 'series')),
  late_cancel boolean not null default false,
  status_reason text check (char_length(status_reason) <= 200),
  status_changed_at timestamptz not null default now(),
  reschedule_token_hash bytea unique,
  reschedule_token_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (clinic_id, id),
  foreign key (clinic_id, session_id) references public.sessions (clinic_id, id),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  constraint enrollments_pending_hold check (status <> 'pending' or hold_expires_at is not null),
  constraint enrollments_token_pair check ((reschedule_token_hash is null) = (reschedule_token_expires_at is null)),
  constraint enrollments_patient_no_overlap exclude using gist (
    clinic_id with =, patient_id with =, during with &&
  ) where (status in ('pending', 'confirmed', 'checked_in', 'completed'))
);
create unique index enrollments_one_per_session on public.enrollments (session_id, patient_id)
  where status in ('pending', 'confirmed', 'checked_in');
create index enrollments_session on public.enrollments (clinic_id, session_id);
create index enrollments_patient on public.enrollments (clinic_id, patient_id, during);
create index enrollments_pending on public.enrollments (clinic_id, hold_expires_at) where status = 'pending';

create table public.series_members (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  series_id uuid not null,
  patient_id uuid not null,
  from_date date not null,
  to_date date,
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, series_id) references public.recurring_series (clinic_id, id) on delete cascade,
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id),
  constraint series_members_dates check (to_date is null or to_date >= from_date),
  constraint series_members_no_overlap exclude using gist (
    series_id with =, patient_id with =,
    daterange(from_date, coalesce(to_date, 'infinity'::date), '[]') with &&
  )
);
create index series_members_patient on public.series_members (clinic_id, patient_id);

------------------------------------------------------------------------------
-- Allocations: what each resource is busy with. Exactly one owner (a
-- session, a per-student enrollment or a block). `during` includes buffers.
------------------------------------------------------------------------------
create table public.allocations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  resource_id uuid not null,
  session_id uuid,
  enrollment_id uuid,
  block_id uuid,
  during tstzrange not null check (app.is_half_open(during)),
  -- Copy of resources.sharing = 'exclusive' (a partial EXCLUDE cannot join).
  exclusive boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, resource_id) references public.resources (clinic_id, id),
  foreign key (clinic_id, session_id) references public.sessions (clinic_id, id),
  foreign key (clinic_id, enrollment_id) references public.enrollments (clinic_id, id),
  foreign key (clinic_id, block_id) references public.blocks (clinic_id, id) on delete cascade,
  constraint allocations_one_owner check (num_nonnulls(session_id, enrollment_id, block_id) = 1),
  constraint allocations_no_overlap exclude using gist (resource_id with =, during with &&)
    where (active and exclusive)
);
create index allocations_resource_active on public.allocations (clinic_id, resource_id)
  include (during) where active;
create index allocations_session on public.allocations (clinic_id, session_id);
create index allocations_enrollment on public.allocations (clinic_id, enrollment_id);
create index allocations_block on public.allocations (clinic_id, block_id);

------------------------------------------------------------------------------
-- Invariant 1a: allocation.exclusive mirrors the resource; the resource's
-- sharing cannot change while it has future active allocations.
------------------------------------------------------------------------------
create function app.allocations_copy_sharing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  select sharing, deleted_at into r from public.resources
  where id = new.resource_id and clinic_id = new.clinic_id;
  if not found or r.deleted_at is not null then
    raise exception 'app:NOT_FOUND resource' using errcode = 'P0001';
  end if;
  new.exclusive := r.sharing = 'exclusive';
  return new;
end
$$;
-- BEFORE triggers fire in name order: the numbers make copy-then-check explicit.
create trigger allocations_10_copy_sharing before insert on public.allocations
  for each row execute function app.allocations_copy_sharing();

create function app.resources_guard_sharing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.sharing is distinct from old.sharing or new.capacity < old.capacity)
     and exists (select 1 from public.allocations a
                 where a.resource_id = old.id and a.active and upper(a.during) > now()) then
    raise exception 'app:CONFLICT resource has future allocations' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger resources_guard_sharing before update of sharing, capacity on public.resources
  for each row execute function app.resources_guard_sharing();

------------------------------------------------------------------------------
-- Invariant 2: shared resources. Lock the resource row (serializes concurrent
-- bookings of that resource), then compute the highest simultaneous use over
-- the new range. Blocks take the whole resource.
------------------------------------------------------------------------------
create function app.allocations_check_shared_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cap integer;
  peak integer;
begin
  if not new.active or new.exclusive then
    return new;
  end if;
  select capacity into cap from public.resources where id = new.resource_id for update;

  if new.block_id is not null then
    if exists (select 1 from public.allocations a
               where a.resource_id = new.resource_id and a.active and a.id <> new.id
                 and a.during && new.during) then
      raise exception 'app:SLOT_TAKEN resource in use' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if exists (select 1 from public.allocations a
             where a.resource_id = new.resource_id and a.active and a.block_id is not null
               and a.id <> new.id and a.during && new.during) then
    raise exception 'app:SLOT_TAKEN resource blocked' using errcode = 'P0001';
  end if;

  -- Sweep over the start points inside the new range: the peak of
  -- simultaneous allocations is reached at one of them.
  select coalesce(max(n), 0) into peak from (
    select (select count(*) from public.allocations b
            where b.resource_id = new.resource_id and b.active and b.id <> new.id
              and b.during @> p.t) + 1 as n
    from (
      select lower(new.during) as t
      union
      select lower(a.during) from public.allocations a
      where a.resource_id = new.resource_id and a.active and a.id <> new.id
        and a.during && new.during and lower(a.during) > lower(new.during)
    ) p
  ) s;
  if peak > cap then
    raise exception 'app:SLOT_TAKEN shared resource full' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger allocations_20_check_shared_capacity
  before insert or update of during, active on public.allocations
  for each row execute function app.allocations_check_shared_capacity();

------------------------------------------------------------------------------
-- Blocks become allocations: on one resource, or on every resource of the
-- clinic (holiday). A block over an active booking fails on the constraint,
-- which forces the caller to decide about the affected sessions first.
------------------------------------------------------------------------------
create function app.blocks_allocate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    delete from public.allocations where block_id = new.id;
  end if;
  insert into public.allocations (clinic_id, resource_id, block_id, during)
  select new.clinic_id, r.id, new.id, new.during
  from public.resources r
  where r.clinic_id = new.clinic_id and r.deleted_at is null
    and (new.scope = 'clinic' or r.id = new.resource_id)
  order by r.id;
  return null;
end
$$;
create trigger blocks_allocate after insert or update of during, scope, resource_id on public.blocks
  for each row execute function app.blocks_allocate();

------------------------------------------------------------------------------
-- Enrollments: copy the session range, validate the transition, keep the
-- session counter (invariant 3), release per-student allocations, and put
-- the session's professional in the patient's care team.
------------------------------------------------------------------------------
create function app.enrollment_occupies(s text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select s in ('pending', 'confirmed', 'checked_in')
$$;

create function app.enrollments_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s record;
begin
  if tg_op = 'INSERT' then
    select during, status into s from public.sessions
    where id = new.session_id and clinic_id = new.clinic_id;
    if s.status <> 'scheduled' then
      raise exception 'app:INVALID_TRANSITION session is %', s.status using errcode = 'P0001';
    end if;
    if new.status not in ('pending', 'confirmed', 'checked_in', 'completed') then
      raise exception 'app:INVALID_TRANSITION cannot start as %', new.status using errcode = 'P0001';
    end if;
    new.during := s.during;
    new.status_changed_at := now();
    return new;
  end if;

  if new.session_id <> old.session_id or new.patient_id <> old.patient_id then
    raise exception 'app:VALIDATION session and patient are fixed; cancel and re-book'
      using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status then
    -- Mirror of the domain table (src/modules/scheduling/domain/enrollment-status.ts).
    if (old.status, new.status) not in (
      ('pending', 'confirmed'), ('pending', 'cancelled'), ('pending', 'expired'),
      ('confirmed', 'checked_in'), ('confirmed', 'cancelled'), ('confirmed', 'no_show'),
      ('checked_in', 'completed'), ('no_show', 'confirmed')
    ) then
      raise exception 'app:INVALID_TRANSITION % -> %', old.status, new.status using errcode = 'P0001';
    end if;
    new.status_changed_at := now();
    if new.status <> 'pending' then
      new.hold_expires_at := null;
    end if;
  end if;
  return new;
end
$$;
create trigger enrollments_before before insert or update on public.enrollments
  for each row execute function app.enrollments_before();

create function app.enrollments_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was boolean := tg_op <> 'INSERT' and app.enrollment_occupies(old.status);
  is_now boolean := tg_op <> 'DELETE' and app.enrollment_occupies(new.status);
  pro_user uuid;
begin
  if is_now and not was then
    -- The UPDATE on the session row serializes concurrent enrollments; the
    -- CHECK on the counter rejects the one over capacity.
    update public.sessions set active_enrollments = active_enrollments + 1
    where id = new.session_id;
    if tg_op = 'UPDATE' then
      -- Undoing a no-show takes the device back (fails if someone took it).
      update public.allocations set active = true where enrollment_id = new.id and not active;
    end if;
  elsif was and not is_now then
    update public.sessions set active_enrollments = active_enrollments - 1
    where id = coalesce(new.session_id, old.session_id);
    update public.allocations set active = false
    where enrollment_id = coalesce(new.id, old.id) and active;
    -- An individual session exists for its one patient: when that booking is
    -- cancelled or expires (also by the pg_cron job), the session goes too and
    -- frees the professional and the room.
    if tg_op = 'UPDATE' and new.status in ('cancelled', 'expired') then
      update public.sessions s set status = 'cancelled',
             cancel_reason = coalesce(s.cancel_reason, 'enrollment_' || new.status)
      from public.services sv
      where s.id = new.session_id and sv.id = s.service_id and sv.modality = 'individual'
        and s.status = 'scheduled' and s.active_enrollments = 0;
    end if;
  end if;

  if tg_op = 'INSERT' then
    select r.user_id into pro_user from public.sessions s
    join public.resources r on r.id = s.professional_resource_id
    where s.id = new.session_id;
    if pro_user is not null then
      insert into public.care_team (clinic_id, patient_id, user_id)
      values (new.clinic_id, new.patient_id, pro_user)
      on conflict do nothing;
    end if;
  end if;
  return null;
end
$$;
create trigger enrollments_after after insert or update of status or delete on public.enrollments
  for each row execute function app.enrollments_after();

------------------------------------------------------------------------------
-- Sessions: moving keeps enrollments and allocations in step (the EXCLUDE
-- constraints then decide if the new time is free); cancelling frees the
-- session's resources.
------------------------------------------------------------------------------
create function app.sessions_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b record;
begin
  if new.starts_at <> old.starts_at or new.ends_at <> old.ends_at then
    if new.status <> 'scheduled' then
      raise exception 'app:INVALID_TRANSITION cannot move a % session', new.status using errcode = 'P0001';
    end if;
    select buffer_before_minutes as bb, buffer_after_minutes as ba into b
    from public.services where id = new.service_id;
    update public.enrollments set during = new.during where session_id = new.id;
    update public.allocations
    set during = tstzrange(new.starts_at - make_interval(mins => b.bb),
                           new.ends_at + make_interval(mins => b.ba), '[)')
    where session_id = new.id
       or enrollment_id in (select id from public.enrollments where session_id = new.id);
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.allocations set active = false where session_id = new.id and active;
  end if;
  return null;
end
$$;
create trigger sessions_after_update after update of starts_at, ends_at, status on public.sessions
  for each row execute function app.sessions_after_update();

------------------------------------------------------------------------------
-- Expired holds (docs/database.md §4, "Pedidos pendentes e o prazo"). Called
-- at the start of every booking transaction for the resources involved, and
-- by pg_cron for the rest. Idempotent. Credit reversal joins in Phase 4.
------------------------------------------------------------------------------
create function app.expire_stale_holds(p_clinic uuid, p_resources uuid[], p_now timestamptz)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  perform set_config('app.actor', 'system', true);
  with stale as (
    select e.id from public.enrollments e
    where e.status = 'pending' and e.hold_expires_at <= p_now
      and (p_clinic is null or e.clinic_id = p_clinic)
      and (p_resources is null or exists (
        select 1 from public.allocations a
        where a.active and a.resource_id = any (p_resources)
          and (a.enrollment_id = e.id or a.session_id = e.session_id)))
    for update of e skip locked
  )
  update public.enrollments e set status = 'expired', status_reason = 'hold_expired'
  from stale where e.id = stale.id;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function app.expire_stale_holds(uuid, uuid[], timestamptz) from public;
grant execute on function app.expire_stale_holds(uuid, uuid[], timestamptz) to authenticated, service_role;

------------------------------------------------------------------------------
-- Common triggers and audit
------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['equipment_types', 'resources', 'services', 'working_hours', 'blocks',
                           'recurring_series', 'sessions', 'enrollments'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s
                    for each row execute function app.set_updated_at()', t);
    execute format('create trigger %1$s_version before update on public.%1$s
                    for each row execute function app.bump_version()', t);
  end loop;
  -- Allocations are derived from sessions, enrollments and blocks, which are
  -- audited; auditing them too would only add noise.
  foreach t in array array['equipment_types', 'resources', 'services', 'service_requirements',
                           'working_hours', 'schedule_exceptions', 'blocks', 'recurring_series',
                           'series_exceptions', 'series_members', 'sessions'] loop
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                    for each row execute function app.audit_row()', t);
  end loop;
end
$$;
-- Never copy the token hash into the audit diff.
create trigger enrollments_audit after insert or update or delete on public.enrollments
  for each row execute function app.audit_row('reschedule_token_hash');

------------------------------------------------------------------------------
-- RLS. Matrix in docs/security.md §1:
--   catalog (services, resources, types, requirements): everyone on the staff
--     reads, the owner writes;
--   hours, exceptions, blocks, series, sessions, enrollments: owner and
--     reception everything, a therapist only their own professional resource;
--   allocations: staff read (needed to find free times; no personal data).
------------------------------------------------------------------------------
create function app.is_own_resource(p_resource_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.resources r
    where r.id = p_resource_id and r.clinic_id = app.current_clinic_id()
      and r.user_id = auth.uid() and r.deleted_at is null
  ) and app.has_role('therapist')
$$;

create function app.is_own_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions s
    where s.id = p_session_id and s.clinic_id = app.current_clinic_id()
      and app.is_own_resource(s.professional_resource_id)
  )
$$;

create function app.may_schedule(p_resource_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select app.is_front_desk() or app.is_own_resource(p_resource_id)
$$;

revoke all on function app.is_own_resource(uuid), app.is_own_session(uuid) from public;
grant execute on function app.is_own_resource(uuid), app.is_own_session(uuid), app.may_schedule(uuid),
  app.is_half_open(tstzrange), app.minutes_of(time), app.enrollment_occupies(text)
  to authenticated, service_role;
revoke all on function app.allocations_copy_sharing(), app.resources_guard_sharing(),
  app.allocations_check_shared_capacity(), app.blocks_allocate(), app.enrollments_before(),
  app.enrollments_after(), app.sessions_after_update() from public;

do $$
declare
  t text;
begin
  foreach t in array array['equipment_types', 'resources', 'services', 'service_requirements',
                           'working_hours', 'schedule_exceptions', 'blocks', 'recurring_series',
                           'series_exceptions', 'series_members', 'sessions', 'enrollments',
                           'allocations'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate on public.%I from authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;

  -- Catalog: staff read, owner writes.
  foreach t in array array['equipment_types', 'resources', 'services', 'service_requirements'] loop
    execute format($p$create policy %1$s_select on public.%1$s for select to authenticated
      using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()))$p$, t);
    execute format($p$create policy %1$s_write on public.%1$s for all to authenticated
      using (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')))
      with check (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')))$p$, t);
  end loop;
end
$$;
-- Soft delete only for the historic catalog.
revoke delete on public.equipment_types, public.resources, public.services from authenticated;

-- Hours and exceptions: per resource.
create policy working_hours_select on public.working_hours for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy working_hours_write on public.working_hours for all to authenticated
  using (clinic_id = (select app.current_clinic_id()) and app.may_schedule(resource_id))
  with check (clinic_id = (select app.current_clinic_id()) and app.may_schedule(resource_id));
create policy schedule_exceptions_select on public.schedule_exceptions for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy schedule_exceptions_write on public.schedule_exceptions for all to authenticated
  using (clinic_id = (select app.current_clinic_id()) and app.may_schedule(resource_id))
  with check (clinic_id = (select app.current_clinic_id()) and app.may_schedule(resource_id));

-- Blocks: clinic-wide ones only for the front desk.
create policy blocks_select on public.blocks for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy blocks_write on public.blocks for all to authenticated
  using (clinic_id = (select app.current_clinic_id())
         and ((select app.is_front_desk()) or (scope = 'resource' and app.is_own_resource(resource_id))))
  with check (clinic_id = (select app.current_clinic_id())
         and ((select app.is_front_desk()) or (scope = 'resource' and app.is_own_resource(resource_id))));

-- Series and their children.
create policy recurring_series_select on public.recurring_series for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)));
create policy recurring_series_write on public.recurring_series for all to authenticated
  using (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)))
  with check (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)));
revoke delete on public.recurring_series from authenticated;

create function app.may_schedule_series(p_series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.recurring_series s
    where s.id = p_series_id and s.clinic_id = app.current_clinic_id()
      and app.may_schedule(s.professional_resource_id)
  )
$$;
revoke all on function app.may_schedule_series(uuid) from public;
grant execute on function app.may_schedule_series(uuid) to authenticated, service_role;

create policy series_exceptions_rw on public.series_exceptions for all to authenticated
  using (clinic_id = (select app.current_clinic_id()) and app.may_schedule_series(series_id))
  with check (clinic_id = (select app.current_clinic_id()) and app.may_schedule_series(series_id));
create policy series_members_rw on public.series_members for all to authenticated
  using (clinic_id = (select app.current_clinic_id()) and app.may_schedule_series(series_id))
  with check (clinic_id = (select app.current_clinic_id()) and app.may_schedule_series(series_id));

-- Sessions and enrollments: nothing is deleted, only cancelled.
create policy sessions_select on public.sessions for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)));
create policy sessions_insert on public.sessions for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)));
create policy sessions_update on public.sessions for update to authenticated
  using (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)))
  with check (clinic_id = (select app.current_clinic_id()) and ((select app.is_front_desk()) or app.is_own_resource(professional_resource_id)));
revoke delete on public.sessions, public.enrollments from authenticated;

create policy enrollments_select on public.enrollments for select to authenticated
  using (clinic_id = (select app.current_clinic_id())
         and ((select app.is_front_desk()) or app.is_own_session(session_id)));
create policy enrollments_insert on public.enrollments for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id())
         and ((select app.is_front_desk()) or app.is_own_session(session_id)));
create policy enrollments_update on public.enrollments for update to authenticated
  using (clinic_id = (select app.current_clinic_id())
         and ((select app.is_front_desk()) or app.is_own_session(session_id)))
  with check (clinic_id = (select app.current_clinic_id()));

-- Allocations: read by staff; written for resources the user may schedule.
create policy allocations_select on public.allocations for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy allocations_insert on public.allocations for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id()) and (select app.is_staff())
              and ((select app.is_front_desk())
                   or app.is_own_session(session_id)
                   or app.is_own_session((select e.session_id from public.enrollments e
                                          where e.id = enrollment_id))));
create policy allocations_update on public.allocations for update to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_front_desk()))
  with check (clinic_id = (select app.current_clinic_id()));
revoke delete on public.allocations from authenticated;

------------------------------------------------------------------------------
-- pg_cron: expire stale holds every 5 minutes (when available).
------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'expire-holds';
    perform cron.schedule('expire-holds', '*/5 * * * *',
      'select app.expire_stale_holds(null, null, now())');
  end if;
end
$$;
