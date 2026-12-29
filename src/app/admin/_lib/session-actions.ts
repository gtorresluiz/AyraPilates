'use server'
import { redirect } from 'next/navigation'
import { auditTrail, supabaseAuthGateway } from '@/modules/identity'
import { getSessionClaims } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { correlationId } from '@/shared/http/request-context'

async function endSession(scope: 'local' | 'global'): Promise<never> {
  const claims = await getSessionClaims()
  if (claims?.clinic_id) {
    await auditTrail({
      db: userDb(),
      correlationId: await correlationId(),
      claims: {
        sub: claims.sub,
        role: 'authenticated',
        clinic_id: claims.clinic_id,
        aal: claims.aal,
      },
    })
      .record('logout', scope === 'global' ? 'all_sessions' : 'session')
      .catch(() => undefined)
  }
  await (await supabaseAuthGateway()).signOut(scope)
  redirect('/admin/entrar?saiu=1')
}

export async function signOutAction(): Promise<void> {
  await endSession('local')
}

/** Ends every session of this account, on every device. */
export async function signOutEverywhereAction(): Promise<void> {
  await endSession('global')
}
