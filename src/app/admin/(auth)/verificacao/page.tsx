import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { supabaseAuthGateway } from '@/modules/identity'
import { safeAdminRedirect } from '@/shared/auth/access'
import { getSessionClaims } from '@/shared/auth/staff'
import { SignOutButton } from '../../_lib/sign-out-button'
import { EnrollPanel } from './enroll-panel'
import { VerifyForm } from './verify-form'

export const metadata: Metadata = {
  title: 'Verificação em duas etapas',
  robots: { index: false, follow: false },
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function MfaPage({ searchParams }: PageProps<'/admin/verificacao'>) {
  const next = safeAdminRedirect(one((await searchParams).next))
  const claims = await getSessionClaims()
  if (!claims) redirect(`/admin/entrar?next=${encodeURIComponent(next)}`)
  if (claims.aal === 'aal2') redirect(next)

  const factor = await (await supabaseAuthGateway()).verifiedTotpFactor()

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl">Verificação em duas etapas</h1>
        <p className="text-ink-muted">
          {factor
            ? 'Digite o código que aparece agora no seu aplicativo autenticador.'
            : 'Quem acessa prontuários precisa de uma segunda confirmação além da senha. Configure uma vez; leva um minuto.'}
        </p>
      </div>
      {factor ? <VerifyForm factorId={factor.factorId} next={next} /> : <EnrollPanel next={next} />}
      <div className="border-t border-rule pt-4">
        <SignOutButton />
      </div>
    </>
  )
}
