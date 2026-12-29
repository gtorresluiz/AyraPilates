import type { Metadata } from 'next'
import { SignOutButton } from '../../_lib/sign-out-button'

export const metadata: Metadata = { title: 'Sem acesso', robots: { index: false, follow: false } }

export default function NoMembershipPage() {
  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl">Sua conta não tem acesso à equipe</h1>
        <p className="text-ink-muted">
          Você entrou, mas esta conta não faz parte da equipe da clínica, ou o acesso foi encerrado.
          Se isso for um engano, fale com a responsável pela clínica.
        </p>
      </div>
      <SignOutButton />
    </>
  )
}
