import 'server-only'
import { parseClaims } from '@/shared/auth/claims'
import { supabaseServer } from '@/shared/auth/supabase-server'
import { err, ok } from '@/shared/errors'
import type { AuthGateway } from '../application/ports'

/**
 * Supabase Auth for the current request (publishable key + cookies). Used from
 * Server Actions and route handlers, where the refreshed session cookies can
 * be written. Error details from Supabase are never surfaced to the person.
 */
export async function supabaseAuthGateway(): Promise<AuthGateway> {
  const supabase = await supabaseServer()

  return {
    async signInWithPassword(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) return err('UNAUTHENTICATED')
      const { data } = await supabase.auth.getClaims()
      const claims = parseClaims(data?.claims)
      if (!claims) return err('UNAUTHENTICATED')
      return ok({
        userId: claims.sub,
        clinicId: claims.clinic_id ?? null,
        claims: {
          sub: claims.sub,
          role: 'authenticated',
          aal: claims.aal,
          ...(claims.clinic_id ? { clinic_id: claims.clinic_id } : {}),
          ...(claims.session_id ? { session_id: claims.session_id } : {}),
        },
      })
    },

    async signOut(scope) {
      await supabase.auth.signOut({ scope })
    },

    async sendPasswordReset(email, redirectTo) {
      // The result is deliberately ignored: same answer for unknown e-mails.
      await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    },

    async updatePassword(password) {
      const { error } = await supabase.auth.updateUser({ password })
      // weak_password covers the leaked-password check when enabled.
      if (error) return err('VALIDATION', { field: 'password', reason: error.code ?? 'rejected' })
      return ok(true)
    },

    async verifiedTotpFactor() {
      const { data } = await supabase.auth.mfa.listFactors()
      const factor = data?.totp[0]
      return factor ? { factorId: factor.id } : null
    },

    async enrollTotp(friendlyName) {
      const { data: list } = await supabase.auth.mfa.listFactors()
      for (const f of list?.all ?? []) {
        if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName })
      if (error || !data) return err('CONFLICT')
      return ok({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret })
    },

    async verifyTotp(factorId, code) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
      return error ? err('UNAUTHENTICATED') : ok(true)
    },
  }
}
