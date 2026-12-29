-- Foundation: extensions, helper schema, tenancy, identity, audit,
-- idempotency and rate limiting. See docs/database.md and docs/security.md.
--
-- Conventions enforced here and in every later migration:
--   * every business table has clinic_id, unique (clinic_id, id) and composite FKs;
--   * RLS enabled AND forced on every table in public;
--   * anon has no table privileges at all (public flows go through narrow
--     security definer functions);
--   * authorization uses memberships (immediate revocation), not JWT role claims.

------------------------------------------------------------------------------
-- Extensions (Supabase keeps them in the "extensions" schema)
------------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pgcrypto with schema extensions;

------------------------------------------------------------------------------
-- Login role for the application's user-scoped connection.
-- NOINHERIT: by itself it has no privileges; it can only SET ROLE to
-- authenticated or anon, so forgetting the role switch fails closed.
-- The password is set per environment, outside migrations (docs/operations.md).
------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user noinherit nologin;
  end if;
end
$$;
grant authenticated to app_user;
grant anon to app_user;

-- Supabase grants everything on new public objects to anon by default.
-- We revoke it: anon reaches data only through explicit functions.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke all on functions from public;

------------------------------------------------------------------------------
-- Helper schema (not exposed through the Data API)
------------------------------------------------------------------------------
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, anon, service_role;

create type public.app_role as enum ('owner', 'receptionist', 'therapist');

------------------------------------------------------------------------------
-- Generic triggers
------------------------------------------------------------------------------
create function app.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Optimistic concurrency: callers update with "where version = :expected";
-- the trigger bumps it so a second writer with the old version matches 0 rows.
create function app.bump_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end
$$;

create function app.forbid_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'app:FORBIDDEN % on % is not allowed (append-only)', tg_op, tg_table_name
    using errcode = 'P0001';
end
$$;

------------------------------------------------------------------------------
-- Tenancy
------------------------------------------------------------------------------
create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique constraint clinics_slug_format check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null constraint clinics_name_length check (char_length(name) between 1 and 200),
  timezone text not null default 'America/Sao_Paulo',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create function app.validate_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'app:VALIDATION invalid time zone %', new.timezone using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger clinics_validate_timezone before insert or update of timezone on public.clinics
  for each row execute function app.validate_timezone();
create trigger clinics_updated_at before update on public.clinics
  for each row execute function app.set_updated_at();
create trigger clinics_version before update on public.clinics
  for each row execute function app.bump_version();

create table public.clinic_settings (
  clinic_id uuid primary key references public.clinics (id) on delete restrict,
  min_lead_minutes integer not null default 120 check (min_lead_minutes between 0 and 10080),
  max_lead_days integer not null default 60 check (max_lead_days between 1 and 365),
  cancel_deadline_hours integer not null default 24 check (cancel_deadline_hours between 0 and 168),
  late_cancel_effect text not null default 'consume' check (late_cancel_effect in ('consume', 'refund')),
  no_show_effect text not null default 'consume' check (no_show_effect in ('consume', 'refund')),
  makeup_validity_days integer not null default 30 check (makeup_validity_days between 0 and 365),
  slot_granularity_minutes integer not null default 30
    check (slot_granularity_minutes in (5, 10, 15, 20, 30, 60)),
  waitlist_enabled boolean not null default true,
  clinical_retention_years integer not null default 20 check (clinical_retention_years >= 5),
  -- false until the owner reviews the defaults (docs/content-gaps.md).
  defaults_confirmed boolean not null default false,
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create trigger clinic_settings_updated_at before update on public.clinic_settings
  for each row execute function app.set_updated_at();
create trigger clinic_settings_version before update on public.clinic_settings
  for each row execute function app.bump_version();

------------------------------------------------------------------------------
-- Identity
------------------------------------------------------------------------------
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (clinic_id, id)
);

create unique index memberships_one_active_role
  on public.memberships (clinic_id, user_id, role) where revoked_at is null;
create index memberships_user on public.memberships (user_id) where revoked_at is null;

create table public.staff_profiles (
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 200),
  -- Required to sign clinical records (COFFITO 414/2012); enforced where used.
  crefito text check (crefito ~ '^[0-9]{1,7}-?[A-Z]?$'),
  crefito_region text check (crefito_region ~ '^[0-9]{1,2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  primary key (clinic_id, user_id)
);

create trigger staff_profiles_updated_at before update on public.staff_profiles
  for each row execute function app.set_updated_at();
create trigger staff_profiles_version before update on public.staff_profiles
  for each row execute function app.bump_version();

------------------------------------------------------------------------------
-- Request context helpers. All read the verified JWT claims that the server
-- sets per transaction (request.jwt.claims), exactly like PostgREST does.
------------------------------------------------------------------------------
create function app.current_user_id() returns uuid
language sql stable set search_path = '' as $$
  select auth.uid()
$$;

create function app.current_clinic_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif(auth.jwt() ->> 'clinic_id', '')::uuid
$$;

