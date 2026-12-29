import 'server-only'
import { sql } from 'drizzle-orm'
import type { DbClaims, UserScopedDb } from '@/shared/db'
import type { AuditTrail } from '../application/ports'

export function auditTrail({
  db,
  claims,
  correlationId,
}: {
  db: UserScopedDb
  claims: DbClaims
  correlationId: string
}): AuditTrail {
  return {
    async record(action, entityType) {
      await db.withUser(claims, { correlationId }, (tx) =>
        tx.execute(sql`select app.audit_event(${action}, ${entityType}, null, null)`),
      )
    },
  }
}
