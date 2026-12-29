import type { AppRole } from '@/shared/db/schema'

/** Roles whose sessions must have passed MFA (docs/security.md §1). */
export const MFA_ROLES: readonly AppRole[] = ['owner', 'therapist']

export type AccessDecision =
  | { kind: 'allow' }
  | { kind: 'login' }
  | { kind: 'no-membership' }
  | { kind: 'mfa' }
  | { kind: 'forbidden' }

/**
 * Pure decision for staff areas. `roles` are the user's active memberships in
 * the clinic of the session; `required` is any-of (empty = any staff role).
 * The database applies the same rules again through RLS.
 */
export function decideStaffAccess(input: {
  authenticated: boolean
  aal: 'aal1' | 'aal2' | undefined
  roles: readonly AppRole[]
  required?: readonly AppRole[]
}): AccessDecision {
  if (!input.authenticated) return { kind: 'login' }
  if (input.roles.length === 0) return { kind: 'no-membership' }
  if (input.aal !== 'aal2' && input.roles.some((r) => MFA_ROLES.includes(r))) return { kind: 'mfa' }
  const required = input.required ?? []
  if (required.length > 0 && !required.some((r) => input.roles.includes(r)))
    return { kind: 'forbidden' }
  return { kind: 'allow' }
}

/** Only same-origin admin paths are accepted as post-login destinations. */
export function safeAdminRedirect(next: string | null | undefined): string {
  if (!next) return '/admin'
  if (!next.startsWith('/admin') || next.startsWith('//') || next.includes('\\')) return '/admin'
  try {
    const u = new URL(next, 'http://x.invalid')
    // Check again after normalization: "/admin/../conta" resolves to "/conta".
    const isAdmin = u.pathname === '/admin' || u.pathname.startsWith('/admin/')
    return u.origin === 'http://x.invalid' && isAdmin ? `${u.pathname}${u.search}` : '/admin'
  } catch {
    return '/admin'
  }
}
