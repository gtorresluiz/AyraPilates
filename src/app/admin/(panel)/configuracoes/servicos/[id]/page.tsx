import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { listEquipmentTypes, listResources, listServices } from '@/modules/catalog'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { ActionForm } from '../../../../_lib/action-form'
import { archiveServiceAction, saveServiceAction } from '../../actions'
import { ServiceFields } from '../service-fields'

export const metadata: Metadata = { title: 'Serviço', robots: { index: false, follow: false } }

export default async function ServicePage({
  params,
}: PageProps<'/admin/configuracoes/servicos/[id]'>) {
  const { id } = await params
  const staff = await requireStaff({
    roles: ['owner'],
    next: `/admin/configuracoes/servicos/${id}`,
  })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const [services, resources, types] = await Promise.all([
    listServices(scope),
    listResources(scope),
    listEquipmentTypes(scope),
  ])
  const service = services.find((s) => s.id === id)
  if (!service) notFound()
  return (
    <>
      <nav aria-label="Trilha" className="text-sm">
        <Link
          href="/admin/configuracoes/servicos"
          className="text-accent underline underline-offset-4"
        >
          Serviços
        </Link>
      </nav>
      <h1 className="font-display text-3xl">{service.name}</h1>
      <ActionForm
        action={saveServiceAction.bind(null, service.id)}
        submitLabel="Salvar"
        className="max-w-2xl"
      >
        <ServiceFields service={service} resources={resources} types={types} />
      </ActionForm>
      <section aria-labelledby="arquivar" className="flex flex-col gap-2 border-t border-rule pt-6">
        <h2 id="arquivar" className="text-lg font-medium">
          Arquivar
        </h2>
        <p className="max-w-prose text-sm text-ink-muted">
          Some da agenda e do site. Os atendimentos já feitos continuam no histórico.
        </p>
        <ActionForm
          action={archiveServiceAction.bind(null, service.id, service.version)}
          submitLabel="Arquivar serviço"
          variant="secondary"
        >
          {null}
        </ActionForm>
      </section>
    </>
  )
}
