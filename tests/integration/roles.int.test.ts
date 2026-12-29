import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { admin, closeAll, createClinic, db, meta, staff, expectPgError } from '../helpers/fixtures'

afterAll(closeAll)

const hasRole = (claims: Parameters<ReturnType<typeof db>['withUser']>[0], role: string) =>
  db().withUser(claims, meta(), async (tx) => {
    const r = await tx.execute<{ ok: boolean }>(
      sql`select app.has_role(${role}::public.app_role) as ok`,
    )
    return r[0]!.ok
  })

describe('app.has_role', () => {
  let clinic: string
  beforeAll(async () => {
    clinic = await createClinic()
  })

  it('owner and therapist need MFA (aal2); receptionist does not', async () => {
    const ownerAal1 = await staff(clinic, 'owner', 'aal1')
    const ownerAal2 = { ...ownerAal1.claims, aal: 'aal2' as const }
    expect(await hasRole(ownerAal1.claims, 'owner')).toBe(false)
    expect(await hasRole(ownerAal2, 'owner')).toBe(true)

    const therapist = await staff(clinic, 'therapist', 'aal1')
    expect(await hasRole(therapist.claims, 'therapist')).toBe(false)

    const reception = await staff(clinic, 'receptionist', 'aal1')
    expect(await hasRole(reception.claims, 'receptionist')).toBe(true)
  })

  it('a revoked membership loses access immediately, even with a valid token', async () => {
    const owner = await staff(clinic, 'owner')
    expect(await hasRole(owner.claims, 'owner')).toBe(true)
    await admin()`update public.memberships set revoked_at = now() where user_id = ${owner.userId}`
    expect(await hasRole(owner.claims, 'owner')).toBe(false)
  })

  it('a role in another clinic does not count', async () => {
    const other = await createClinic()
    const owner = await staff(other, 'owner')
    expect(await hasRole({ ...owner.claims, clinic_id: clinic }, 'owner')).toBe(false)
  })
})

describe('denied paths by role', () => {
  let clinic: string
  beforeAll(async () => {
    clinic = await createClinic()
  })

  it('receptionist cannot change clinic settings', async () => {
    const r = await staff(clinic, 'receptionist')
    const rows = await db().withUser(r.claims, meta(), (tx) =>
      tx.execute(
        sql`update public.clinic_settings set waitlist_enabled = false where clinic_id = ${clinic} returning 1`,
      ),
    )
    expect(rows).toHaveLength(0)
  })

  it('receptionist cannot read the audit log', async () => {
    const r = await staff(clinic, 'receptionist')
    const rows = await db().withUser(r.claims, meta(), (tx) =>
      tx.execute(sql`select id from public.audit_log`),
    )
    expect(rows).toHaveLength(0)
  })

  it('receptionist cannot grant memberships', async () => {
    const r = await staff(clinic, 'receptionist')
    await expectPgError(
      db().withUser(r.claims, meta(), (tx) =>
        tx.execute(
          sql`insert into public.memberships (clinic_id, user_id, role) values (${clinic}, ${r.userId}, 'owner')`,
        ),
      ),
      /row-level security/,
    )
  })

  it('owner without MFA cannot change settings', async () => {
    const o = await staff(clinic, 'owner', 'aal1')
    const rows = await db().withUser(o.claims, meta(), (tx) =>
      tx.execute(
        sql`update public.clinic_settings set waitlist_enabled = false where clinic_id = ${clinic} returning 1`,
      ),
    )
    expect(rows).toHaveLength(0)
  })

  it('owner with MFA can change settings', async () => {
    const o = await staff(clinic, 'owner')
    const rows = await db().withUser(o.claims, meta(), (tx) =>
      tx.execute(
        sql`update public.clinic_settings set waitlist_enabled = false where clinic_id = ${clinic} returning 1`,
      ),
    )
    expect(rows).toHaveLength(1)
  })
})
