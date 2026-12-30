import type { Metadata } from 'next'
import Link from 'next/link'
import { BLOCK_REASON_LABELS, listBlocks, listResources } from '@/modules/catalog'
import { agendaContext } from '@/modules/scheduling'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { localDateOf } from '@/shared/time'
import { EmptyState } from '@/shared/ui'
import { Field, inputClass } from '../../../_lib/fields'
import { createBlockAction, removeBlockAction } from '../actions'
import { AgendaForm } from '../_lib/agenda-form'

export const metadata: Metadata = { title: 'Bloqueios', robots: { index: false, follow: false } }

const KIND_LABELS: Record<string, string> = {
  professional: 'Profissional',
  room: 'Sala',
  equipment: 'Aparelho',
}

export default async function BlocksPage() {
  const staff = await requireStaff({ next: '/admin/agenda/bloqueios' })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const [ctx, resources, blocks] = await Promise.all([
    agendaContext(scope),
    listResources(scope),
    listBlocks(scope, new Date()),
  ])
  const tz = ctx.timeZone
  const today = localDateOf(new Date(), tz)
  const when = new Intl.DateTimeFormat('pt-BR', {
    timeZone: tz,
    dateStyle: 'short',
    timeStyle: 'short',
  })
  const isOwner = staff.roles.includes('owner')

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/agenda" className="text-sm text-accent underline underline-offset-4">
          Voltar para a agenda
        </Link>
        <h1 className="font-display text-3xl">Bloqueios</h1>
        <p className="max-w-prose text-ink-muted">
          Feriados, férias, folgas e manutenção. Um bloqueio não apaga atendimentos: se houver
          alguém agendado no período, ele avisa quem é para você mover ou cancelar antes.
        </p>
      </div>

      <section aria-labelledby="novo" className="flex flex-col gap-3">
        <h2 id="novo" className="text-xl font-medium">
          Novo bloqueio
        </h2>
        <AgendaForm
          action={createBlockAction}
          submitLabel="Bloquear"
          pendingLabel="Bloqueando…"
          resetOnSuccess
          className="max-w-xl"
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 text-sm font-medium">Abrangência</legend>
            {isOwner ? (
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" name="scope" value="clinic" className="size-5" />A clínica
                inteira
              </label>
            ) : null}
            <label className="flex min-h-11 items-center gap-3">
              <input type="radio" name="scope" value="resource" defaultChecked className="size-5" />
              Um profissional, sala ou aparelho
            </label>
          </fieldset>
          <Field label="Recurso" hint="Usado quando a abrangência é um recurso.">
            <select name="resourceId" defaultValue="" className={inputClass}>
              <option value="">Escolha</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {KIND_LABELS[r.kind] ?? r.kind}: {r.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="De (data)">
              <input name="startDate" type="date" min={today} required className={inputClass} />
            </Field>
            <Field label="Hora" optional hint="Vazio: o dia todo.">
              <input name="startTime" type="time" className={inputClass} />
            </Field>
            <Field label="Até (data)">
              <input name="endDate" type="date" min={today} required className={inputClass} />
            </Field>
            <Field label="Hora" optional hint="Vazio: até o fim do dia.">
              <input name="endTime" type="time" className={inputClass} />
            </Field>
          </div>
          <Field label="Motivo">
            <select name="reason" defaultValue="day_off" className={inputClass}>
              {Object.entries(BLOCK_REASON_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Observação" optional hint="Não escreva dados de pacientes aqui.">
            <input name="note" maxLength={200} className={inputClass} />
          </Field>
        </AgendaForm>
      </section>

      <section aria-labelledby="lista" className="flex flex-col gap-3">
        <h2 id="lista" className="text-xl font-medium">
          Próximos bloqueios
        </h2>
        {blocks.length === 0 ? (
          <EmptyState title="Nenhum bloqueio futuro." />
        ) : (
          <ul className="flex flex-col divide-y divide-rule border-y border-rule">
            {blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="flex flex-col">
                  <span className="font-medium">
                    {BLOCK_REASON_LABELS[b.reason]} ·{' '}
                    {b.scope === 'clinic' ? 'Clínica inteira' : b.resourceName}
                  </span>
                  <span className="text-sm text-ink-muted tabular">
                    {when.format(b.startsAt)} até {when.format(b.endsAt)}
                    {b.note ? ` · ${b.note}` : ''}
                  </span>
                </span>
                <AgendaForm
                  action={removeBlockAction.bind(null, b.id)}
                  submitLabel="Remover"
                  pendingLabel="Removendo…"
                  variant="secondary"
                >
                  {null}
                </AgendaForm>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
