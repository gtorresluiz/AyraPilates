// Public surface of the identity module. Other modules and app/** import only this file.
export { ROLE_LABELS, canManageTeam, type StaffRole } from './domain/roles'
export {
  fieldErrors,
  inviteSchema,
  newPasswordSchema,
  passwordResetSchema,
  signInSchema,
  totpCodeSchema,
  type InviteInput,
  type SignInInput,
} from './application/schemas'
export {
  AUTH_LIMITS,
  inviteMember,
  requestPasswordReset,
  revokeMember,
  signInStaff,
  verifyMfa,
} from './application/use-cases'
export type { AuthGateway, TotpEnrollment } from './application/ports'
export { supabaseAuthGateway } from './infrastructure/supabase-auth-gateway'
export { adminInvitations, clearMustChangePassword } from './infrastructure/admin-invitations'
export { teamDirectory } from './infrastructure/team-directory'
export { auditTrail } from './infrastructure/audit-trail'
export { postgresRateLimiter } from './infrastructure/rate-limiter'
export type { ActorClaims } from './application/ports'
export { listActiveTeam, type TeamMember } from './infrastructure/team-list'
