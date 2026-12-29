import 'server-only'
import { and, asc, eq, isNull } from 'drizzle-orm'
import type { DbClaims, UserScopedDb } from '@/shared/db'
import { memberships, staffProfiles } from '@/shared/db/schema'
import type { StaffRole } from '../domain/roles'

export type TeamMember = {
  membershipId: string
  userId: string
  role: StaffRole
  since: Date
  fullName: string | null
  crefito: string | null
}

/** Active memberships of the session's clinic, read under RLS (owner sees all). */
export function listActiveTeam(scope: {
  db: UserScopedDb
  claims: DbClaims
  correlationId: string
}): Promise<TeamMember[]> {
  return scope.db.withUser(scope.claims, { correlationId: scope.correlationId }, (tx) =>
    tx
      .select({
        membershipId: memberships.id,
        userId: memberships.userId,
        role: memberships.role,
        since: memberships.createdAt,
        fullName: staffProfiles.fullName,
        crefito: staffProfiles.crefito,
      })
      .from(memberships)
      .leftJoin(
        staffProfiles,
        and(
          eq(staffProfiles.clinicId, memberships.clinicId),
          eq(staffProfiles.userId, memberships.userId),
        ),
      )
      .where(isNull(memberships.revokedAt))
      .orderBy(asc(staffProfiles.fullName), asc(memberships.role)),
  )
}
