import 'server-only'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { serverEnv } from '@/shared/config/env.server'
import * as schema from './schema'
import type { Db, Tx } from './factory'

/**
 * PRIVILEGED connection: bypasses RLS. Importable only from
 * app/api/internal/**, scripts/** and modules/{*}/infrastructure/jobs/**
 * (enforced by eslint boundaries). Every transaction is marked as "system"
 * so the audit trail records it as such.
 */
let db: Db | undefined

function serviceDb(): Db {
  db ??= drizzle({
    client: postgres(serverEnv().DATABASE_SERVICE_URL, {
      max: 2,
      prepare: false,
      onnotice: () => {},
    }),
    schema,
  })
  return db
}

export function withSystem<T>(correlationId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return serviceDb().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.actor', 'system', true),
                 set_config('app.correlation_id', ${correlationId}, true)`,
    )
    return fn(tx)
  })
}
