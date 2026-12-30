import type { Metadata } from 'next'
import Link from 'next/link'
import { formatBrl, listEquipmentTypes, listResources, listServices } from '@/modules/catalog'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { EmptyState } from '@/shared/ui'
import { ActionForm } from '../../../_lib/action-form'
import { saveServiceAction } from '../actions'
import { ServiceFields } from './service-fields'

export const metadata: Metadata = { title: 'Serviços', robots: { index: false, follow: false } }

export default async function ServicesPage() {
  const staff = await requireStaff({ roles: ['owner'], next: '/admin/configuracoes/servicos' })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const [services, resources, types] = await Promise.all([
    listServices(scope),
    listResources(scope),
    listEquipmentTypes(scope),
  ])
  return (
    <>
      <nav aria-label="Trilha" className="text-sm">
        <Link href="/admin/configuracoes" className="text-accent underline underline-offset-4">
          Configurações
        </Link>
      </nav>
      <h1 className="font-display text-3xl">Serviços</h1>
      {services.length === 0 ? (
        <EmptyState title="Nenhum serviço cadastrado.">
          Cadastre avaliação, fisioterapia e as turmas de pilates abaixo. Os valores e as durações
          vêm da clínica; nada é preenchido por padrão.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-rule border-y border-rule">
          {services.map((s) => (
            <li key={s.id}>
              <Link
                href={`/admin/configuracoes/servicos/${s.id}`}
                className="flex min-h-14 flex-wrap items-center justify-between gap-4 py-3 hover:bg-surface-muted"
              >
                <span className="flex items-center gap-3 font-medium">
                  <span
                    aria-hidden="true"
                    className="size-3 rounded-full"
                    style={{ background: s.color ?? '#95623f' }}
                  />
                  {s.name}
                  {s.active ? null : (
                    <span className="text-sm font-normal text-ink-muted">(inativo)</span>
                  )}
                </span>
                <span className="text-sm text-ink-muted tabular">
                  {s.modality === 'group' ? `Turma · ${s.capacity} vagas` : 'Individual'} ·{' '}
                  {s.durationMinutes} min
                  {s.priceCents != null ? ` · ${formatBrl(s.priceCents)}` : ''}
                  {s.onlineBooking ? ' · no site' : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="novo" className="flex flex-col gap-4 border-t border-rule pt-6">
        <h2 id="novo" className="text-lg font-medium">
          Novo serviço
        </h2>
        {resources.some((r) => r.kind === 'professional') ? (
          <ActionForm
            action={saveServiceAction.bind(null, null)}
            submitLabel="Criar serviço"
            className="max-w-2xl"
          >
            <ServiceFields resources={resources} types={types} />
          </ActionForm>
        ) : (
          <p className="text-ink-muted">
            Antes, cadastre ao menos uma profissional em{' '}
            <Link
              href="/admin/configuracoes/recursos"
              className="text-accent underline underline-offset-4"
            >
              Recursos
            </Link>
            .
          </p>
        )}
      </section>
    </>
  )
}
