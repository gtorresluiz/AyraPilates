import type { Metadata } from 'next'
import { listActiveTeam, ROLE_LABELS } from '@/modules/identity'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { SignOutButton } from '../../_lib/sign-out-button'
import { InviteForm } from './invite-form'
import { RevokeButton } from './revoke-button'

export const metadata: Metadata = { title: 'Equipe', robots: { index: false, follow: false } }

const SINCE = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium',
  timeZone: 'America/Sao_Paulo',
})

export default async function TeamPage() {
  const staff = await requireStaff({ roles: ['owner'], next: '/admin/equipe' })
  const rows = await listActiveTeam({
    db: userDb(),
    claims: staff.dbClaims,
    correlationId: staff.correlationId,
  })

  return (
    <>
      <h1 className="font-display text-3xl">Equipe</h1>

      <section aria-labelledby="ativos" className="flex flex-col gap-4">
        <h2 id="ativos" className="text-lg font-medium">
          Com acesso
        </h2>
        <ul className="flex flex-col divide-y divide-rule border-y border-rule">
          {rows.map((m) => (
            <li
              key={m.membershipId}
              className="flex flex-wrap items-center justify-between gap-4 py-4"
            >
              <div className="flex flex-col">
                <span className="font-medium">{m.fullName ?? 'Sem nome'}</span>
                <span className="text-sm text-ink-muted">
                  {ROLE_LABELS[m.role]}
                  {m.crefito ? ` · CREFITO ${m.crefito}` : ''} · desde {SINCE.format(m.since)}
                </span>
              </div>
              {m.userId === staff.userId ? (
                <span className="text-sm text-ink-muted">Você</span>
              ) : (
                <RevokeButton membershipId={m.membershipId} name={m.fullName ?? 'esta pessoa'} />
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="convidar" className="flex flex-col gap-4">
        <h2 id="convidar" className="text-lg font-medium">
          Convidar pessoa
        </h2>
        <InviteForm />
      </section>

      <section aria-labelledby="sessoes" className="flex flex-col gap-2 border-t border-rule pt-6">
        <h2 id="sessoes" className="text-lg font-medium">
          Suas sessões
        </h2>
        <p className="text-sm text-ink-muted">
          Perdeu um aparelho? Encerre todas as sessões desta conta.
        </p>
        <SignOutButton everywhere />
      </section>
    </>
  )
}
