import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { err, mapPgError, ok, type Err, type Result } from '@/shared/errors'
import type { DbClaims, RequestMeta, Tx, UserScopedDb } from './factory'

/**
 * Unit of work (invariant 5): one transaction for a use case that touches
 * several tables or modules. Returning an error `Result` rolls everything
 * back; constraint violations become domain codes (docs/architecture.md §4).
 */
export type UnitOfWork = <T>(fn: (tx: Tx) => Promise<Result<T>>) => Promise<Result<T>>

class Rollback extends Error {
  constructor(readonly result: Err) {
    super('rollback')
  }
}

export function unitOfWork(db: UserScopedDb, claims: DbClaims, meta: RequestMeta): UnitOfWork {
  return async (fn) => {
    try {
      return await db.withUser(claims, meta, async (tx) => {
        const r = await fn(tx)
        if (!r.ok) throw new Rollback(r)
        return r
      })
    } catch (e) {
      if (e instanceof Rollback) return e.result as Err
      const mapped = mapPgError(e)
      if (mapped) return mapped
      throw e
    }
  }
}

/**
 * Runs `fn` inside a savepoint: a constraint violation undoes only this part
 * and comes back as a domain error, so the outer transaction can continue
 * (e.g. generating a series and skipping one conflicting occurrence).
 */
export async function savepoint<T>(tx: Tx, fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await tx.transaction((inner) => fn(inner as unknown as Tx)))
  } catch (e) {
    const mapped = mapPgError(e)
    if (mapped) return mapped
    throw e
  }
}

/* ----------------------------------------------------------------------------
 * Idempotency (invariant 6). The key row is inserted in the same transaction
 * as the effect: a concurrent duplicate waits on the primary key, then sees
 * the stored response. A different body under the same key is refused.
 * ------------------------------------------------------------------------- */

export type IdempotencyClaim = { kind: 'new' } | { kind: 'replay'; response: unknown }

export const requestHash = (body: unknown): Buffer =>
  createHash('sha256').update(stableJson(body)).digest()

function stableJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null)
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o)
    .sort()
    .filter((k) => o[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
    .join(',')}}`
}

export async function claimIdempotency(
  tx: Tx,
  clinicId: string,
  scope: string,
  key: string,
  hash: Buffer,
): Promise<Result<IdempotencyClaim>> {
  const inserted = await tx.execute(sql`
    insert into public.idempotency_keys (clinic_id, scope, key, request_hash)
    values (${clinicId}, ${scope}, ${key}, ${hash})
    on conflict do nothing
    returning key`)
  if (inserted.length) return ok({ kind: 'new' })
  const [row] = (await tx.execute(sql`
    select request_hash, response from public.idempotency_keys
    where clinic_id = ${clinicId} and scope = ${scope} and key = ${key}`)) as unknown as {
    request_hash: Buffer
    response: unknown
  }[]
  if (!row || !Buffer.from(row.request_hash).equals(hash)) return err('IDEMPOTENCY_CONFLICT')
  if (row.response === null) return err('IDEMPOTENCY_CONFLICT', { reason: 'in_progress' })
  return ok({ kind: 'replay', response: row.response })
}

export async function saveIdempotency(
  tx: Tx,
  clinicId: string,
  scope: string,
  key: string,
  response: unknown,
): Promise<void> {
  await tx.execute(sql`
    update public.idempotency_keys set response = ${JSON.stringify(response)}::jsonb
    where clinic_id = ${clinicId} and scope = ${scope} and key = ${key}`)
}
