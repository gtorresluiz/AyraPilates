import 'server-only'
import { sql } from 'drizzle-orm'
import type { UserScopedDb } from '@/shared/db'

export type RateRule = { limit: number; windowSeconds: number }

/**
 * Checks every bucket (all are counted, so an attacker cannot avoid the
 * per-identifier bucket by failing the per-IP one first). Runs as anon.
 */
export async function allowRequest(
  db: UserScopedDb,
  correlationId: string,
  buckets: { key: string; rule: RateRule }[],
): Promise<boolean> {
  return db.withAnon({ correlationId }, async (tx) => {
    let allowed = true
    for (const b of buckets) {
      const r = await tx.execute<{ ok: boolean }>(
        sql`select app.rate_limit_hit(${b.key}, ${b.rule.limit}, ${b.rule.windowSeconds}) as ok`,
      )
      if (!r[0]?.ok) allowed = false
    }
    return allowed
  })
}
