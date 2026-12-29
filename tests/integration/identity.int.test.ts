import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { auditTrail, teamDirectory } from '@/modules/identity'
import { admin, closeAll, createClinic, createUser, db, staff } from '../helpers/fixtures'

afterAll(closeAll)

const dir = (claims: Awaited<ReturnType<typeof staff>>['claims']) =>
  teamDirectory({ db: db(), claims, correlationId: randomUUID() })

const membershipOf = async (clinicId: string, userId: string) => {
  const [m] = await admin()<{ id: string; revoked_at: Date | null }[]>`
    select id, revoked_at from public.memberships where clinic_id = ${clinicId} and user_id = ${userId}`
  return m!
}

describe('team directory (under RLS, as the acting user)', () => {
  let clinic: string
  beforeEach(async () => {
    clinic = await createClinic()
  })

  it('owner adds a member; the insert is audited by trigger with the owner as actor', async () => {
    const owner = await staff(clinic, 'owner')
    const newcomer = await createUser()
    const r = await dir(owner.claims).addMember({
      userId: newcomer,
      role: 'therapist',
      fullName: 'Nova Pessoa',
      crefito: '123456-F',
    })
    expect(r.ok).toBe(true)
    const [audit] = await admin()<{ actor_user_id: string }[]>`
      select actor_user_id from public.audit_log
       where entity_type = 'memberships' and action = 'create' and entity_id = ${r.ok ? r.value.membershipId : ''}`
    expect(audit?.actor_user_id).toBe(owner.userId)
  })

  it('adding the same active role twice is a CONFLICT, not a crash', async () => {
    const owner = await staff(clinic, 'owner')
    const u = await createUser()
    await dir(owner.claims).addMember({ userId: u, role: 'receptionist', fullName: 'Pessoa' })
    const again = await dir(owner.claims).addMember({
      userId: u,
      role: 'receptionist',
      fullName: 'Pessoa',
    })
    expect(again.ok || again.error.code).toBe('CONFLICT')
  })

  it('non-owners cannot add members or look up accounts', async () => {
    const reception = await staff(clinic, 'receptionist')
    const u = await createUser()
    const r = await dir(reception.claims).addMember({
      userId: u,
      role: 'owner',
      fullName: 'Intrusa',
    })
    expect(r.ok || r.error.code).toBe('FORBIDDEN')
    await expect(dir(reception.claims).userIdByEmail('x@exemplo.test')).rejects.toThrow()
  })

  it('owner without MFA (aal1) is treated as not owner', async () => {
    const owner = await staff(clinic, 'owner', 'aal1')
    const u = await createUser()
    const r = await dir(owner.claims).addMember({
      userId: u,
      role: 'receptionist',
      fullName: 'Pessoa',
    })
    expect(r.ok || r.error.code).toBe('FORBIDDEN')
  })

  it('owner finds an existing account by e-mail, case-insensitively', async () => {
    const owner = await staff(clinic, 'owner')
    const email = `${randomUUID()}@exemplo.test`
    const u = await createUser(email)
    expect(await dir(owner.claims).userIdByEmail(email.toUpperCase())).toBe(u)
    expect(await dir(owner.claims).userIdByEmail('ninguem@exemplo.test')).toBeNull()
  })

  it('revoking ends access and deletes the sessions of the person', async () => {
    const owner = await staff(clinic, 'owner')
    const reception = await staff(clinic, 'receptionist')
    await admin()`insert into auth.sessions (id, user_id) values (gen_random_uuid(), ${reception.userId}), (gen_random_uuid(), ${reception.userId})`
    const m = await membershipOf(clinic, reception.userId)

    const r = await dir(owner.claims).revoke(m.id)
    expect(r).toEqual({ ok: true, value: { userId: reception.userId } })
    expect((await membershipOf(clinic, reception.userId)).revoked_at).not.toBeNull()
    const [s] = await admin()<
      { n: number }[]
    >`select count(*)::int as n from auth.sessions where user_id = ${reception.userId}`
    expect(s!.n).toBe(0)
    const [ev] = await admin()<{ n: number }[]>`
      select count(*)::int as n from public.audit_log where action = 'revoke' and entity_id = ${m.id}`
    expect(ev!.n).toBe(1)
  })

  it('keeps sessions when the person still has another active membership', async () => {
    const owner = await staff(clinic, 'owner')
    const both = await staff(clinic, 'receptionist')
    const other = await createClinic()
    await admin()`insert into public.memberships (clinic_id, user_id, role) values (${other}, ${both.userId}, 'receptionist')`
    await admin()`insert into auth.sessions (id, user_id) values (gen_random_uuid(), ${both.userId})`
    await dir(owner.claims).revoke((await membershipOf(clinic, both.userId)).id)
    const [s] = await admin()<
      { n: number }[]
    >`select count(*)::int as n from auth.sessions where user_id = ${both.userId}`
    expect(s!.n).toBe(1)
  })

  it('never revokes the last owner', async () => {
    const owner = await staff(clinic, 'owner')
    const r = await dir(owner.claims).revoke((await membershipOf(clinic, owner.userId)).id)
    expect(r.ok || r.error.code).toBe('CONFLICT')
    expect((await membershipOf(clinic, owner.userId)).revoked_at).toBeNull()
  })

  it('two owners revoking each other at once leave exactly one owner', async () => {
    const a = await staff(clinic, 'owner')
    const b = await staff(clinic, 'owner')
    const [ma, mb] = await Promise.all([
      membershipOf(clinic, a.userId),
      membershipOf(clinic, b.userId),
    ])
    const results = await Promise.allSettled([
      dir(a.claims).revoke(mb.id),
      dir(b.claims).revoke(ma.id),
    ])
    const [n] = await admin()<{ n: number }[]>`
      select count(*)::int as n from public.memberships where clinic_id = ${clinic} and role = 'owner' and revoked_at is null`
    expect(n!.n).toBe(1)
    expect(results.some((r) => r.status === 'fulfilled' && r.value.ok)).toBe(true)
  })

  it('cannot revoke a membership of another clinic (NOT_FOUND) or as non-owner (FORBIDDEN)', async () => {
    const owner = await staff(clinic, 'owner')
    const other = await createClinic()
    const foreign = await staff(other, 'receptionist')
    const r1 = await dir(owner.claims).revoke((await membershipOf(other, foreign.userId)).id)
    expect(r1.ok || r1.error.code).toBe('NOT_FOUND')

    const reception = await staff(clinic, 'receptionist')
    const r2 = await dir(reception.claims).revoke((await membershipOf(clinic, owner.userId)).id)
    expect(r2.ok || r2.error.code).toBe('FORBIDDEN')
  })

  it('records explicit login events with the session actor', async () => {
    const reception = await staff(clinic, 'receptionist')
    await auditTrail({ db: db(), claims: reception.claims, correlationId: randomUUID() }).record(
      'login',
      'session',
    )
    const [ev] = await admin()<{ actor_user_id: string; clinic_id: string }[]>`
      select actor_user_id, clinic_id from public.audit_log where action = 'login' and actor_user_id = ${reception.userId}`
    expect(ev).toEqual({ actor_user_id: reception.userId, clinic_id: clinic })
  })
})

describe('listActiveTeam', () => {
  it('owner sees the whole active team; others see only themselves; revoked are hidden', async () => {
    const { listActiveTeam } = await import('@/modules/identity')
    const clinic = await createClinic()
    const owner = await staff(clinic, 'owner')
    const reception = await staff(clinic, 'receptionist')
    const gone = await staff(clinic, 'therapist')
    await admin()`update public.memberships set revoked_at = now() where user_id = ${gone.userId}`
    const scope = (claims: typeof owner.claims) => ({
      db: db(),
      claims,
      correlationId: randomUUID(),
    })

    const all = await listActiveTeam(scope(owner.claims))
    expect(all.map((m) => m.userId).sort()).toEqual([owner.userId, reception.userId].sort())
    const mine = await listActiveTeam(scope(reception.claims))
    expect(mine.map((m) => m.userId)).toEqual([reception.userId])
  })
})
