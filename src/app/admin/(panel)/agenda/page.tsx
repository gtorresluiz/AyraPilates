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
import { addDays, localDateOf, localTimeOf, type LocalDate } from '@/shared/time'
import { EmptyState, cn } from '@/shared/ui'
import { activePeople, PendingRequests, SessionCard } from './_lib/session-bits'
import {
  agendaHref,
  asUtcDate,
  formatters,
  mondayOf,
  parseView,
  shift,
  VIEW_LABELS,
  VIEWS,
  viewRange,
  type View,
} from './_lib/view'
import { WeekGrid, type WeekBlock } from './_lib/week-grid'

export const metadata: Metadata = { title: 'Agenda', robots: { index: false, follow: false } }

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

  const shortTitle =
    view === 'semana' || view === 'lista'
      ? f.rangeShort.formatRange(asUtcDate(dates[0]!), asUtcDate(dates.at(-1)!)).replaceAll('.', '')
      : null
  const iconButton =
    'inline-flex size-11 items-center justify-center rounded-full border border-rule bg-surface-raised hover:bg-surface-muted'

  return (
    <>
      <header className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="font-display text-3xl">Agenda</h1>
            <p className="text-ink-muted first-letter:uppercase" aria-live="polite">
              {shortTitle ? (
                <>
                  <span className="sm:hidden">{shortTitle}</span>
                  <span className="hidden sm:inline">{title}</span>
                </>
              ) : (
                title
              )}
            </p>
          </div>
          <nav aria-label="Período" className="flex shrink-0 items-center gap-1.5">
            <Link href={nav(view, shift(view, date, -1))} className={iconButton}>
              <span aria-hidden="true">‹</span>
              <span className="sr-only">Período anterior</span>
            </Link>
            <Link
              href={nav(view, today)}
              aria-current={dates.includes(today) ? 'date' : undefined}
              className="inline-flex min-h-11 items-center rounded-full border border-rule bg-surface-raised px-4 text-sm font-medium hover:bg-surface-muted"
            >
              Hoje
            </Link>
            <Link href={nav(view, shift(view, date, 1))} className={iconButton}>
              <span aria-hidden="true">›</span>
              <span className="sr-only">Próximo período</span>
            </Link>
          </nav>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <nav
            aria-label="Visualização"
            className="grid grid-cols-4 rounded-full border border-rule bg-surface-raised p-1 md:inline-grid md:w-96"
          >
            {VIEWS.map((v) => (
              <Link
                key={v}
                href={nav(v, date)}
                aria-current={v === view ? 'page' : undefined}
                className={cn(
                  'flex min-h-10 items-center justify-center rounded-full text-sm',
                  v === view ? 'bg-ink font-medium text-surface' : 'hover:bg-surface-muted',
                )}
              >
                {VIEW_LABELS[v]}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-x-5 text-sm">
            <Link href="/admin/agenda/turmas" className="py-2 underline underline-offset-4">
              Turmas fixas
            </Link>
            <Link href="/admin/agenda/bloqueios" className="py-2 underline underline-offset-4">
              Bloqueios
            </Link>
            {/* On phones this floats above the tab bar, within thumb reach. */}
            <Link
              href={`/admin/agenda/novo?data=${date}`}
              className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 font-medium text-surface shadow-lg shadow-ink/20 hover:bg-grafite md:static md:ml-auto md:min-h-11 md:shadow-none"
            >
              <span aria-hidden="true" className="text-xl leading-none">
                +
              </span>
              Novo agendamento
            </Link>
          </div>
        </div>

        {ctx.professionals.length > 1 ? (
          <nav aria-label="Profissional" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <ul className="flex w-max gap-2">
              {[{ id: null, name: 'Todas' }, ...ctx.professionals].map((p) => {
                const active = (professionalId ?? null) === p.id
                return (
                  <li key={p.id ?? 'all'}>
                    <Link
                      href={agendaHref({ view, date, professionalId: p.id })}
                      aria-current={active ? 'true' : undefined}
                      className={cn(
                        'inline-flex min-h-10 items-center rounded-full border px-4 text-sm whitespace-nowrap',
                        active
                          ? 'border-ink bg-ink text-surface'
                          : 'border-rule bg-surface-raised hover:bg-surface-muted',
                      )}
                    >
                      {p.name}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
        ) : null}

        {view === 'dia' ? (
          <DayStrip date={date} today={today} nav={(d) => nav('dia', d)} f={f} />
        ) : null}
      </header>

      <PendingRequests pending={pending} full={f.full} time={f.time} />

      {view === 'dia' ? (
        <DayList sessions={sessions} time={f.time} date={date} />
      ) : view === 'semana' ? (
        <>
          <div className="md:hidden">
            <ListView dates={dates} byDay={byDay} f={f} nav={nav} today={today} showEmpty />
          </div>
          <div className="hidden md:block">
            <Week
              dates={dates}
              today={today}
              sessions={sessions}
              tz={tz}
              ctx={ctx}
              f={f}
              now={new Date()}
            />
          </div>
        </>
      ) : view === 'mes' ? (
        <Month dates={dates} date={date} today={today} byDay={byDay} nav={nav} f={f} />
      ) : (
        <ListView dates={dates} byDay={byDay} f={f} nav={nav} today={today} />
      )}
    </>
  )
}

/** The week around the chosen day, one tap per day (recognition over recall). */
function DayStrip({
  date,
  today,
  nav,
  f,
}: {
  date: LocalDate
  today: string
  nav: (d: string) => string
  f: ReturnType<typeof formatters>
}) {
  const monday = mondayOf(date)
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  return (
    <nav aria-label="Dias da semana">
      <ul className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const selected = d === date
          return (
            <li key={d}>
              <Link
                href={nav(d)}
                aria-current={selected ? 'date' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg text-sm',
                  selected ? 'bg-ink text-surface' : 'hover:bg-surface-muted',
                )}
              >
                <span className="sr-only">
                  {f.day.format(asUtcDate(d))}
                  {d === today ? ', hoje' : ''}
                </span>
                <span
                  aria-hidden="true"
                  className={cn('text-xs capitalize', selected ? 'text-surface' : 'text-ink-muted')}
                >
                  {f.weekdayNarrow.format(asUtcDate(d)).replace('.', '')}
                </span>
                <span aria-hidden="true" className="font-medium tabular">
                  {Number(d.slice(8))}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-1 rounded-full',
                    d === today ? (selected ? 'bg-surface' : 'bg-accent') : 'bg-transparent',
                  )}
                />
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function DayList({
  sessions,
  time,
  date,
}: {
  sessions: AgendaSession[]
  time: Intl.DateTimeFormat
  date: string
}) {
  if (sessions.length === 0) {
    return (
      <EmptyState
        title="Nenhum horário neste dia."
        action={
          <Link
            href={`/admin/agenda/novo?data=${date}`}
            className="text-accent underline underline-offset-4"
          >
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
                <td key={d} className="h-16 border border-rule p-0 align-top sm:h-24">
                  <Link
                    href={nav('dia', d)}
                    aria-current={d === today ? 'date' : undefined}
                    className={cn(
                      'flex h-full flex-col items-center gap-1 p-1 hover:bg-surface-muted sm:items-start sm:p-2',
                      outside && 'text-ink-muted',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-7 items-center justify-center rounded-full tabular',
                        d === today && 'bg-ink font-semibold text-surface',
                      )}
                    >
                      {Number(d.slice(8))}
                    </span>
                    {list.length ? (
                      <span className="rounded-full bg-surface-muted px-1.5 text-xs text-ink tabular">
                        {list.length}
                        <span className="sr-only sm:not-sr-only">
                          {list.length === 1 ? ' horário' : ' horários'}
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
  today,
  showEmpty = false,
}: {
  dates: string[]
  byDay: Map<string, AgendaSession[]>
  f: ReturnType<typeof formatters>
  nav: (v: View, d: string) => string
  today: string
  /** Week on phones: every day appears, so a free day reads as free. */
  showEmpty?: boolean
}) {
  const days = showEmpty ? dates : dates.filter((d) => byDay.has(d))
  if (days.length === 0) {
    return <EmptyState title="Nenhum horário nos próximos 14 dias." />
  }
  return (
    <div className="flex flex-col gap-6">
      {days.map((d) => {
        const list = byDay.get(d) ?? []
        return (
          <section key={d} aria-labelledby={`d-${d}`} className="flex flex-col gap-2">
            <h2
              id={`d-${d}`}
              className="sticky top-0 z-10 -mx-4 flex items-center gap-2 bg-surface/95 px-4 py-2 text-base font-medium backdrop-blur sm:mx-0 sm:px-0"
            >
              <Link
                href={nav('dia', d)}
                className="underline-offset-4 first-letter:uppercase hover:underline"
              >
                {f.day.format(asUtcDate(d))}
              </Link>
              {d === today ? (
                <span className="rounded-full bg-ink px-2 py-0.5 text-xs text-surface">Hoje</span>
              ) : null}
            </h2>
            {list.length ? (
              <ol className="flex flex-col gap-2">
                {list.map((s) => (
                  <li key={s.id}>
                    <SessionCard s={s} time={f.time} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-muted">Nada marcado.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
