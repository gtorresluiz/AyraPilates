import 'server-only'
import { and, eq, isNull } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { userDb } from '@/shared/db/client'
import { memberships, staffProfiles, type AppRole } from '@/shared/db/schema'
import type { DbClaims } from '@/shared/db'
import { correlationId } from '@/shared/http/request-context'
import { decideStaffAccess } from './access'
import { parseClaims, type SessionClaims } from './claims'
import { supabaseServer } from './supabase-server'

export type StaffContext = {
  userId: string
  clinicId: string
  aal: 'aal1' | 'aal2'
  roles: AppRole[]
  fullName: string
  hasCrefito: boolean
  dbClaims: DbClaims
  correlationId: string
}

/** Verified claims of the current session (JWT signature checked), or null. */
export const getSessionClaims = cache(async (): Promise<SessionClaims | null> => {
  const supabase = await supabaseServer()
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims) return null
  return parseClaims(data.claims)
})

/** Loads roles from memberships under RLS. Memoized per request. */
export const getStaffContext = cache(async (): Promise<StaffContext | null> => {
  const claims = await getSessionClaims()
  if (!claims?.clinic_id) return null
  const dbClaims: DbClaims = {
    sub: claims.sub,
    role: 'authenticated',
    clinic_id: claims.clinic_id,
    aal: claims.aal,
    ...(claims.session_id ? { session_id: claims.session_id } : {}),
  }
  const cid = await correlationId()
  const rows = await userDb().withUser(dbClaims, { correlationId: cid }, async (tx) => {
    const roles = await tx
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, claims.sub),
          eq(memberships.clinicId, claims.clinic_id!),
          isNull(memberships.revokedAt),
        ),
      )
    const profile = await tx
      .select({ fullName: staffProfiles.fullName, crefito: staffProfiles.crefito })
      .from(staffProfiles)
      .where(
        and(eq(staffProfiles.userId, claims.sub), eq(staffProfiles.clinicId, claims.clinic_id!)),
      )
    return { roles: roles.map((r) => r.role), profile: profile[0] }
  })
  if (rows.roles.length === 0) return null
  return {
    userId: claims.sub,
    clinicId: claims.clinic_id,
    aal: claims.aal,
    roles: rows.roles,
    fullName: rows.profile?.fullName ?? '',
    hasCrefito: Boolean(rows.profile?.crefito),
    dbClaims,
    correlationId: cid,
  }
})

/**
 * Data Access Layer gate for staff pages and actions. Redirects instead of
 * returning when access is not allowed. Call it in every page AND action:
 * layouts are not re-run on every navigation and proxies never authorize.
 */
export async function requireStaff(
  opts: { roles?: AppRole[]; next?: string } = {},
): Promise<StaffContext> {
  const claims = await getSessionClaims()
  // First sign-in with a password set by a script: change it before anything else.
  if (claims?.app_metadata?.must_change_password) redirect('/admin/nova-senha')
  const staff = claims ? await getStaffContext() : null
  const decision = decideStaffAccess({
    authenticated: Boolean(claims),
    aal: claims?.aal,
    roles: staff?.roles ?? [],
    ...(opts.roles ? { required: opts.roles } : {}),
  })
  const next = opts.next ? `?next=${encodeURIComponent(opts.next)}` : ''
  switch (decision.kind) {
    case 'allow':
      return staff!
    case 'login':
      redirect(`/admin/entrar${next}`)
    case 'no-membership':
      redirect('/admin/sem-acesso')
    case 'mfa':
      redirect(`/admin/verificacao${next}`)
    case 'forbidden':
      redirect('/admin/sem-permissao')
  }
}
