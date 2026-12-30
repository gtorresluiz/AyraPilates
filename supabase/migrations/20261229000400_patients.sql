-- Patients and care team (docs/database.md §1.3, docs/security.md §1–2).
--
-- * CPF is never stored in clear: cpf_enc (AES-256-GCM, done by the app,
--   ADR-0006) plus cpf_hmac for exact search and uniqueness.
-- * The audit trigger hides every personal field: the log says that the
--   phone changed, not the old and new numbers.
-- * Therapists see only patients in their care team.

------------------------------------------------------------------------------
-- Accent-insensitive search. unaccent() is only STABLE (it reads a
-- dictionary chosen by search_path); with the dictionary fixed it is safe to
-- mark the wrapper IMMUTABLE, which a generated column requires.
------------------------------------------------------------------------------
create function app.f_unaccent(text) returns text
language sql immutable parallel safe strict set search_path = '' as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, $1)
$$;
grant execute on function app.f_unaccent(text) to authenticated, service_role;
-- Supabase already grants this; stated here so the migration does not rely on it.
grant usage on schema extensions to authenticated, service_role;

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 200),
  search_name text generated always as (app.f_unaccent(lower(full_name))) stored,
  email text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  birth_date date check (birth_date > date '1900-01-01'),
  cpf_enc bytea,
  cpf_key_version smallint,
  cpf_hmac bytea,
  origin text check (origin in ('instagram', 'indicacao', 'google', 'site', 'passou_em_frente', 'outro')),
  user_id uuid references auth.users (id) on delete set null,
  clinical_retention_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  anonymized_at timestamptz,
  unique (clinic_id, id),
  constraint patients_cpf_all_or_nothing check (
    (cpf_enc is null) = (cpf_hmac is null) and (cpf_enc is null) = (cpf_key_version is null)
  ),
  constraint patients_contact_required check (
    anonymized_at is not null or email is not null or phone_e164 is not null
  )
);

create unique index patients_cpf_unique on public.patients (clinic_id, cpf_hmac)
  where deleted_at is null and cpf_hmac is not null;
create index patients_search_name on public.patients using gin (search_name extensions.gin_trgm_ops);
create index patients_phone on public.patients (clinic_id, phone_e164) where deleted_at is null;
create index patients_email on public.patients (clinic_id, lower(email)) where deleted_at is null;
create unique index patients_user on public.patients (clinic_id, user_id) where user_id is not null;

create trigger patients_updated_at before update on public.patients
  for each row execute function app.set_updated_at();
create trigger patients_version before update on public.patients
  for each row execute function app.bump_version();
create trigger patients_audit after insert or update or delete on public.patients
  for each row execute function app.audit_row(
    'full_name', 'search_name', 'email', 'phone_e164', 'birth_date', 'cpf_enc', 'cpf_hmac'
  );

------------------------------------------------------------------------------
-- Care team: the therapists who treat (or are assigned to) the patient.
-- Filled by trigger when a therapist's session gets the patient enrolled,
-- and by the owner by hand.
------------------------------------------------------------------------------
create table public.care_team (
  clinic_id uuid not null references public.clinics (id) on delete restrict,
  patient_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (clinic_id, patient_id, user_id),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id) on delete cascade
);
create index care_team_user on public.care_team (clinic_id, user_id);

create trigger care_team_audit after insert or update or delete on public.care_team
  for each row execute function app.audit_row();

create function app.is_care_team(p_patient_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.care_team c
    where c.clinic_id = app.current_clinic_id()
      and c.patient_id = p_patient_id
      and c.user_id = auth.uid()
  )
$$;

create function app.is_front_desk() returns boolean
language sql stable set search_path = '' as $$
  select app.has_role('owner') or app.has_role('receptionist')
$$;

-- A therapist who registers a patient becomes part of the care team, so
-- the row they just created stays visible to them.
create function app.patients_add_creator() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.has_role('therapist') and not app.is_front_desk() then
    insert into public.care_team (clinic_id, patient_id, user_id)
    values (new.clinic_id, new.id, auth.uid())
    on conflict do nothing;
  end if;
  return null;
end
$$;
create trigger patients_add_creator after insert on public.patients
  for each row execute function app.patients_add_creator();

revoke all on function app.is_care_team(uuid) from public;
revoke all on function app.patients_add_creator() from public;
grant execute on function app.is_care_team(uuid), app.is_front_desk() to authenticated, service_role;

------------------------------------------------------------------------------
-- Privileges and RLS
------------------------------------------------------------------------------
revoke all on public.patients, public.care_team from anon;
revoke delete, truncate on public.patients from authenticated;
revoke update, truncate on public.care_team from authenticated;

alter table public.patients enable row level security;
alter table public.patients force row level security;
alter table public.care_team enable row level security;
alter table public.care_team force row level security;

create policy patients_select on public.patients for select to authenticated
  using (
    clinic_id = (select app.current_clinic_id())
    and ((select app.is_front_desk()) or ((select app.has_role('therapist')) and app.is_care_team(id)))
  );
create policy patients_insert on public.patients for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy patients_update on public.patients for update to authenticated
  using (
    clinic_id = (select app.current_clinic_id())
    and ((select app.is_front_desk()) or ((select app.has_role('therapist')) and app.is_care_team(id)))
  )
  with check (clinic_id = (select app.current_clinic_id()));

create policy care_team_select on public.care_team for select to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.is_staff()));
create policy care_team_owner_insert on public.care_team for insert to authenticated
  with check (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')));
create policy care_team_owner_delete on public.care_team for delete to authenticated
  using (clinic_id = (select app.current_clinic_id()) and (select app.has_role('owner')));
