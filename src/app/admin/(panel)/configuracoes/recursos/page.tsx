import type { Metadata } from 'next'
import Link from 'next/link'
import { listEquipmentTypes, listResources } from '@/modules/catalog'
import { listActiveTeam } from '@/modules/identity'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { EmptyState } from '@/shared/ui'
import { ActionForm } from '../../../_lib/action-form'
import { Field, inputClass } from '../../../_lib/fields'
import { createEquipmentTypeAction, saveResourceAction } from '../actions'
import { ResourceFields } from './resource-fields'

export const metadata: Metadata = { title: 'Recursos', robots: { index: false, follow: false } }

const KIND_LABELS = {
  professional: 'Profissionais',
  room: 'Salas',
  equipment: 'Aparelhos',
} as const

export default async function ResourcesPage() {
  const staff = await requireStaff({ roles: ['owner'], next: '/admin/configuracoes/recursos' })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const [resources, types, team] = await Promise.all([
    listResources(scope),
    listEquipmentTypes(scope),
    listActiveTeam(scope),
  ])
  const people = [
    ...new Map(team.filter((m) => m.role !== 'receptionist').map((m) => [m.userId, m])).values(),
  ]
  return (
    <>
      <nav aria-label="Trilha" className="text-sm">
        <Link href="/admin/configuracoes" className="text-accent underline underline-offset-4">
          Configurações
        </Link>
      </nav>
      <h1 className="font-display text-3xl">Recursos</h1>
      <p className="max-w-prose text-ink-muted">
        Tudo o que a agenda reserva: quem atende, as salas e cada aparelho. Dois atendimentos nunca
        usam o mesmo recurso ao mesmo tempo.
      </p>
      {resources.length === 0 ? (
        <EmptyState title="Nenhum recurso cadastrado.">
          Comece pela profissional, depois a sala e os aparelhos (um por unidade).
        </EmptyState>
      ) : (
        (['professional', 'room', 'equipment'] as const).map((kind) => {
          const items = resources.filter((r) => r.kind === kind)
          if (!items.length) return null
          return (
            <section key={kind} aria-labelledby={`k-${kind}`} className="flex flex-col gap-2">
              <h2 id={`k-${kind}`} className="text-lg font-medium">
                {KIND_LABELS[kind]}
              </h2>
              <ul className="flex flex-col divide-y divide-rule border-y border-rule">
                {items.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/admin/configuracoes/recursos/${r.id}`}
                      className="flex min-h-12 items-center justify-between gap-4 py-2 hover:bg-surface-muted"
                    >
                      <span className="font-medium">{r.name}</span>
                      <span className="text-sm text-ink-muted">
                        {r.typeName ?? (r.sharing === 'shared' ? `${r.capacity} pessoas` : '')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}
      <section aria-labelledby="novo" className="flex flex-col gap-4 border-t border-rule pt-6">
        <h2 id="novo" className="text-lg font-medium">
          Novo recurso
        </h2>
        <ActionForm
          action={saveResourceAction.bind(null, null)}
          submitLabel="Criar recurso"
          className="max-w-2xl"
        >
          <ResourceFields team={people} types={types} />
        </ActionForm>
      </section>
      <section aria-labelledby="tipos" className="flex flex-col gap-4 border-t border-rule pt-6">
        <h2 id="tipos" className="text-lg font-medium">
          Tipos de aparelho
        </h2>
        <p className="text-sm text-ink-muted">
          {types.length
            ? types.map((t) => t.name).join(', ')
            : 'Nenhum ainda. Ex.: Reformer, Cadillac, Chair.'}
        </p>
        <ActionForm
          action={createEquipmentTypeAction}
          submitLabel="Adicionar tipo"
          variant="secondary"
          resetOnSuccess
          className="max-w-sm"
        >
          <Field label="Nome do tipo">
            <input name="name" className={inputClass} />
          </Field>
        </ActionForm>
      </section>
    </>
  )
}
