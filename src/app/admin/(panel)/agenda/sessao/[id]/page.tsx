import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import {
  agendaContext,
  agendaSession,
  pickPatients,
  STATUS_LABELS,
  TRANSITIONS,
  type AgendaEnrollment,
  type EnrollmentEvent,
} from '@/modules/scheduling'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { localDateOf, localTimeOf } from '@/shared/time'
import { Button, Notice } from '@/shared/ui'
import { Field, inputClass } from '../../../../_lib/fields'
import {
  cancelSessionAction,
  enrollAction,
  enrollmentEventAction,
  moveSessionAction,
} from '../../actions'
import { AgendaForm } from '../../_lib/agenda-form'
import { PatientChoices, PatientSearch } from '../../_lib/patient-picker'
import { SESSION_STATUS_LABELS, StatusTag } from '../../_lib/session-bits'
import { agendaHref, formatters } from '../../_lib/view'

export const metadata: Metadata = { title: 'Sessão', robots: { index: false, follow: false } }

const EVENT_LABELS: Record<Exclude<EnrollmentEvent, 'expire'>, string> = {
  confirm: 'Confirmar',
  check_in: 'Registrar chegada',
  complete: 'Concluir atendimento',
  mark_no_show: 'Marcar falta',
  undo_no_show: 'Desfazer falta',
  cancel: 'Cancelar inscrição',
}

/** Actions that undo a booking sit behind a disclosure, with their reason. */
const RISKY: readonly EnrollmentEvent[] = ['cancel', 'mark_no_show']

