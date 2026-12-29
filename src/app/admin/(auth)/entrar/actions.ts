'use server'
import { redirect } from 'next/navigation'
import {
  auditTrail,
  fieldErrors,
  postgresRateLimiter,
  signInSchema,
  signInStaff,
  supabaseAuthGateway,
} from '@/modules/identity'
import { safeAdminRedirect } from '@/shared/auth/access'
import { userDb } from '@/shared/db/client'
import { messageFor } from '@/shared/errors'
import { correlationId, hashedClientIp, hashedIdentifier } from '@/shared/http/request-context'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

const WRONG_CREDENTIALS = 'E-mail ou senha incorretos. Confira e tente de novo.'

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const cid = await correlationId()
  const email = text(form, 'email')
  let destination: string | null = null

  const state = await guarded(cid, 'admin/entrar', async () => {
    const parsed = signInSchema.safeParse({
      email,
      password: text(form, 'password'),
      next: text(form, 'next'),
    })
    if (!parsed.success) {
      return {
        status: 'error',
        message: messageFor('VALIDATION'),
        fields: fieldErrors(parsed.error),
        values: { email },
      }
    }
    const db = userDb()
    const r = await signInStaff(
      {
        auth: await supabaseAuthGateway(),
        limiter: postgresRateLimiter(db, cid),
        audit: (s) => auditTrail({ db, claims: s.claims, correlationId: cid }),
      },
      {
        email: parsed.data.email,
        password: parsed.data.password,
        ipHash: await hashedClientIp(),
        emailHash: hashedIdentifier(parsed.data.email),
      },
    )
    if (!r.ok) {
      const message =
        r.error.code === 'RATE_LIMITED' ? messageFor('RATE_LIMITED') : WRONG_CREDENTIALS
      return { status: 'error', message, values: { email } }
    }
    destination = safeAdminRedirect(parsed.data.next)
    return { status: 'success' }
  })

  // redirect() outside the guarded block: it signals by throwing.
  if (destination) redirect(destination)
  return state
}
