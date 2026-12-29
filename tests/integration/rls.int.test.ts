import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { admin, closeAll, createClinic, db, meta, staff, expectPgError } from '../helpers/fixtures'

afterAll(closeAll)

/** Tables reachable only through security definer functions. */
const FUNCTION_ONLY = new Set(['rate_limits'])
/** The tenant root itself: isolated by its own id. */
const TENANT_ROOT = 'clinics'

async function publicTables(): Promise<
  { name: string; rls: boolean; forced: boolean; policies: number; comment: string | null }[]
> {
  return admin()`
    select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as forced,
           (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies,
           obj_description(c.oid, 'pg_class') as comment
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
    order by c.relname`
}

describe('RLS coverage (enumerates every table)', () => {
  it('every public table has RLS enabled and forced', async () => {
    const missing = (await publicTables()).filter((t) => !t.rls || !t.forced).map((t) => t.name)
    expect(missing).toEqual([])
  })

  it('every public table has a policy or is explicitly function-only', async () => {
    const bad = (await publicTables())
      .filter(
        (t) =>
          t.policies === 0 && !(FUNCTION_ONLY.has(t.name) && t.comment === 'rls:function-only'),
      )
      .map((t) => t.name)
    expect(bad).toEqual([])
  })

  it('every table except function-only ones is scoped by clinic_id', async () => {
    const rows = await admin()<{ table_name: string }[]>`
      select t.table_name from information_schema.tables t
      where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
        and not exists (select 1 from information_schema.columns c
                        where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'clinic_id')`
    const unscoped = rows
      .map((r) => r.table_name)
      .filter((n) => n !== TENANT_ROOT && !FUNCTION_ONLY.has(n))
    expect(unscoped).toEqual([])
  })

  it('anon has no privileges on any public table', async () => {
    const rows = await admin()<{ table_name: string; privilege_type: string }[]>`
      select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'anon'`
    expect(rows).toEqual([])
  })
})

describe('tenant isolation (clinic A never sees or writes clinic B)', () => {
  let clinicA: string
  let clinicB: string
  let ownerA: Awaited<ReturnType<typeof staff>>

  beforeAll(async () => {
    clinicA = await createClinic()
    clinicB = await createClinic()
    ownerA = await staff(clinicA, 'owner')
    await staff(clinicB, 'owner')
    await admin()`
      insert into public.idempotency_keys (clinic_id, scope, key, request_hash)
      values (${clinicB}, 'test', 'key-of-clinic-b', '\\x00')`
  })

  it('reads zero rows of clinic B in every clinic-scoped table', async () => {
    const tables = await admin()<{ table_name: string }[]>`
      select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'clinic_id'
      order by table_name`
    expect(tables.length).toBeGreaterThan(0)

    for (const { table_name } of tables) {
      const [{ total }] = (await admin().unsafe(
        `select count(*)::int as total from public.${table_name} where clinic_id = $1`,
        [clinicB],
      )) as unknown as [{ total: number }]
      const visible = await db().withUser(ownerA.claims, meta(), async (tx) => {
        const r = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from ${sql.identifier('public')}.${sql.identifier(table_name)} where clinic_id = ${clinicB}`,
        )
        return r[0]!.n
      })
      expect({ table: table_name, visible }).toEqual({ table: table_name, visible: 0 })
      // Sanity: the data exists for B (otherwise the check proves nothing).
      if (
        [
          'clinic_settings',
          'memberships',
          'staff_profiles',
          'audit_log',
          'idempotency_keys',
        ].includes(table_name)
      ) {
        expect(total).toBeGreaterThan(0)
      }
    }
  })

  it('cannot read clinic B itself', async () => {
    const rows = await db().withUser(ownerA.claims, meta(), (tx) =>
      tx.execute(sql`select id from public.clinics where id = ${clinicB}`),
    )
    expect(rows).toHaveLength(0)
  })

  it('cannot write into clinic B (insert is rejected, update matches nothing)', async () => {
    await expectPgError(
      db().withUser(ownerA.claims, meta(), (tx) =>
        tx.execute(sql`insert into public.idempotency_keys (clinic_id, scope, key, request_hash)
                       values (${clinicB}, 'x', 'forged-key-1', '\\x00')`),
      ),
      /row-level security/,
    )

    const updated = await db().withUser(ownerA.claims, meta(), (tx) =>
      tx.execute(
        sql`update public.clinic_settings set waitlist_enabled = false where clinic_id = ${clinicB} returning clinic_id`,
      ),
    )
    expect(updated).toHaveLength(0)
  })

  it('forging clinic_id in the claims without a membership grants nothing', async () => {
    const forged = { ...ownerA.claims, clinic_id: clinicB }
    const rows = await db().withUser(forged, meta(), (tx) =>
      tx.execute(sql`select clinic_id from public.clinic_settings`),
    )
    expect(rows).toHaveLength(0)
  })
})

describe('fail-closed connection', () => {
  it('app_user without a role switch cannot read any table', async () => {
    const { connect } = await import('../setup/db')
    const { inject } = await import('vitest')
    const raw = connect(inject('appUserUrl'), 1)
    try {
      await expect(raw`select * from public.clinics`).rejects.toThrow(/permission denied/)
    } finally {
      await raw.end()
    }
  })

  it('anon cannot read tables even inside withAnon', async () => {
    await expectPgError(
      db().withAnon(meta(), (tx) => tx.execute(sql`select * from public.clinics`)),
      /permission denied/,
    )
  })
})
