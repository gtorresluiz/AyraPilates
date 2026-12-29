import { describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/shared/errors'
import type { AuthGateway, RateLimiter, TeamDirectory, UserInvitations } from './ports'
import {
  inviteMember,
  requestPasswordReset,
  revokeMember,
  signInStaff,
  verifyMfa,
} from './use-cases'

const limiter = (allowed = true): RateLimiter => ({ allow: vi.fn(async () => allowed) })
const trail = () => ({ record: vi.fn(async () => {}) })
const claims = { sub: 'u1', role: 'authenticated' as const, aal: 'aal1' as const, clinic_id: 'c1' }

function gateway(overrides: Partial<AuthGateway> = {}): AuthGateway {
  return {
    signInWithPassword: vi.fn(async () => ok({ userId: 'u1', clinicId: 'c1', claims })),
    signOut: vi.fn(async () => {}),
    sendPasswordReset: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => ok(true as const)),
    verifiedTotpFactor: vi.fn(async () => null),
    enrollTotp: vi.fn(async () => err('VALIDATION')),
    verifyTotp: vi.fn(async () => ok(true as const)),
    ...overrides,
  }
}

const login = { email: 'a@exemplo.test', password: 'x', ipHash: 'ip', emailHash: 'em' }
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? 'OK' : r.error?.code)

describe('signInStaff', () => {
  it('refuses when rate limited, without calling auth', async () => {
    const auth = gateway()
    const r = await signInStaff({ auth, limiter: limiter(false), audit: trail }, login)
    expect(code(r)).toBe('RATE_LIMITED')
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('counts both the IP and the e-mail bucket', async () => {
    const l = limiter()
    await signInStaff({ auth: gateway(), limiter: l, audit: trail }, login)
    expect(l.allow).toHaveBeenCalledWith([
      expect.objectContaining({ key: 'login:ip:ip' }),
      expect.objectContaining({ key: 'login:email:em' }),
    ])
  })

  it('answers wrong credentials generically', async () => {
    const auth = gateway({ signInWithPassword: vi.fn(async () => err('UNAUTHENTICATED')) })
    expect(code(await signInStaff({ auth, limiter: limiter(), audit: trail }, login))).toBe(
      'UNAUTHENTICATED',
    )
  })

  it('signs out accounts that are not staff and answers the same way', async () => {
    const auth = gateway({
      signInWithPassword: vi.fn(async () => ok({ userId: 'p1', clinicId: null, claims })),
    })
    expect(code(await signInStaff({ auth, limiter: limiter(), audit: trail }, login))).toBe(
      'UNAUTHENTICATED',
    )
    expect(auth.signOut).toHaveBeenCalledWith('local')
  })

  it('audits a successful login', async () => {
    const t = trail()
    const r = await signInStaff({ auth: gateway(), limiter: limiter(), audit: () => t }, login)
    expect(r.ok).toBe(true)
    expect(t.record).toHaveBeenCalledWith('login', 'session')
  })
})

describe('password reset and MFA', () => {
  it('rate limits reset requests without sending e-mail', async () => {
    const auth = gateway()
    const r = await requestPasswordReset(
      { auth, limiter: limiter(false) },
      { email: 'a@exemplo.test', ipHash: 'i', emailHash: 'e', redirectTo: '/x' },
    )
    expect(code(r)).toBe('RATE_LIMITED')
    expect(auth.sendPasswordReset).not.toHaveBeenCalled()
  })

  it('maps a wrong TOTP code to a field error and does not audit', async () => {
    const t = trail()
    const auth = gateway({ verifyTotp: vi.fn(async () => err('UNAUTHENTICATED')) })
    const r = await verifyMfa(
      { auth, limiter: limiter(), audit: t },
      { userId: 'u1', factorId: 'f', code: '000000' },
    )
    expect(code(r)).toBe('VALIDATION')
    expect(t.record).not.toHaveBeenCalled()
  })
})

function directory(overrides: Partial<TeamDirectory> = {}): TeamDirectory {
  return {
    userIdByEmail: vi.fn(async () => null),
    addMember: vi.fn(async () => ok({ membershipId: 'm1' })),
    revoke: vi.fn(async () => ok({ userId: 'u2' })),
    ...overrides,
  }
}
const invitations = (): UserInvitations => ({ invite: vi.fn(async () => ok({ userId: 'u2' })) })

describe('team management', () => {
  const base = { email: 'b@exemplo.test', fullName: 'Pessoa Teste', redirectTo: '/x' }

  it('denies non-owners', async () => {
    const d = directory()
    const r = await inviteMember(
      { directory: d, invitations: invitations() },
      { roles: ['receptionist'] },
      { ...base, role: 'receptionist' },
    )
    expect(code(r)).toBe('FORBIDDEN')
    expect(d.addMember).not.toHaveBeenCalled()
    expect(code(await revokeMember({ directory: d }, { roles: ['therapist'] }, 'm1'))).toBe(
      'FORBIDDEN',
    )
    expect(d.revoke).not.toHaveBeenCalled()
  })

  it('requires CREFITO for therapists before sending any invite', async () => {
    const inv = invitations()
    const r = await inviteMember(
      { directory: directory(), invitations: inv },
      { roles: ['owner'] },
      { ...base, role: 'therapist' },
    )
    expect(code(r)).toBe('VALIDATION')
    expect(inv.invite).not.toHaveBeenCalled()
  })

  it('reuses an existing account instead of sending a new invite', async () => {
    const inv = invitations()
    const r = await inviteMember(
      { directory: directory({ userIdByEmail: vi.fn(async () => 'u9') }), invitations: inv },
      { roles: ['owner'] },
      { ...base, role: 'receptionist' },
    )
    expect(r).toEqual({ ok: true, value: { membershipId: 'm1', invited: false } })
    expect(inv.invite).not.toHaveBeenCalled()
  })

  it('passes database refusals through (last owner)', async () => {
    const d = directory({ revoke: vi.fn(async () => err('CONFLICT')) })
    expect(code(await revokeMember({ directory: d }, { roles: ['owner'] }, 'm1'))).toBe('CONFLICT')
  })
})
