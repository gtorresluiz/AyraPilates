import type { Result } from '@/shared/errors'
import type { StaffRole } from '../domain/roles'

/** Verified JWT claims of the actor (same shape the database layer forwards). */
export type ActorClaims = {
  sub: string
  role: 'authenticated'
  clinic_id?: string
  aal?: 'aal1' | 'aal2'
  session_id?: string
}

/** Verified session right after sign-in (clinic_id comes from the token hook). */
export type SignedInSession = { userId: string; clinicId: string | null; claims: ActorClaims }

export type TotpEnrollment = { factorId: string; qrCode: string; secret: string }

/** Supabase Auth behind a port, so use cases are testable without the network. */
export interface AuthGateway {
  signInWithPassword(email: string, password: string): Promise<Result<SignedInSession>>
  signOut(scope: 'local' | 'global'): Promise<void>
  sendPasswordReset(email: string, redirectTo: string): Promise<void>
  updatePassword(password: string): Promise<Result<true>>
  verifiedTotpFactor(): Promise<{ factorId: string } | null>
  /** Removes stale unverified factors, then starts a new TOTP enrollment. */
  enrollTotp(friendlyName: string): Promise<Result<TotpEnrollment>>
  verifyTotp(factorId: string, code: string): Promise<Result<true>>
}

export type RateBucket = { key: string; limit: number; windowSeconds: number }

export interface RateLimiter {
  allow(buckets: RateBucket[]): Promise<boolean>
}

export type AuditAction = 'login' | 'logout' | 'mfa'

export interface AuditTrail {
  /** Explicit event; the actor is taken from the database session. */
  record(action: AuditAction, entityType: string): Promise<void>
}

/** Team rows, read and written under RLS as the acting owner. */
export interface TeamDirectory {
  userIdByEmail(email: string): Promise<string | null>
  addMember(input: {
    userId: string
    role: StaffRole
    fullName: string
    crefito?: string | undefined
  }): Promise<Result<{ membershipId: string }>>
  /** Atomic in the database: revokes, ends sessions, refuses the last owner. */
  revoke(membershipId: string): Promise<Result<{ userId: string }>>
}

export interface UserInvitations {
  /** Creates the auth user and sends the invite e-mail. */
  invite(email: string, redirectTo: string): Promise<Result<{ userId: string }>>
}
