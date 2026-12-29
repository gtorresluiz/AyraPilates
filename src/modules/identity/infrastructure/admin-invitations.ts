import 'server-only'
import { supabaseAdmin } from '@/shared/auth/admin-client'
import { err, ok } from '@/shared/errors'
import type { UserInvitations } from '../application/ports'

/** Invites through the Auth admin API (secret key; lint-restricted import). */
export function adminInvitations(): UserInvitations {
  return {
    async invite(email, redirectTo) {
      const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(email, {
        redirectTo,
      })
      if (error || !data.user) {
        return error?.code === 'email_exists'
          ? err('CONFLICT')
          : err('VALIDATION', { field: 'email' })
      }
      return ok({ userId: data.user.id })
    },
  }
}

/** Clears the "change your password" flag set by scripts/create-owner.ts. */
export async function clearMustChangePassword(userId: string): Promise<void> {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, {
    app_metadata: { must_change_password: false },
  })
  if (error) throw new Error('could not clear must_change_password')
}
