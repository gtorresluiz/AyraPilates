import { sql } from 'drizzle-orm'
import type { UserScopedDb } from '@/shared/db'
import { err, mapPgError, ok, type Result } from '@/shared/errors'
import type {
  ManagedBooking,
  PublicBooking,
  PublicGateway,
  PublicService,
  PublicSnapshot,
} from '../application/public-booking'

/**
 * The visitor's access: `anon` role, only the security definer functions of
 * migration 20261229000600. No table is reachable from here.
 */
export function publicGateway(
  db: UserScopedDb,
  clinicSlug: string,
  correlationId: string,
): PublicGateway {
  const meta = { correlationId }
  const one = async <T>(q: ReturnType<typeof sql>): Promise<T | null> => {
    const rows = await db.withAnon(meta, (tx) => tx.execute<{ v: T | null }>(q))
    return rows[0]?.v ?? null
  }
  /** Database refusals (`app:CODE`, constraints) become domain results. */
  const attempt = async <T>(q: ReturnType<typeof sql>): Promise<Result<T>> => {
    try {
      const v = await one<T>(q)
      return v === null ? err('NOT_FOUND') : ok(v)
    } catch (e) {
      const mapped = mapPgError(e)
      if (mapped) return mapped
      throw e
    }
  }

  return {
    async services() {
      return (await one<PublicService[]>(sql`select app.public_services(${clinicSlug}) as v`)) ?? []
    },

    async snapshot(serviceId, from, to, ignoreSessionId) {
      return one<PublicSnapshot>(sql`
        select app.public_booking_snapshot(${clinicSlug}, ${serviceId}::uuid,
          ${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz,
          ${ignoreSessionId ?? null}::uuid) as v`)
    },

    async book(x) {
      const resources = sql`array[${sql.join(
        x.resources.map((r) => sql`${r}::uuid`),
        sql`, `,
      )}]::uuid[]`
      return attempt<PublicBooking>(sql`
        select app.public_book_slot(${clinicSlug}, ${x.serviceId}::uuid,
          ${x.startsAt.toISOString()}::timestamptz, ${resources},
          ${x.fullName}, ${x.phoneE164}, ${x.email},
          ${x.idempotencyKey}, ${`\\x${x.requestHash.toString('hex')}`}::bytea,
          ${`\\x${x.tokenHash.toString('hex')}`}::bytea) as v`)
    },

    async replay(key, hash) {
      try {
        return ok(
          await one<PublicBooking>(sql`
            select app.public_booking_replay(${clinicSlug}, ${key},
              ${`\\x${hash.toString('hex')}`}::bytea) as v`),
        )
      } catch (e) {
        const mapped = mapPgError(e)
        if (mapped) return mapped
        throw e
      }
    },

    async byToken(hash) {
      return one<ManagedBooking>(sql`
        select app.public_booking_by_token(${clinicSlug}, ${`\\x${hash.toString('hex')}`}::bytea) as v`)
    },

    async cancel(hash) {
      return attempt<{ status: 'cancelled' }>(sql`
        select app.public_cancel_by_token(${clinicSlug}, ${`\\x${hash.toString('hex')}`}::bytea) as v`)
    },

    async reschedule(hash, startsAt) {
      return attempt<{ status: string; startsAt: string; endsAt: string }>(sql`
        select app.public_reschedule_by_token(${clinicSlug}, ${`\\x${hash.toString('hex')}`}::bytea,
          ${startsAt.toISOString()}::timestamptz) as v`)
    },
  }
}
