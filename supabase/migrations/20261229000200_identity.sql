-- Identity operations that must be atomic or need to touch auth.*.
-- Each function re-checks the caller's role from memberships (has_role), takes
-- clinic and actor from the verified session, and never trusts arguments for
-- authorization.

-- Owner-only lookup used when inviting someone who already has an account
-- (e.g. a former team member). Reveals existence only to the clinic owner.
create function app.user_id_by_email(p_email text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_role('owner') then
    raise exception 'app:FORBIDDEN' using errcode = 'P0001';
  end if;
  return (select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1);
end
$$;

-- Revokes a membership and ends every session of that person, in one
-- transaction. Refuses to remove the last active owner. Access ends at once
-- (policies read memberships); deleting auth.sessions also kills refresh
-- tokens, so no new access token can be minted.
create function app.revoke_membership(p_membership_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_clinic uuid := app.current_clinic_id();
  v_target public.memberships%rowtype;
  v_owners integer;
begin
  if not app.has_role('owner') then
    raise exception 'app:FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_target from public.memberships
   where id = p_membership_id and clinic_id = v_clinic and revoked_at is null
   for update;
  if not found then
    raise exception 'app:NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_target.role = 'owner' then
    -- Lock every active owner row so two owners cannot revoke each other at once.
    perform 1 from public.memberships
     where clinic_id = v_clinic and role = 'owner' and revoked_at is null
     for update;
    select count(*) into v_owners from public.memberships
     where clinic_id = v_clinic and role = 'owner' and revoked_at is null;
    if v_owners <= 1 then
      raise exception 'app:CONFLICT last owner' using errcode = 'P0001';
    end if;
  end if;

  update public.memberships set revoked_at = now() where id = v_target.id;

  -- Only end sessions if no other active membership remains in any clinic.
  if not exists (
    select 1 from public.memberships
     where user_id = v_target.user_id and revoked_at is null
  ) then
    delete from auth.sessions where user_id = v_target.user_id;
  end if;

  perform app.audit_event('revoke', 'memberships', v_target.id::text, null);
  return v_target.user_id;
end
$$;

revoke all on function app.user_id_by_email(text) from public;
revoke all on function app.revoke_membership(uuid) from public;
grant execute on function app.user_id_by_email(text) to authenticated;
grant execute on function app.revoke_membership(uuid) to authenticated;
