'use server'
import {
  fieldErrors,
  passwordResetSchema,
  postgresRateLimiter,
  requestPasswordReset,
  supabaseAuthGateway,
} from '@/modules/identity'
import { publicEnv } from '@/shared/config/env.public'
import { userDb } from '@/shared/db/client'
import { messageFor } from '@/shared/errors'
import { correlationId, hashedClientIp, hashedIdentifier } from '@/shared/http/request-context'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

export async function passwordResetAction(_prev: FormState, form: FormData): Promise<FormState> {
  const cid = await correlationId()
  const email = text(form, 'email')
  return guarded(cid, 'admin/recuperar', async () => {
    const parsed = passwordResetSchema.safeParse({ email })
    if (!parsed.success) {
      return {
        status: 'error',
        message: messageFor('VALIDATION'),
        fields: fieldErrors(parsed.error),
        values: { email },
      }
    }
    const redirectTo = new URL(
      '/admin/auth/confirm?next=/admin/nova-senha',
      publicEnv.NEXT_PUBLIC_SITE_URL,
    ).toString()
    const r = await requestPasswordReset(
      { auth: await supabaseAuthGateway(), limiter: postgresRateLimiter(userDb(), cid) },
      {
        email: parsed.data.email,
        ipHash: await hashedClientIp(),
        emailHash: hashedIdentifier(parsed.data.email),
        redirectTo,
      },
    )
    if (!r.ok) return { status: 'error', message: messageFor('RATE_LIMITED'), values: { email } }
    return {
      status: 'success',
      message:
        'Se este e-mail estiver cadastrado, enviamos um link para criar uma nova senha. Ele vale por 1 hora. Confira também a caixa de spam.',
    }
  })
}