create function app.is_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- True when the current user holds the role in the current clinic, the
-- membership is not revoked and, for owner/therapist, the session passed MFA.
-- security definer: reads memberships without recursing into its RLS.
create function app.has_role(wanted public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    where m.user_id = auth.uid()
      and m.clinic_id = app.current_clinic_id()
      and m.role = wanted
      and m.revoked_at is null
  )
  and (wanted = 'receptionist' or app.is_aal2())
$$;

create function app.is_staff() returns boolean
language sql stable set search_path = '' as $$
  select app.has_role('owner') or app.has_role('receptionist') or app.has_role('therapist')
$$;

revoke all on function app.has_role(public.app_role) from public;
grant execute on all functions in schema app to authenticated, service_role;

------------------------------------------------------------------------------
-- Audit (append-only). Mutations are captured by trigger so no code path can
-- forget them; reads and exports go through app.audit_event().
------------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid references public.clinics (id) on delete restrict,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  actor_kind text not null check (actor_kind in ('user', 'system', 'anonymous')),
  action text not null
    check (action in ('create', 'update', 'delete', 'read', 'export', 'login', 'logout',
                      'mfa', 'invite', 'revoke', 'transition', 'system')),
  entity_type text not null check (char_length(entity_type) <= 80),
  entity_id text check (char_length(entity_id) <= 200),
  changed_fields text[],
  -- Never clinical content: tables pass their sensitive columns to the trigger.
  diff jsonb,
  correlation_id uuid
);

create index audit_log_clinic_time on public.audit_log (clinic_id, occurred_at desc);
create index audit_log_entity on public.audit_log (clinic_id, entity_type, entity_id);

create trigger audit_log_no_update before update on public.audit_log
  for each row execute function app.forbid_mutation();
create trigger audit_log_no_delete before delete on public.audit_log
  for each row execute function app.forbid_mutation();

create function app.current_correlation_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('app.correlation_id', true), '')::uuid
$$;

create function app.actor_kind() returns text
language sql stable set search_path = '' as $$
  select case
    when auth.uid() is not null then 'user'
    when current_setting('app.actor', true) = 'system' then 'system'
    else 'anonymous'
  end
$$;

-- Generic mutation audit. TG_ARGV: columns whose values must never be copied
-- (encrypted or sensitive); their names still appear in changed_fields.
create function app.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  hidden text[] := coalesce(tg_argv::text[], '{}');
  old_j jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  changed text[];
  diff jsonb := '{}'::jsonb;
  k text;
  row_j jsonb := coalesce(new_j, old_j);
begin
  select coalesce(array_agg(key order by key), '{}') into changed
  from (
    select key from jsonb_each(coalesce(new_j, '{}'::jsonb))
    union
    select key from jsonb_each(coalesce(old_j, '{}'::jsonb))
  ) keys
  where (new_j -> key) is distinct from (old_j -> key)
    and key not in ('updated_at', 'version');

  foreach k in array changed loop
    if k = any (hidden) then
      diff := diff || jsonb_build_object(k, '[hidden]');
    else
      diff := diff || jsonb_build_object(k, jsonb_build_object('old', old_j -> k, 'new', new_j -> k));
    end if;
  end loop;

  if tg_op = 'UPDATE' and cardinality(changed) = 0 then
    return null;
  end if;

  insert into public.audit_log
    (clinic_id, actor_user_id, actor_kind, action, entity_type, entity_id,
     changed_fields, diff, correlation_id)
  values (
    nullif(row_j ->> 'clinic_id', '')::uuid,
    auth.uid(),
    app.actor_kind(),
    lower(case tg_op when 'INSERT' then 'create' else tg_op end),
    tg_table_name,
    coalesce(row_j ->> 'id', row_j ->> 'user_id'),
    changed,
    diff,
    app.current_correlation_id()
  );
  return null;
end
$$;

