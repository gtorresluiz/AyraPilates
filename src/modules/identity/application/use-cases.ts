import { err, ok, type Result } from '@/shared/errors'
import { canManageTeam, validateNewMember, type StaffRole } from '../domain/roles'
import type {
  AuditTrail,
  AuthGateway,
  RateLimiter,
  SignedInSession,
  TeamDirectory,
  UserInvitations,
} from './ports'
import type { InviteInput } from './schemas'

/** Limits per bucket (docs/security.md §3). One place to tune them. */
export const AUTH_LIMITS = {
  loginIp: { limit: 20, windowSeconds: 900 },
  loginEmail: { limit: 6, windowSeconds: 900 },
  resetIp: { limit: 5, windowSeconds: 3600 },
  resetEmail: { limit: 3, windowSeconds: 3600 },
  mfaUser: { limit: 8, windowSeconds: 900 },
} as const

/**
 * Staff sign-in. A wrong e-mail, a wrong password and a non-staff account all
 * get the same answer (no account enumeration). Counts per IP and per e-mail.
 */
export async function signInStaff(
  deps: {
    auth: AuthGateway
    limiter: RateLimiter
    audit: (session: SignedInSession) => AuditTrail
  },
  input: { email: string; password: string; ipHash: string; emailHash: string },
): Promise<Result<true>> {
  const allowed = await deps.limiter.allow([
    { key: `login:ip:${input.ipHash}`, ...AUTH_LIMITS.loginIp },
    { key: `login:email:${input.emailHash}`, ...AUTH_LIMITS.loginEmail },
  ])
  if (!allowed) return err('RATE_LIMITED')

  const session = await deps.auth.signInWithPassword(input.email, input.password)
  if (!session.ok) return err('UNAUTHENTICATED')
  if (!session.value.clinicId) {
    // Authenticated but not staff (e.g. a patient account): end that session.
    await deps.auth.signOut('local')
    return err('UNAUTHENTICATED')
  }
  await deps.audit(session.value).record('login', 'session')
  return ok(true)
}

/** Same answer whether or not the e-mail exists. */
export async function requestPasswordReset(
  deps: { auth: AuthGateway; limiter: RateLimiter },
  input: { email: string; ipHash: string; emailHash: string; redirectTo: string },
): Promise<Result<true>> {
  const allowed = await deps.limiter.allow([
    { key: `reset:ip:${input.ipHash}`, ...AUTH_LIMITS.resetIp },
    { key: `reset:email:${input.emailHash}`, ...AUTH_LIMITS.resetEmail },
  ])
  if (!allowed) return err('RATE_LIMITED')
  await deps.auth.sendPasswordReset(input.email, input.redirectTo)
  return ok(true)
}

export async function verifyMfa(
  deps: { auth: AuthGateway; limiter: RateLimiter; audit: AuditTrail },
  input: { userId: string; factorId: string; code: string },
): Promise<Result<true>> {
  const allowed = await deps.limiter.allow([
    { key: `mfa:user:${input.userId}`, ...AUTH_LIMITS.mfaUser },
  ])
  if (!allowed) return err('RATE_LIMITED')
  const r = await deps.auth.verifyTotp(input.factorId, input.code)
  if (!r.ok) return err('VALIDATION', { field: 'code', reason: 'invalid_code' })
  await deps.audit.record('mfa', 'session')
  return ok(true)
}

/**
 * Invites a team member. Someone who already has an account (a former
 * member, say) gets the membership without a new invite e-mail.
 * The membership insert is audited by the database trigger.
 */
export async function inviteMember(
  deps: { directory: TeamDirectory; invitations: UserInvitations },
  actor: { roles: readonly StaffRole[] },
  input: InviteInput & { redirectTo: string },
): Promise<Result<{ membershipId: string; invited: boolean }>> {
  if (!canManageTeam(actor.roles)) return err('FORBIDDEN')
  const valid = validateNewMember(input)
  if (!valid.ok) return valid

  let userId = await deps.directory.userIdByEmail(input.email)
  const invited = !userId
  if (!userId) {
    const r = await deps.invitations.invite(input.email, input.redirectTo)
    if (!r.ok) return r
    userId = r.value.userId
  }
  const added = await deps.directory.addMember({
    userId,
    role: input.role,
    fullName: input.fullName,
    crefito: input.crefito,
  })
  if (!added.ok) return added
  return ok({ membershipId: added.value.membershipId, invited })
}

export async function revokeMember(
  deps: { directory: TeamDirectory },
  actor: { roles: readonly StaffRole[] },
  membershipId: string,
): Promise<Result<true>> {
  if (!canManageTeam(actor.roles)) return err('FORBIDDEN')
  const r = await deps.directory.revoke(membershipId)
  return r.ok ? ok(true) : r
}
