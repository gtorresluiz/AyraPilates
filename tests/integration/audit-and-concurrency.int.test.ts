import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { admin, closeAll, createClinic, db, staff, expectPgError } from '../helpers/fixtures'

afterAll(closeAll)

describe('audit log', () => {
  let clinic: string
  let owner: Awaited<ReturnType<typeof staff>>
  beforeAll(async () => {
    clinic = await createClinic()
    owner = await staff(clinic, 'owner')
  })

  it('records who changed what, with correlation id, through the trigger', async () => {
    const correlationId = randomUUID()
    await db().withUser(owner.claims, { correlationId }, (tx) =>
      tx.execute(
        sql`update public.clinic_settings set cancel_deadline_hours = 12 where clinic_id = ${clinic}`,
      ),
    )
    const [row] = await admin()`
      select actor_user_id, actor_kind, action, entity_type, changed_fields, diff
      from public.audit_log where correlation_id = ${correlationId}`
    expect(row).toMatchObject({
      actor_user_id: owner.userId,
      actor_kind: 'user',
      action: 'update',
      entity_type: 'clinic_settings',
      changed_fields: ['cancel_deadline_hours'],
      diff: { cancel_deadline_hours: { old: 24, new: 12 } },
    })
  })

  it('explicit events take the actor from the session, not from arguments', async () => {
    const correlationId = randomUUID()
    await db().withUser(owner.claims, { correlationId }, (tx) =>
      tx.execute(sql`select app.audit_event('export', 'patients', null, array['csv'])`),
    )
    const [row] =
      await admin()`select actor_user_id, action from public.audit_log where correlation_id = ${correlationId}`
    expect(row).toMatchObject({ actor_user_id: owner.userId, action: 'export' })
  })

  it('is append-only: update and delete fail even for the superuser', async () => {
    await expect(admin()`update public.audit_log set action = 'read'`).rejects.toThrow(
      /append-only/,
    )
    await expect(admin()`delete from public.audit_log`).rejects.toThrow(/append-only/)
  })

  it('application users cannot insert audit rows directly', async () => {
    await expectPgError(
      db().withUser(owner.claims, { correlationId: randomUUID() }, (tx) =>
        tx.execute(
          sql`insert into public.audit_log (actor_kind, action, entity_type) values ('user', 'read', 'x')`,
        ),
      ),
      /permission denied/,
    )
  })
})

describe('optimistic concurrency (invariant 7)', () => {
  it('a second writer holding the old version updates nothing', async () => {
    const clinic = await createClinic()
    const owner = await staff(clinic, 'owner')
    const m = { correlationId: randomUUID() }
    const update = (deadline: number) =>
      db().withUser(owner.claims, m, (tx) =>
        tx.execute(sql`update public.clinic_settings set cancel_deadline_hours = ${deadline}
                       where clinic_id = ${clinic} and version = 1 returning version`),
      )
    const first = await update(10)
    const second = await update(20)
    expect(first).toEqual([{ version: 2 }])
    expect(second).toHaveLength(0)
  })
})

describe('rate limiting', () => {
  it('allows the limit and then denies within the window, also for anon', async () => {
    const bucket = `test:${randomUUID()}`
    const results: boolean[] = []
    for (let i = 0; i < 4; i++) {
      results.push(
        await db().withAnon({ correlationId: randomUUID() }, async (tx) => {
          const r = await tx.execute<{ ok: boolean }>(
            sql`select app.rate_limit_hit(${bucket}, 3, 60) as ok`,
          )
          return r[0]!.ok
        }),
      )
    }
    expect(results).toEqual([true, true, true, false])
  })
})

describe('custom access token hook', () => {
  it('adds the clinic of the active membership and removes it when revoked', async () => {
    const clinic = await createClinic()
    const owner = await staff(clinic, 'owner')
    const event = { user_id: owner.userId, claims: { sub: owner.userId, clinic_id: 'stale' } }
    const [a] = await admin()`select public.custom_access_token_hook(${admin().json(event)}) as e`
    expect(a!.e.claims.clinic_id).toBe(clinic)

    await admin()`update public.memberships set revoked_at = now() where user_id = ${owner.userId}`
    const [b] = await admin()`select public.custom_access_token_hook(${admin().json(event)}) as e`
    expect(b!.e.claims.clinic_id).toBeUndefined()
  })
})
