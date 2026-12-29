'use server'
import { redirect } from 'next/navigation'
import {
  clearMustChangePassword,
  fieldErrors,
  newPasswordSchema,
  supabaseAuthGateway,
} from '@/modules/identity'
import { getSessionClaims } from '@/shared/auth/staff'
import { messageFor } from '@/shared/errors'
import { correlationId } from '@/shared/http/request-context'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

export async function newPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const cid = await correlationId()
  const claims = await getSessionClaims()
  if (!claims) redirect('/admin/entrar?erro=link')
  let done = false
  const state = await guarded(cid, 'admin/nova-senha', async () => {
    const parsed = newPasswordSchema.safeParse({
      password: text(form, 'password'),
      confirm: text(form, 'confirm'),
    })
    if (!parsed.success) {
      return {
        status: 'error',
        message: messageFor('VALIDATION'),
        fields: fieldErrors(parsed.error),
      }
    }
    const auth = await supabaseAuthGateway()
    const r = await auth.updatePassword(parsed.data.password)
    if (!r.ok) {
      return {
        status: 'error',
        message: messageFor('VALIDATION'),
        fields: {
          password:
            'Escolha outra senha: esta é fraca ou já apareceu em vazamentos. Prefira uma frase longa.',
        },
      }
    }
    if (claims.app_metadata?.must_change_password) await clearMustChangePassword(claims.sub)
    // Other devices keep no session after a password change.
    await auth.signOut('global')
    done = true
    return { status: 'success' }
  })
  if (done) redirect('/admin/entrar?senha=1')
  return state
}
