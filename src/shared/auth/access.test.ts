import { describe, expect, it } from 'vitest'
import { decideStaffAccess, safeAdminRedirect } from './access'

describe('decideStaffAccess', () => {
  it('sends anonymous users to login', () => {
    expect(decideStaffAccess({ authenticated: false, aal: undefined, roles: [] }).kind).toBe(
      'login',
    )
  })

  it('denies authenticated users without membership (e.g. patients)', () => {
    expect(decideStaffAccess({ authenticated: true, aal: 'aal2', roles: [] }).kind).toBe(
      'no-membership',
    )
  })

  it('requires MFA for owner and therapist, not for receptionist', () => {
    expect(decideStaffAccess({ authenticated: true, aal: 'aal1', roles: ['owner'] }).kind).toBe(
      'mfa',
    )
    expect(decideStaffAccess({ authenticated: true, aal: 'aal1', roles: ['therapist'] }).kind).toBe(
      'mfa',
    )
    expect(
      decideStaffAccess({ authenticated: true, aal: 'aal1', roles: ['receptionist'] }).kind,
    ).toBe('allow')
  })

  it('requires MFA when any held role needs it, even if the page allows another role', () => {
    expect(
      decideStaffAccess({
        authenticated: true,
        aal: 'aal1',
        roles: ['receptionist', 'owner'],
        required: ['receptionist'],
      }).kind,
    ).toBe('mfa')
  })

  it('forbids roles outside the required set', () => {
    expect(
      decideStaffAccess({
        authenticated: true,
        aal: 'aal1',
        roles: ['receptionist'],
        required: ['owner'],
      }).kind,
    ).toBe('forbidden')
    expect(
      decideStaffAccess({ authenticated: true, aal: 'aal2', roles: ['owner'], required: ['owner'] })
        .kind,
    ).toBe('allow')
  })
})

describe('safeAdminRedirect', () => {
  it.each([
    ['/admin/agenda?dia=2026-12-28', '/admin/agenda?dia=2026-12-28'],
    ['/admin', '/admin'],
    [undefined, '/admin'],
    ['https://evil.example/admin', '/admin'],
    ['//evil.example/admin', '/admin'],
    ['/admin\\@evil', '/admin'],
    ['/conta', '/admin'],
    ['/admin/../conta', '/admin'],
    ['/administrador-falso', '/admin'],
  ])('%s → %s', (input, expected) => {
    expect(safeAdminRedirect(input)).toBe(expected)
  })
})
