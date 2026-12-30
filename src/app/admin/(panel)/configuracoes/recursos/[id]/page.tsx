import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  getWeeklyHours,
  listEquipmentTypes,
  listExceptions,
  listResources,
} from '@/modules/catalog'
import { listActiveTeam } from '@/modules/identity'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { localDateOf } from '@/shared/time'
import { ActionForm } from '../../../../_lib/action-form'
import { Field, inputClass } from '../../../../_lib/fields'
import {
  addExceptionAction,
  archiveResourceAction,
  removeExceptionAction,
  saveHoursAction,
  saveResourceAction,
} from '../../actions'
import { ResourceFields } from '../resource-fields'

export const metadata: Metadata = { title: 'Recurso', robots: { index: false, follow: false } }

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'UTC' })

export default async function ResourcePage({
  params,
}: PageProps<'/admin/configuracoes/recursos/[id]'>) {
  const { id } = await params
  const staff = await requireStaff({
    roles: ['owner'],
    next: `/admin/configuracoes/recursos/${id}`,
  })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const [resources, types, team] = await Promise.all([
    listResources(scope),
    listEquipmentTypes(scope),
    listActiveTeam(scope),
  ])
  const resource = resources.find((r) => r.id === id)
  if (!resource) notFound()
  const today = localDateOf(new Date(), 'America/Sao_Paulo')
  const [hours, exceptions] = await Promise.all([
    getWeeklyHours(scope, id),
    listExceptions(scope, id, today),
  ])
  const slot = (d: number, i: number) => hours.filter((h) => h.weekday === d)[i]

  return (
    <>
      <nav aria-label="Trilha" className="text-sm">
        <Link
          href="/admin/configuracoes/recursos"
          className="text-accent underline underline-offset-4"
        >
          Recursos
        </Link>
      </nav>
      <h1 className="font-display text-3xl">{resource.name}</h1>

      <ActionForm
        action={saveResourceAction.bind(null, resource.id)}
        submitLabel="Salvar"
        className="max-w-2xl"
      >
        <ResourceFields
          resource={resource}
          team={[
            ...new Map(
              team.filter((m) => m.role !== 'receptionist').map((m) => [m.userId, m]),
            ).values(),
          ]}
          types={types}
        />
      </ActionForm>

      <section
        aria-labelledby="expediente"
        className="flex flex-col gap-4 border-t border-rule pt-6"
      >
        <h2 id="expediente" className="text-lg font-medium">
          Expediente
        </h2>
        <p className="max-w-prose text-sm text-ink-muted">
          {resource.kind === 'professional'
            ? 'Horários em que esta pessoa atende. Até duas faixas por dia (ex.: manhã e tarde).'
            : 'Deixe vazio para seguir o horário de quem atende. Preencha só se a sala ou o aparelho tiver horário próprio.'}
        </p>
        <ActionForm
          action={saveHoursAction.bind(null, resource.id)}
          submitLabel="Salvar expediente"
        >
          <table className="w-full max-w-2xl text-sm">
            <caption className="sr-only">Faixas de horário por dia da semana</caption>
            <thead>
              <tr className="text-left text-ink-muted">
                <th scope="col" className="py-2 font-medium">
                  Dia
                </th>
                <th scope="col" className="py-2 font-medium">
                  1ª faixa
                </th>
                <th scope="col" className="py-2 font-medium">
                  2ª faixa
                </th>
              </tr>
            </thead>
            <tbody>
              {WEEKDAYS.map((label, d) => (
                <tr key={d} className="border-t border-rule">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    {label}
                  </th>
                  {[0, 1].map((i) => (
                    <td key={i} className="py-2 pr-3">
                      <span className="flex items-center gap-1">
                        <input
                          type="time"
                          step={300}
                          name={`h-${d}-${i}-start`}
                          aria-label={`${label}, ${i + 1}ª faixa, início`}
                          defaultValue={slot(d, i)?.start ?? ''}
                          className={`${inputClass} w-28`}
                        />
                        <span aria-hidden="true">–</span>
                        <input
                          type="time"
                          step={300}
                          name={`h-${d}-${i}-end`}
                          aria-label={`${label}, ${i + 1}ª faixa, fim`}
                          defaultValue={slot(d, i)?.end ?? ''}
                          className={`${inputClass} w-28`}
                        />
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ActionForm>
      </section>

      <section aria-labelledby="excecoes" className="flex flex-col gap-4 border-t border-rule pt-6">
        <h2 id="excecoes" className="text-lg font-medium">
          Dias diferentes
        </h2>
        <p className="max-w-prose text-sm text-ink-muted">
          Um dia em que o horário muda ou não há atendimento. Para férias e feriados, use{' '}
          <Link href="/admin/agenda/bloqueios" className="text-accent underline underline-offset-4">
            bloqueios
          </Link>
          .
        </p>
        {exceptions.length ? (
          <ul className="flex max-w-2xl flex-col divide-y divide-rule border-y border-rule">
            {exceptions.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span>
                  {DATE.format(new Date(e.date))}:{' '}
                  {e.start ? `${e.start} às ${e.end}` : 'sem atendimento'}
                  {e.note ? <span className="text-ink-muted"> · {e.note}</span> : null}
                </span>
                <ActionForm
                  action={removeExceptionAction.bind(null, e.id)}
                  submitLabel="Remover"
                  variant="secondary"
                >
                  {null}
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : null}
        <ActionForm
          action={addExceptionAction.bind(null, resource.id)}
          submitLabel="Adicionar dia"
          variant="secondary"
          resetOnSuccess
          className="max-w-2xl"
        >
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Data">
              <input type="date" name="date" min={today} className={inputClass} />
            </Field>
            <Field label="Abre" optional>
              <input type="time" name="start" step={300} className={inputClass} />
            </Field>
            <Field label="Fecha" optional>
              <input type="time" name="end" step={300} className={inputClass} />
            </Field>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm">
              <input type="checkbox" name="closed" value="1" className="size-4 accent-ink" />
              Fechado o dia todo
            </label>
            <div className="sm:col-span-4">
              <Field label="Observação" optional>
                <input name="note" maxLength={200} className={inputClass} />
              </Field>
            </div>
          </div>
        </ActionForm>
      </section>

      <section aria-labelledby="arquivar" className="flex flex-col gap-2 border-t border-rule pt-6">
        <h2 id="arquivar" className="text-lg font-medium">
          Arquivar
        </h2>
        <p className="max-w-prose text-sm text-ink-muted">
          Só é possível sem horários marcados daqui para a frente. O histórico continua.
        </p>
        <ActionForm
          action={archiveResourceAction.bind(null, resource.id, resource.version)}
          submitLabel="Arquivar recurso"
          variant="secondary"
        >
          {null}
        </ActionForm>
      </section>
    </>
  )
}
