import { sql } from 'drizzle-orm'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

export type Db = PostgresJsDatabase<typeof schema>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Verified JWT claims forwarded to Postgres, as PostgREST would. */
export type DbClaims = {
  sub: string
  role: 'authenticated'
  clinic_id?: string
  aal?: 'aal1' | 'aal2'
  session_id?: string
}

export type RequestMeta = { correlationId: string }

export type UserScopedDb = {
  /** Runs `fn` in one transaction as `authenticated` with the given claims. RLS applies. */
  withUser<T>(claims: DbClaims, meta: RequestMeta, fn: (tx: Tx) => Promise<T>): Promise<T>
  /** Runs `fn` in one transaction as `anon` (no table access; definer functions only). */
  withAnon<T>(meta: RequestMeta, fn: (tx: Tx) => Promise<T>): Promise<T>
  close(): Promise<void>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Builds the user-scoped data access on top of the `app_user` login role.
 * That role has no privileges of its own, so a query outside withUser/withAnon
 * fails instead of bypassing RLS.
 */
export function createUserScopedDb(url: string, opts: { max?: number } = {}): UserScopedDb {
  // Transaction-mode pooler (Supavisor): no prepared statements.
  const client = postgres(url, { max: opts.max ?? 5, prepare: false, onnotice: () => {} })
  const db = drizzle({ client, schema })

  async function run<T>(
    role: 'authenticated' | 'anon',
    claims: Record<string, unknown>,
    meta: RequestMeta,
    fn: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    if (!UUID.test(meta.correlationId)) throw new Error('correlationId must be a UUID')
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true),
                   set_config('app.correlation_id', ${meta.correlationId}, true)`,
      )
      // Role names cannot be bound parameters; both values are literals here.
      await tx.execute(
        role === 'authenticated' ? sql`set local role authenticated` : sql`set local role anon`,
      )
      return fn(tx)
    })
  }

  return {
    withUser(claims, meta, fn) {
      if (!UUID.test(claims.sub)) throw new Error('claims.sub must be a UUID')
      return run('authenticated', claims, meta, fn)
    },
    withAnon(meta, fn) {
      return run('anon', { role: 'anon' }, meta, fn)
    },
    close: () => client.end(),
  }
}
