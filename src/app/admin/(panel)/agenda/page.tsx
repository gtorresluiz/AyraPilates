import type { Metadata } from 'next'
import Link from 'next/link'
import {
  agendaContext,
  agendaRange,
  pendingRequests,
  type AgendaSession,
} from '@/modules/scheduling'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { localDateOf, localTimeOf } from '@/shared/time'
import { EmptyState, cn } from '@/shared/ui'
import { activePeople, SessionCard } from './_lib/session-bits'
import {
  agendaHref,
  asUtcDate,
  formatters,
  parseView,
  shift,
  VIEW_LABELS,
  VIEWS,
  viewRange,
  type View,
} from './_lib/view'
import { WeekGrid, type WeekBlock } from './_lib/week-grid'

export const metadata: Metadata = { title: 'Agenda', robots: { index: false, follow: false } }

const linkButton =
  'inline-flex min-h-11 items-center rounded-xs border border-ink px-4 text-sm font-medium hover:bg-surface-muted'

export default async function AgendaPage({ searchParams }: PageProps<'/admin/agenda'>) {
  const staff = await requireStaff({ next: '/admin/agenda' })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const ctx = await agendaContext(scope)
  const tz = ctx.timeZone
  const { view, date, today, professionalId } = parseView(await searchParams, tz)
  const { dates, from, to } = viewRange(view, date, tz)
  const [sessions, pending] = await Promise.all([
    agendaRange(scope, from, to, { professionalId, includeCancelled: view === 'dia' }),
    pendingRequests(scope),
  ])
  const f = formatters(tz)
  const byDay = new Map<string, AgendaSession[]>()
  for (const s of sessions) {
    const d = localDateOf(new Date(s.startsAt), tz)
    byDay.set(d, [...(byDay.get(d) ?? []), s])
  }
  const nav = (v: View, d: string) => agendaHref({ view: v, date: d, professionalId })
  const title =
    view === 'dia'
      ? f.day.format(asUtcDate(date))
      : view === 'mes'
        ? f.month.format(asUtcDate(date))
        : f.range.formatRange(asUtcDate(dates[0]!), asUtcDate(dates.at(-1)!))

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl">Agenda</h1>
          <p className="text-ink-muted first-letter:uppercase" aria-live="polite">
            {title}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/admin/agenda/novo?data=${date}`}
            className={cn(linkButton, 'bg-ink text-surface hover:bg-grafite')}
          >
            Novo agendamento
          </Link>
          <Link href="/admin/agenda/turmas" className={linkButton}>
            Turmas fixas
          </Link>
          <Link href="/admin/agenda/bloqueios" className={linkButton}>
            Bloqueios
          </Link>
        </div>
      </div>

      {pending.length ? (
        <section
          aria-labelledby="pedidos"
          className="flex flex-col gap-2 border border-alerta/40 bg-surface-raised p-4"
        >
          <h2 id="pedidos" className="font-medium">
            {pending.length === 1
              ? '1 pedido aguardando confirmação'
              : `${pending.length} pedidos aguardando confirmação`}
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {pending.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/admin/agenda/sessao/${p.sessionId}`}
                  className="underline underline-offset-4"
                >
                  {p.patientName}, {p.serviceName}, {f.full.format(p.startsAt)}
                </Link>{' '}
                <span className="text-ink-muted">
                  (reserva até {f.time.format(p.holdExpiresAt)})
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <nav aria-label="Visualização" className="flex rounded-xs border border-ink">
          {VIEWS.map((v) => (
            <Link
              key={v}
              href={nav(v, date)}
              aria-current={v === view ? 'page' : undefined}
              className={cn(
                'min-h-11 content-center px-4 text-sm',
                v === view ? 'bg-ink text-surface' : 'hover:bg-surface-muted',
              )}
            >
              {VIEW_LABELS[v]}
            </Link>
          ))}
        </nav>
        <nav aria-label="Período" className="flex gap-2">
          <Link href={nav(view, shift(view, date, -1))} className={linkButton}>
            <span aria-hidden="true">←</span>
            <span className="sr-only">Período anterior</span>
          </Link>
          <Link href={nav(view, today)} className={linkButton}>
            Hoje
          </Link>
          <Link href={nav(view, shift(view, date, 1))} className={linkButton}>
            <span aria-hidden="true">→</span>
            <span className="sr-only">Próximo período</span>
          </Link>
        </nav>
        <form action="/admin/agenda" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="visao" value={view} />
          <input type="hidden" name="data" value={date} />
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Profissional</span>
            <select
              name="profissional"
              defaultValue={professionalId ?? ''}
              className="min-h-11 rounded-xs border border-control-border bg-surface-raised px-3"
            >
              <option value="">Todos</option>
              {ctx.professionals.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={linkButton}>
            Filtrar
          </button>
        </form>
      </div>

      {view === 'dia' ? (
        <DayList sessions={sessions} time={f.time} />
      ) : view === 'semana' ? (
        <Week
          dates={dates}
          today={today}
          sessions={sessions}
          tz={tz}
          ctx={ctx}
          f={f}
          now={new Date()}
        />
      ) : view === 'mes' ? (
        <Month dates={dates} date={date} today={today} byDay={byDay} nav={nav} f={f} />
      ) : (
        <ListView dates={dates} byDay={byDay} f={f} nav={nav} />
      )}
    </>
  )
}