export default async function SessionPage({
  params,
  searchParams,
}: PageProps<'/admin/agenda/sessao/[id]'>) {
  const { id } = await params
  const staff = await requireStaff({ next: `/admin/agenda/sessao/${id}` })
  if (!z.uuid().safeParse(id).success) notFound()
  const sp = await searchParams
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const [s, ctx] = await Promise.all([agendaSession(scope, id), agendaContext(scope)])
  if (!s) notFound()
  const tz = ctx.timeZone
  const f = formatters(tz)
  const starts = new Date(s.startsAt)
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : ''
  const found = s.modality === 'group' && q ? await pickPatients(scope, q) : []
  const scheduled = s.status === 'scheduled'
  const hasOpenSeat = scheduled && s.active < s.capacity

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={agendaHref({ view: 'dia', date: localDateOf(starts, tz) })}
          className="text-sm text-accent underline underline-offset-4"
        >
          Voltar para a agenda do dia
        </Link>
        <h1 className="font-display text-3xl">{s.serviceName}</h1>
        <p className="first-letter:uppercase">
          {f.full.format(starts)} até {f.time.format(new Date(s.endsAt))}
        </p>
        <p className="text-sm text-ink-muted">
          {s.professionalName}
          {s.rooms.length ? ` · ${s.rooms.join(', ')}` : ''} · {SESSION_STATUS_LABELS[s.status]}
          {s.modality === 'group' ? ` · ${s.active} de ${s.capacity} vagas ocupadas` : ''}
          {s.seriesId ? ' · turma fixa' : ''}
        </p>
      </div>

      {sp.agendado === '1' ? (
        <Notice tone="success">
          <p>Agendado.</p>
        </Notice>
      ) : null}

      <section aria-labelledby="pessoas" className="flex flex-col gap-3">
        <h2 id="pessoas" className="text-xl font-medium">
          {s.modality === 'group' ? 'Alunos' : 'Paciente'}
        </h2>
        {s.enrollments.length === 0 ? (
          <p className="text-ink-muted">Ninguém inscrito.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-rule border-y border-rule">
            {s.enrollments.map((e) => (
              <li key={e.id} className="flex flex-col gap-3 py-4">
                <EnrollmentRow e={e} time={f.time} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {s.modality === 'group' && hasOpenSeat ? (
        <section aria-labelledby="incluir" className="flex flex-col gap-3">
          <h2 id="incluir" className="text-xl font-medium">
            Incluir aluno nesta aula
          </h2>
          <PatientSearch action={`/admin/agenda/sessao/${s.id}`} q={q} />
          {q ? (
            <AgendaForm action={enrollAction.bind(null, s.id)} submitLabel="Incluir" resetOnSuccess>
              <PatientChoices patients={found} q={q} />
            </AgendaForm>
          ) : null}
        </section>
      ) : null}

      {scheduled ? (
        <section aria-labelledby="mover" className="flex flex-col gap-3 border-t border-rule pt-6">
          <h2 id="mover" className="text-xl font-medium">
            Mover
          </h2>
          <p className="max-w-prose text-sm text-ink-muted">
            Mantém profissional, sala e aparelhos. Se o novo horário estiver ocupado, aparecem os
            horários livres mais próximos.
          </p>
          <AgendaForm
            action={moveSessionAction.bind(null, s.id, s.version)}
            submitLabel="Mover"
            pendingLabel="Movendo…"
            offerSuggestions
            className="max-w-md"
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nova data">
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={localDateOf(starts, tz)}
                  className={inputClass}
                />
              </Field>
              <Field label="Novo horário">
                <input
                  name="time"
                  type="time"
                  required
                  step={ctx.granularityMinutes * 60}
                  defaultValue={localTimeOf(starts, tz)}
                  className={inputClass}
                />
              </Field>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" name="ignoreHours" value="1" className="size-5" />
              Encaixe fora do horário de atendimento
            </label>
          </AgendaForm>
        </section>
      ) : null}

      {scheduled ? (
        <section aria-labelledby="cancelar" className="border-t border-rule pt-4">
          {/* Cancels for everyone: one more tap to open, then an explicit button. */}
          <details className="group flex flex-col gap-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 marker:content-none">
              <span aria-hidden="true" className="transition-transform group-open:rotate-90">
                ›
              </span>
              <h2 id="cancelar" className="text-xl font-medium">
                Cancelar {s.modality === 'group' ? 'esta aula' : 'este horário'}
              </h2>
            </summary>
            <div className="flex flex-col gap-3 pt-2">
              <p className="max-w-prose text-sm text-ink-muted">
                Cancela para todos os inscritos e libera sala e aparelhos. Feito pela clínica, não
                conta como cancelamento fora do prazo.
              </p>
              <AgendaForm
                action={cancelSessionAction.bind(null, s.id, s.version)}
                submitLabel={s.modality === 'group' ? 'Cancelar aula' : 'Cancelar horário'}
                pendingLabel="Cancelando…"
                variant="danger"
                className="max-w-md"
              >
                <Field label="Motivo" optional>
                  <input name="reason" maxLength={200} className={inputClass} />
                </Field>
              </AgendaForm>
            </div>
          </details>
        </section>
      ) : null}
    </>
  )
}

function EnrollmentRow({ e, time }: { e: AgendaEnrollment; time: Intl.DateTimeFormat }) {
  const events = (Object.keys(TRANSITIONS[e.status]) as EnrollmentEvent[]).filter(
    (ev): ev is Exclude<EnrollmentEvent, 'expire'> => ev !== 'expire',
  )
  const main = events.filter((ev) => !RISKY.includes(ev))
  const risky = events.filter((ev) => RISKY.includes(ev))
  const reason = (hint: string) => (
    <Field label="Motivo" hint={hint}>
      <input
        name="reason"
        maxLength={200}
        aria-label={`Motivo, ${e.patientName}`}
        className={`${inputClass} max-w-md`}
      />
    </Field>
  )
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={`/admin/pacientes/${e.patientId}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {e.patientName}
        </Link>
        <StatusTag status={e.status} />
        {e.status === 'pending' && e.holdExpiresAt ? (
          <span className="text-sm text-ink-muted">
            reserva até {time.format(new Date(e.holdExpiresAt))}
          </span>
        ) : null}
        {e.lateCancel ? <span className="text-sm text-erro">cancelado fora do prazo</span> : null}
      </div>
      {events.length ? (
        <AgendaForm action={enrollmentEventAction.bind(null, e.id, e.version)}>
          {main.includes('undo_no_show') ? reason('Obrigatório para desfazer a falta.') : null}
          {main.length ? (
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label={`Ações para ${e.patientName}, ${STATUS_LABELS[e.status]}`}
            >
              {main.map((ev) => (
                <Button key={ev} type="submit" name="event" value={ev} className="grow sm:grow-0">
                  {EVENT_LABELS[ev]}
                </Button>
              ))}
            </div>
          ) : null}
          {risky.length ? (
            <details className="group border-t border-rule pt-2">
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-ink-muted marker:content-none">
                <span aria-hidden="true" className="transition-transform group-open:rotate-90">
                  ›
                </span>
                {risky.includes('mark_no_show') ? 'Cancelar ou registrar falta' : 'Cancelar'}
              </summary>
              <div
                className="flex flex-col gap-3 pt-2"
                role="group"
                aria-label={`Cancelar ou registrar falta, ${e.patientName}`}
              >
                {risky.includes('cancel') ? reason('Opcional. Fica no histórico.') : null}
                <div className="flex flex-wrap gap-2">
                  {risky.map((ev) => (
                    <Button
                      key={ev}
                      type="submit"
                      name="event"
                      value={ev}
                      variant="secondary"
                      className="grow sm:grow-0"
                    >
                      {EVENT_LABELS[ev]}
                    </Button>
                  ))}
                </div>
              </div>
            </details>
          ) : null}
        </AgendaForm>
      ) : null}
    </>
  )
}
