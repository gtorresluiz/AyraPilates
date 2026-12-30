import type { Metadata } from 'next'
import Link from 'next/link'
import { agendaContext, agendaRange, pendingRequests } from '@/modules/scheduling'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { addDays, localDateOf, zonedToInstant } from '@/shared/time'
import { EmptyState } from '@/shared/ui'
import { activePeople, PendingRequests, SessionCard } from './agenda/_lib/session-bits'
import { agendaHref, asUtcDate, formatters } from './agenda/_lib/view'

export const metadata: Metadata = { title: 'Hoje', robots: { index: false, follow: false } }

/**
 * The first screen of the day: what is happening now, what comes next and
 * what needs an answer. A therapist sees only their own sessions (RLS).
 */
export default async function TodayPage() {
  const staff = await requireStaff({ next: '/admin' })
  const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
  const ctx = await agendaContext(scope)
  const tz = ctx.timeZone
  const now = new Date()
  const today = localDateOf(now, tz)
  const [sessions, pending] = await Promise.all([
    agendaRange(
      scope,
      zonedToInstant(today, '00:00', tz),
      zonedToInstant(addDays(today, 1), '00:00', tz),
    ),
    pendingRequests(scope),
  ])
  const f = formatters(tz)
  const firstName = staff.fullName.split(' ')[0]
  const live = sessions.filter((s) => s.status !== 'cancelled')
  const current = live.find((s) => new Date(s.startsAt) <= now && new Date(s.endsAt) > now)
  const next = live.find((s) => new Date(s.startsAt) > now)
  const people = live.reduce((n, s) => n + activePeople(s).length, 0)
  const remaining = live.filter((s) => new Date(s.endsAt) > now).length

  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-sm text-ink-muted first-letter:uppercase">
          {f.day.format(asUtcDate(today))}
        </p>
        <h1 className="font-display text-3xl">{firstName ? `Olá, ${firstName}` : 'Hoje'}</h1>
      </header>

      <dl className="grid grid-cols-3 divide-x divide-rule border border-rule bg-surface-raised text-center">
        <Stat label={live.length === 1 ? 'horário' : 'horários'} value={live.length} />
        <Stat label={people === 1 ? 'pessoa' : 'pessoas'} value={people} />
        <Stat label="ainda hoje" value={remaining} />
      </dl>

      <PendingRequests pending={pending} full={f.full} time={f.time} />

      <section aria-labelledby="dia" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="dia" className="text-lg font-medium">
            Agenda de hoje
          </h2>
          <Link
            href={agendaHref({ view: 'dia', date: today })}
            className="text-sm underline underline-offset-4"
          >
            Abrir na agenda
          </Link>
        </div>
        {sessions.length ? (
          <ol className="flex flex-col gap-2" aria-label="Horários de hoje">
            {sessions.map((s) => {
              const ended = new Date(s.endsAt) <= now
              return (
                <li key={s.id}>
                  <SessionCard
                    s={s}
                    time={f.time}
                    past={ended}
                    badge={
                      s.id === current?.id ? 'Agora' : s.id === next?.id ? 'A seguir' : undefined
                    }
                  />
                </li>
              )
            })}
          </ol>
        ) : (
          <EmptyState title="Nenhum horário hoje.">
            Use os atalhos abaixo para marcar alguém.
          </EmptyState>
        )}
      </section>

      <nav aria-label="Atalhos" className="grid grid-cols-2 gap-2">
        <Link
          href={`/admin/agenda/novo?data=${today}`}
          className="flex min-h-14 items-center justify-center gap-2 bg-ink px-3 text-center font-medium text-surface hover:bg-grafite"
        >
          <span aria-hidden="true" className="text-xl leading-none">
            +
          </span>
          Agendar
        </Link>
        <Link
          href="/admin/pacientes/novo"
          className="flex min-h-14 items-center justify-center gap-2 border border-ink px-3 text-center font-medium hover:bg-surface-muted"
        >
          <span aria-hidden="true" className="text-xl leading-none">
            +
          </span>
          Novo paciente
        </Link>
      </nav>
    </>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse gap-0.5 px-2 py-3">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="font-display text-3xl tabular">{value}</dd>
    </div>
  )
}
