import 'server-only'
import { sql } from 'drizzle-orm'
import type { DbClaims, UserScopedDb } from '@/shared/db'
import { memberships, staffProfiles } from '@/shared/db/schema'
import { err, mapPgError, ok } from '@/shared/errors'
import type { TeamDirectory } from '../application/ports'

type Scope = { db: UserScopedDb; claims: DbClaims; correlationId: string }

/** Everything runs as the acting user under RLS; the database re-checks roles. */
export function teamDirectory({ db, claims, correlationId }: Scope): TeamDirectory {
  const meta = { correlationId }
  return {
    async userIdByEmail(email) {
      const rows = await db.withUser(claims, meta, (tx) =>
        tx.execute<{ id: string | null }>(sql`select app.user_id_by_email(${email}) as id`),
      )
      return rows[0]?.id ?? null
    },

    async addMember({ userId, role, fullName, crefito }) {
      const clinicId = claims.clinic_id
      if (!clinicId) return err('FORBIDDEN')
      try {
        const id = await db.withUser(claims, meta, async (tx) => {
          await tx
            .insert(staffProfiles)
            .values({ clinicId, userId, fullName, crefito: crefito ?? null })
            .onConflictDoUpdate({
              target: [staffProfiles.clinicId, staffProfiles.userId],
              set: { fullName, ...(crefito ? { crefito } : {}) },
            })
          const [row] = await tx
            .insert(memberships)
            .values({ clinicId, userId, role, invitedBy: claims.sub })
            .returning({ id: memberships.id })
          return row!.id
        })
        return ok({ membershipId: id })
      } catch (e) {
        const mapped = mapPgError(e)
        if (mapped) return mapped
        throw e
      }
    },

    async revoke(membershipId) {
      try {
        const rows = await db.withUser(claims, meta, (tx) =>
          tx.execute<{ user_id: string }>(
            sql`select app.revoke_membership(${membershipId}::uuid) as user_id`,
          ),
        )
        return ok({ userId: rows[0]!.user_id })
      } catch (e) {
        const mapped = mapPgError(e)
        if (mapped) return mapped
        throw e
      }
    },
  }
}
