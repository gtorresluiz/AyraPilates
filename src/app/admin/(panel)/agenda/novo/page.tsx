import type { Metadata } from 'next'
import Link from 'next/link'
import {
  agendaContext,
  agendaUnitOfWork,
  pickPatients,
  searchSlots,
  type Slot,
} from '@/modules/scheduling'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { localDateOf, type LocalDate } from '@/shared/time'
import { EmptyState } from '@/shared/ui'
import { Field, inputClass } from '../../../_lib/fields'
import { bookAction, createGroupSessionAction } from '../actions'
import { AgendaForm } from '../_lib/agenda-form'
import { PatientChoices, PatientSearch } from '../_lib/patient-picker'
import { asUtcDate, formatters } from '../_lib/view'

export const metadata: Metadata = {
  title: 'Novo agendamento',
  robots: { index: false, follow: false },
}

const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

export default async function NewBookingPage({ searchParams }: PageProps<'/admin/agenda/novo'>) {
  const staff = await requireStaff({ next: '/admin/agenda/novo' })
  const sp = await searchParams
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const ctx = await agendaContext(scope)
  const tz = ctx.timeZone
  const f = formatters(tz)
  const now = new Date()
  const today = localDateOf(now, tz)
  const date =
    typeof sp.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) && sp.data >= today
      ? (sp.data as LocalDate)
      : today
  const service = ctx.services.find((s) => s.id === sp.servico) ?? null
  const professionalId = isUuid(sp.profissional) ? sp.profissional : ''
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : ''
  const keep = {
    ...(service ? { servico: service.id } : {}),
    ...(professionalId ? { profissional: professionalId } : {}),
    data: date,
  }

  let slots: Slot[] = []
  let slotError = false
  if (service?.modality === 'individual') {
    const r = await searchSlots(
      agendaUnitOfWork(scope),
      { kind: 'staff', now },
      {
        serviceId: service.id,
        professionalId: professionalId || null,
        from: date,
        days: 1,
      },
    )
    if (r.ok) slots = r.value.filter((s) => s.startsAt > now)
    else slotError = true
  }
  const patients = service?.modality === 'individual' && q ? await pickPatients(scope, q) : []

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/admin/agenda?visao=dia&data=${date}`}
          className="text-sm text-accent underline underline-offset-4"
        >
          Voltar para a agenda
        </Link>
        <h1 className="font-display text-3xl">Novo agendamento</h1>
      </div>

      {ctx.services.length === 0 ? (
        <EmptyState
          title="Nenhum serviço cadastrado."
          action={
            <Link
              href="/admin/configuracoes/servicos"
              className="text-accent underline underline-offset-4"
            >
              Cadastrar serviços
            </Link>
          }
        />
      ) : (
        <form action="/admin/agenda/novo" className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-56 flex-col gap-1.5 text-sm">
            <span className="font-medium">Serviço</span>
            <select name="servico" defaultValue={service?.id ?? ''} required className={inputClass}>
              <option value="" disabled>
                Escolha
              </option>
              {ctx.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.durationMinutes} min{s.modality === 'group' ? ', turma' : ''})
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-48 flex-col gap-1.5 text-sm">
            <span className="font-medium">Profissional</span>
            <select name="profissional" defaultValue={professionalId} className={inputClass}>
              <option value="">Qualquer</option>
              {ctx.professionals.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Data</span>
            <input type="date" name="data" min={today} defaultValue={date} className={inputClass} />
          </label>
          {q ? <input type="hidden" name="q" value={q} /> : null}
          <button
            type="submit"
            className="min-h-11 rounded-xs border border-ink px-5 text-sm font-medium hover:bg-surface-muted"
          >
            Ver horários
          </button>
        </form>
      )}

      {service?.modality === 'individual' ? (
        <section aria-labelledby="individual" className="flex flex-col gap-6">
          <h2 id="individual" className="text-xl font-medium first-letter:uppercase">
            {service.name}, {f.day.format(asUtcDate(date))}
          </h2>
          <PatientSearch action="/admin/agenda/novo" q={q} keep={keep} />
          <AgendaForm
            action={bookAction}
            submitLabel="Agendar"
            pendingLabel="Agendando…"
            offerSuggestions
          >
            <input type="hidden" name="serviceId" value={service.id} />
            <input type="hidden" name="professionalId" value={professionalId} />
            {/* One key per screen: a double click or a retry replays the same booking. */}
            <input type="hidden" name="idempotencyKey" value={crypto.randomUUID()} />
            {q ? (
              <PatientChoices patients={patients} q={q} />
            ) : (
              <p className="text-sm text-ink-muted">Busque o paciente acima.</p>
            )}
            {slotError ? (
              <p className="text-erro">Não foi possível calcular os horários deste serviço.</p>
            ) : slots.length === 0 ? (
              <p className="text-ink-muted">
                Nenhum horário livre neste dia. Tente outra data ou outro profissional.
              </p>
            ) : (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">Horário</legend>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {slots.map((s) => (
                    <label
                      key={s.startsAt.toISOString()}
                      className="flex min-h-11 cursor-pointer items-center justify-center rounded-xs border border-control-border bg-surface-raised text-sm tabular has-checked:border-ink has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-focus"
                    >
                      <input
                        type="radio"
                        name="startsAt"
                        value={s.startsAt.toISOString()}
                        required
                        className="sr-only"
                      />
                      {f.time.format(s.startsAt)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </AgendaForm>
        </section>
      ) : null}

      {service?.modality === 'group' ? (
        <section aria-labelledby="turma" className="flex flex-col gap-4">
          <h2 id="turma" className="text-xl font-medium">
            Abrir uma aula avulsa de {service.name}
          </h2>
          <p className="max-w-prose text-sm text-ink-muted">
            Para uma turma que se repete toda semana, use{' '}
            <Link href="/admin/agenda/turmas" className="text-accent underline underline-offset-4">
              turmas fixas
            </Link>
            . Depois de abrir a aula, inclua os alunos na página dela.
          </p>
          <AgendaForm
            action={createGroupSessionAction}
            submitLabel="Abrir aula"
            pendingLabel="Abrindo…"
            offerSuggestions
            className="max-w-md"
          >
            <input type="hidden" name="serviceId" value={service.id} />
            <Field label="Profissional">
              <select
                name="professionalId"
                required
                defaultValue={professionalId}
                className={inputClass}
              >
                <option value="" disabled>
                  Escolha
                </option>
                {ctx.professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data">
                <input
                  name="date"
                  type="date"
                  min={today}
                  defaultValue={date}
                  required
                  className={inputClass}
                />
              </Field>
              <Field label="Hora">
                <input
                  name="time"
                  type="time"
                  required
                  step={ctx.granularityMinutes * 60}
                  className={inputClass}
                />
              </Field>
            </div>
            <Field label="Vagas">
              <input
                name="capacity"
                type="number"
                min={1}
                max={50}
                defaultValue={service.capacity}
                required
                className={inputClass}
              />
            </Field>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" name="ignoreHours" value="1" className="size-5" />
              Fora do horário de atendimento
            </label>
          </AgendaForm>
        </section>
      ) : null}
    </>
  )
}