-- Explicit events (reads of clinical records, exports, logins). The actor is
-- taken from the session, never from arguments, so it cannot be spoofed.
create function app.audit_event(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_fields text[] default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_action not in ('read', 'export', 'login', 'logout', 'mfa', 'invite', 'revoke', 'transition', 'system') then
    raise exception 'app:VALIDATION invalid audit action %', p_action using errcode = 'P0001';
  end if;
  insert into public.audit_log
    (clinic_id, actor_user_id, actor_kind, action, entity_type, entity_id, changed_fields, correlation_id)
  values (app.current_clinic_id(), auth.uid(), app.actor_kind(), p_action, p_entity_type,
          p_entity_id, p_fields, app.current_correlation_id());
end
$$;

revoke all on function app.audit_row() from public;
revoke all on function app.audit_event(text, text, text, text[]) from public;
grant execute on function app.audit_event(text, text, text, text[]) to authenticated, service_role;

create trigger clinics_audit after insert or update or delete on public.clinics
  for each row execute function app.audit_row();
create trigger clinic_settings_audit after insert or update or delete on public.clinic_settings
  for each row execute function app.audit_row();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function app.audit_row();
create trigger staff_profiles_audit after insert or update or delete on public.staff_profiles
  for each row execute function app.audit_row();

------------------------------------------------------------------------------
-- Idempotency keys (invariant 6)
------------------------------------------------------------------------------
create table public.idempotency_keys (
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  scope text not null check (char_length(scope) <= 80),
  key text not null check (char_length(key) between 8 and 200),
  request_hash bytea not null,
  response jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  constraint idempotency_keys_pkey primary key (clinic_id, scope, key)
);
create index idempotency_keys_expiry on public.idempotency_keys (expires_at);

------------------------------------------------------------------------------
-- Rate limiting (ADR-0009). Unlogged: losing counters on crash is acceptable.
-- Reached only through app.rate_limit_hit(); no direct grants.
------------------------------------------------------------------------------
create unlogged table public.rate_limits (
  bucket text not null check (char_length(bucket) <= 200),
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);

-- Fixed window counter. Returns true when the call is allowed.
create function app.rate_limit_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'app:VALIDATION invalid rate limit' using errcode = 'P0001';
  end if;
  insert into public.rate_limits as r (bucket, window_start, hits)
  values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into n;
  return n <= p_limit;
end
$$;

revoke all on function app.rate_limit_hit(text, integer, integer) from public;
grant execute on function app.rate_limit_hit(text, integer, integer) to anon, authenticated, service_role;

create function app.purge_expired() returns void
language sql security definer set search_path = '' as $$
  delete from public.idempotency_keys where expires_at < now();
  delete from public.rate_limits where window_start < now() - interval '1 day';
$$;
revoke all on function app.purge_expired() from public;

------------------------------------------------------------------------------
-- Custom Access Token Hook: adds clinic_id to the JWT. Roles are NOT put in
-- the token for authorization; policies read memberships.
------------------------------------------------------------------------------
create function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  claims jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  cid uuid;
begin
  select m.clinic_id into cid
  from public.memberships m
  where m.user_id = (event ->> 'user_id')::uuid and m.revoked_at is null
  order by m.created_at
  limit 1;

  if cid is not null then
    claims := jsonb_set(claims, '{clinic_id}', to_jsonb(cid::text));
  else
    claims := claims - 'clinic_id';
  end if;
  return jsonb_set(event, '{claims}', claims);
end
$$;

revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
grant select on public.memberships to supabase_auth_admin;

------------------------------------------------------------------------------
-- Privileges and RLS
------------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on public.audit_log from authenticated;
revoke truncate on all tables in schema public from authenticated, service_role;
grant select on public.audit_log to authenticated;
revoke all on public.rate_limits from authenticated;

alter table public.clinics enable row level security;
alter table public.clinics force row level security;
alter table public.clinic_settings enable row level security;
alter table public.clinic_settings force row level security;
alter table public.memberships enable row level security;
alter table public.memberships force row level security;
alter table public.staff_profiles enable row level security;
alter table public.staff_profiles force row level security;
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
alter table public.idempotency_keys enable row level security;
alter table public.idempotency_keys force row level security;
alter table public.rate_limits enable row level security;
alter table public.rate_limits force row level security;

-- clinics
create policy clinics_select on public.clinics for select to authenticated
  using (id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy clinics_update on public.clinics for update to authenticated
  using (id = (select app.current_clinic_id()) and (select app.has_role('owner')))
  with check (id = (select app.current_clinic_id()));

-- clinic_settings
create policy clinic_settings_select on public.clinic_settings for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy clinic_settings_update on public.clinic_settings for update to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')))
  with check (clinic_id = (select app.current_clinic_id()));

-- memberships: the owner manages; everyone sees their own rows.
create policy memberships_select on public.memberships for select to authenticated
  using (
    clinic_id = (select app.current_clinic_id())
    and (user_id = (select auth.uid()) or (select app.has_role('owner')))
  );
create policy memberships_insert on public.memberships for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')));
create policy memberships_update on public.memberships for update to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')))
  with check (clinic_id = (select app.current_clinic_id()));
revoke delete on public.memberships from authenticated;

-- staff_profiles
create policy staff_profiles_select on public.staff_profiles for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy staff_profiles_insert on public.staff_profiles for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')));
create policy staff_profiles_update on public.staff_profiles for update to authenticated
  using (
    clinic_id = (select app.current_clinic_id())
    and (user_id = (select auth.uid()) or (select app.has_role('owner')))
  )
  with check (clinic_id = (select app.current_clinic_id()));
revoke delete on public.staff_profiles from authenticated;

-- audit_log: only the owner reads; nobody writes directly.
create policy audit_log_select on public.audit_log for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')));

-- idempotency_keys: staff within the clinic (public flow uses definer functions).
create policy idempotency_keys_rw on public.idempotency_keys for all to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()))
  with check (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));

-- rate_limits: RLS on, no policies. Function-only access.
comment on table public.rate_limits is 'rls:function-only';