function DayList({ sessions, time }: { sessions: AgendaSession[]; time: Intl.DateTimeFormat }) {
  if (sessions.length === 0) {
    return (
      <EmptyState
        title="Nenhum horário neste dia."
        action={
          <Link href="/admin/agenda/novo" className="text-accent underline underline-offset-4">
            Agendar
          </Link>
        }
      />
    )
  }
  return (
    <ol className="flex flex-col gap-2" aria-label="Horários do dia">
      {sessions.map((s) => (
        <li key={s.id}>
          <SessionCard s={s} time={time} />
        </li>
      ))}
    </ol>
  )
}

function Week({
  dates,
  today,
  sessions,
  tz,
  ctx,
  f,
  now,
}: {
  dates: string[]
  today: string
  sessions: AgendaSession[]
  tz: string
  ctx: { granularityMinutes: number }
  f: ReturnType<typeof formatters>
  now: Date
}) {
  const blocks: WeekBlock[] = sessions.flatMap((s) => {
    const start = new Date(s.startsAt)
    const day = dates.indexOf(localDateOf(start, tz))
    if (day < 0) return []
    const [h, m] = localTimeOf(start, tz).split(':').map(Number) as [number, number]
    const people = activePeople(s).map((e) => e.patientName)
    return [
      {
        id: s.id,
        version: s.version,
        day,
        start: h * 60 + m,
        duration: Math.round((new Date(s.endsAt).getTime() - start.getTime()) / 60_000),
        title: s.serviceName,
        subtitle:
          s.modality === 'group'
            ? `${s.professionalName} · ${s.active}/${s.capacity}`
            : `${people.join(', ') || 'sem paciente'} · ${s.professionalName}`,
        color: s.color,
        movable: s.status === 'scheduled' && start.getTime() > now.getTime(),
      },
    ]
  })
  const firstHour = Math.min(6, ...blocks.map((b) => Math.floor(b.start / 60)))
  const lastHour = Math.max(22, ...blocks.map((b) => Math.ceil((b.start + b.duration) / 60)))
  return (
    <WeekGrid
      days={dates.map((d) => ({
        date: d,
        label: f.dayShort.format(asUtcDate(d)),
        isToday: d === today,
      }))}
      blocks={blocks}
      firstHour={firstHour}
      lastHour={Math.min(24, lastHour)}
      granularity={ctx.granularityMinutes}
      timeZone={tz}
    />
  )
}

const WEEKDAY_HEADERS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function Month({
  dates,
  date,
  today,
  byDay,
  nav,
  f,
}: {
  dates: string[]
  date: string
  today: string
  byDay: Map<string, AgendaSession[]>
  nav: (v: View, d: string) => string
  f: ReturnType<typeof formatters>
}) {
  const month = date.slice(0, 7)
  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <caption className="sr-only">{f.month.format(asUtcDate(date))}</caption>
      <thead>
        <tr>
          {WEEKDAY_HEADERS.map((w) => (
            <th key={w} scope="col" className="py-2 font-medium text-ink-muted">
              {w}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: dates.length / 7 }, (_, w) => (
          <tr key={w}>
            {dates.slice(w * 7, w * 7 + 7).map((d) => {
              const list = byDay.get(d) ?? []
              const people = list.reduce((n, s) => n + activePeople(s).length, 0)
              const outside = d.slice(0, 7) !== month
              return (
                <td key={d} className="h-20 border border-rule p-0 align-top sm:h-24">
                  <Link
                    href={nav('dia', d)}
                    className={cn(
                      'flex h-full flex-col gap-1 p-1.5 hover:bg-surface-muted sm:p-2',
                      outside && 'text-ink-muted',
                      d === today && 'bg-surface-raised font-semibold text-accent',
                    )}
                  >
                    <span className="tabular">{Number(d.slice(8))}</span>
                    {list.length ? (
                      <span className="text-xs font-normal text-ink">
                        {list.length}
                        <span className="hidden sm:inline">
                          {list.length === 1 ? ' horário' : ' horários'}
                        </span>
                        <span className="sr-only sm:not-sr-only">
                          {people ? `, ${people} ${people === 1 ? 'pessoa' : 'pessoas'}` : ''}
                        </span>
                      </span>
                    ) : null}
                  </Link>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ListView({
  dates,
  byDay,
  f,
  nav,
}: {
  dates: string[]
  byDay: Map<string, AgendaSession[]>
  f: ReturnType<typeof formatters>
  nav: (v: View, d: string) => string
}) {
  const days = dates.filter((d) => byDay.has(d))
  if (days.length === 0) {
    return <EmptyState title="Nenhum horário nos próximos 14 dias." />
  }
  return (
    <div className="flex flex-col gap-8">
      {days.map((d) => (
        <section key={d} aria-labelledby={`d-${d}`} className="flex flex-col gap-2">
          <h2 id={`d-${d}`} className="text-lg font-medium first-letter:uppercase">
            <Link href={nav('dia', d)} className="underline-offset-4 hover:underline">
              {f.day.format(asUtcDate(d))}
            </Link>
          </h2>
          <ol className="flex flex-col gap-2">
            {(byDay.get(d) ?? []).map((s) => (
              <li key={s.id}>
                <SessionCard s={s} time={f.time} />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}
