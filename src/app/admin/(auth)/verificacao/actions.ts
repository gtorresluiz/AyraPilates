'use server'
import { redirect } from 'next/navigation'
import {
  auditTrail,
  fieldErrors,
  postgresRateLimiter,
  supabaseAuthGateway,
  totpCodeSchema,
  verifyMfa,
  type TotpEnrollment,
} from '@/modules/identity'
import { safeAdminRedirect } from '@/shared/auth/access'
import { getSessionClaims } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { messageFor, UNEXPECTED_ERROR_MESSAGE } from '@/shared/errors'
import { correlationId } from '@/shared/http/request-context'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

async function requireSession() {
  const claims = await getSessionClaims()
  if (!claims) redirect('/admin/entrar')
  return claims
}

export type EnrollState =
  | { status: 'idle' }
  | { status: 'ready'; enrollment: TotpEnrollment }
  | { status: 'error'; message: string }

/** Starts TOTP setup. Stale unverified factors are removed first. */
export async function startEnrollmentAction(): Promise<EnrollState> {
  await requireSession()
  const r = await (
    await supabaseAuthGateway()
  ).enrollTotp(`Ayra ${new Date().toISOString().slice(0, 16)}`)
  return r.ok
    ? { status: 'ready', enrollment: r.value }
    : { status: 'error', message: UNEXPECTED_ERROR_MESSAGE }
}

export async function verifyCodeAction(_prev: FormState, form: FormData): Promise<FormState> {
  const claims = await requireSession()
  const cid = await correlationId()
  let destination: string | null = null
  const state = await guarded(cid, 'admin/verificacao', async () => {
    const parsed = totpCodeSchema.safeParse({
      factorId: text(form, 'factorId'),
      code: text(form, 'code'),
    })
    if (!parsed.success) {
      return {
        status: 'error',
        message: messageFor('VALIDATION'),
        fields: fieldErrors(parsed.error),
      }
    }
    const db = userDb()
    const r = await verifyMfa(
      {
        auth: await supabaseAuthGateway(),
        limiter: postgresRateLimiter(db, cid),
        audit: auditTrail({
          db,
          correlationId: cid,
          claims: {
            sub: claims.sub,
            role: 'authenticated',
            aal: claims.aal,
            ...(claims.clinic_id ? { clinic_id: claims.clinic_id } : {}),
          },
        }),
      },
      { userId: claims.sub, ...parsed.data },
    )
    if (!r.ok) {
      return r.error.code === 'RATE_LIMITED'
        ? { status: 'error', message: messageFor('RATE_LIMITED') }
        : {
            status: 'error',
            message: messageFor('VALIDATION'),
            fields: {
              code: 'Código incorreto ou expirado. Use o código que aparece agora no aplicativo.',
            },
          }
    }
    destination = safeAdminRedirect(text(form, 'next'))
    return { status: 'success' }
  })
  if (destination) redirect(destination)
  return state
}
