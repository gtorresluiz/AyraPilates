import type { Metadata } from 'next'
import Link from 'next/link'
import { agendaContext, listSeries, pickPatients } from '@/modules/scheduling'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { localDateOf } from '@/shared/time'
import { EmptyState } from '@/shared/ui'
import { Field, inputClass } from '../../../_lib/fields'
import { addSeriesMemberAction, changeSeriesAction, createSeriesAction } from '../actions'
import { AgendaForm } from '../_lib/agenda-form'
import { PatientChoices, PatientSearch } from '../_lib/patient-picker'

export const metadata: Metadata = { title: 'Turmas fixas', robots: { index: false, follow: false } }

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', dateStyle: 'short' })
const SKIP_LABELS: Record<string, string> = {
  block: 'bloqueio ou feriado',
  conflict: 'conflito de sala, aparelho ou profissional',
  manual_skip: 'pulada manualmente',
}
const shortDate = (d: string) => SHORT_DATE.format(new Date(`${d}T00:00:00Z`))

function WeekdayPicker({ selected = [] }: { selected?: number[] }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-2 text-sm font-medium">Dias da semana</legend>
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <label
            key={d}
            className="flex min-h-11 min-w-14 cursor-pointer items-center justify-center rounded-xs border border-control-border bg-surface-raised px-3 text-sm has-checked:border-ink has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-focus"
          >
            <input
              type="checkbox"
              name="weekdays"
              value={d}
              defaultChecked={selected.includes(d)}
              className="sr-only"
            />
            {WEEKDAYS[d]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default async function SeriesPage({ searchParams }: PageProps<'/admin/agenda/turmas'>) {
  const staff = await requireStaff({ next: '/admin/agenda/turmas' })
  const sp = await searchParams
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const ctx = await agendaContext(scope)
  const today = localDateOf(new Date(), ctx.timeZone)
  const series = await listSeries(scope, today)
  const groupServices = ctx.services.filter((s) => s.modality === 'group')
  const target = typeof sp.turma === 'string' ? sp.turma : ''
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : ''
  const found = target && q ? await pickPatients(scope, q) : []

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/agenda" className="text-sm text-accent underline underline-offset-4">
          Voltar para a agenda
        </Link>
        <h1 className="font-display text-3xl">Turmas fixas</h1>
        <p className="max-w-prose text-ink-muted">
          Aulas que se repetem toda semana. Os próximos 90 dias ficam na agenda, estendidos todos os
          dias. Feriados e bloqueios são pulados e aparecem na lista da turma.
        </p>
      </div>

      {series.length === 0 ? (
        <EmptyState title="Nenhuma turma fixa ainda." />
      ) : (
        <ul className="flex flex-col gap-6">
          {series.map((t) => (
            <li
              key={t.id}
              className="flex flex-col gap-4 border border-rule bg-surface-raised p-4 sm:p-6"
            >
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-medium">
                  {t.serviceName}, {t.weekdays.map((d) => WEEKDAYS[d]).join(', ')} às {t.startLocal}
                </h2>
                <p className="text-sm text-ink-muted">
                  {t.professionalName} · {t.capacity} vagas · desde {shortDate(t.startsOn)}
                  {t.endsOn ? ` até ${shortDate(t.endsOn)}` : ''}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="font-medium">Alunos fixos ({t.members.length})</h3>
                {t.members.length ? (
                  <ul className="flex flex-col gap-1 text-sm">
                    {t.members.map((m) => (
                      <li key={m.patientId}>
                        {m.name}{' '}
                        <span className="text-ink-muted">
                          desde {shortDate(m.fromDate)}
                          {m.toDate ? ` até ${shortDate(m.toDate)}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-muted">Nenhum aluno fixo.</p>
                )}
                {target === t.id ? (
                  <div className="flex flex-col gap-3 border-t border-rule pt-3">
                    <PatientSearch action="/admin/agenda/turmas" q={q} keep={{ turma: t.id }} />
                    {q ? (
                      <AgendaForm
                        action={addSeriesMemberAction.bind(null, t.id)}
                        submitLabel="Incluir como aluno fixo"
                        resetOnSuccess
                      >
                        <PatientChoices patients={found} q={q} />
                        <Field label="A partir de">
                          <input
                            name="fromDate"
                            type="date"
                            min={today}
                            defaultValue={today}
                            required
                            className={`${inputClass} max-w-48`}
                          />
                        </Field>
                      </AgendaForm>
                    ) : null}
                  </div>
                ) : (
                  <Link
                    href={`/admin/agenda/turmas?turma=${t.id}#turma-${t.id}`}
                    id={`turma-${t.id}`}
                    className="min-h-11 content-center text-sm text-accent underline underline-offset-4"
                  >
                    Incluir aluno fixo
                  </Link>
                )}
              </div>

              {t.skipped.length ? (
                <details className="text-sm">
                  <summary className="min-h-11 cursor-pointer content-center font-medium">
                    {t.skipped.length} datas não geradas
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1">
                    {t.skipped.map((x) => (
                      <li key={x.date}>
                        {shortDate(x.date)}:{' '}
                        <span className="text-ink-muted">{SKIP_LABELS[x.reason] ?? x.reason}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}

              <details>
                <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">
                  Alterar esta e as próximas aulas
                </summary>
                <AgendaForm
                  action={changeSeriesAction.bind(null, t.id, t.version)}
                  submitLabel="Alterar"
                  className="mt-3 max-w-md"
                >
                  <p className="text-sm text-ink-muted">
                    As aulas antes da data escolhida não mudam. As seguintes são refeitas com os
                    novos dias ou horário, mantendo os alunos fixos.
                  </p>
                  <Field label="A partir de">
                    <input
                      name="fromDate"
                      type="date"
                      min={today}
                      defaultValue={today}
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Novo horário" optional>
                    <input
                      name="startLocal"
                      type="time"
                      step={ctx.granularityMinutes * 60}
                      className={inputClass}
                    />
                  </Field>
                  <WeekdayPicker />
                </AgendaForm>
              </details>
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="nova" className="flex flex-col gap-3 border-t border-rule pt-6">
        <h2 id="nova" className="text-xl font-medium">
          Nova turma fixa
        </h2>
        {groupServices.length === 0 ? (
          <p className="text-ink-muted">
            Cadastre antes um serviço em turma em{' '}
            <Link
              href="/admin/configuracoes/servicos"
              className="text-accent underline underline-offset-4"
            >
              Configurações › Serviços
            </Link>
            .
          </p>
        ) : (
          <AgendaForm
            action={createSeriesAction}
            submitLabel="Criar turma"
            pendingLabel="Gerando aulas…"
            resetOnSuccess
            className="max-w-md"
          >
            <Field label="Serviço">
              <select name="serviceId" required defaultValue="" className={inputClass}>
                <option value="" disabled>
                  Escolha
                </option>
                {groupServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Profissional">
              <select name="professionalId" required defaultValue="" className={inputClass}>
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
            <WeekdayPicker />
            <Field label="Horário">
              <input
                name="startLocal"
                type="time"
                required
                step={ctx.granularityMinutes * 60}
                className={inputClass}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Começa em">
                <input
                  name="startsOn"
                  type="date"
                  min={today}
                  defaultValue={today}
                  required
                  className={inputClass}
                />
              </Field>
              <Field label="Termina em" optional>
                <input name="endsOn" type="date" min={today} className={inputClass} />
              </Field>
            </div>
            <Field label="Vagas">
              <input
                name="capacity"
                type="number"
                min={1}
                max={50}
                defaultValue={groupServices[0]?.capacity ?? 1}
                required
                className={inputClass}
              />
            </Field>
          </AgendaForm>
        )}
      </section>
    </>
  )
}
