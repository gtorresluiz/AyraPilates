import Link from 'next/link'
import {
  STATUS_LABELS,
  type AgendaSession,
  type EnrollmentStatus,
  type pendingRequests,
} from '@/modules/scheduling'
import { cn } from '@/shared/ui'

export const SESSION_STATUS_LABELS: Record<AgendaSession['status'], string> = {
  scheduled: 'Agendada',
  cancelled: 'Cancelada',
  completed: 'Concluída',
}

const TONE: Record<EnrollmentStatus, string> = {
  pending: 'border-dashed border-ink text-ink',
  confirmed: 'border-ink/30 text-ink',
  checked_in: 'border-accent text-accent',
  completed: 'border-ink/20 text-ink-muted',
  cancelled: 'border-ink/20 text-ink-muted line-through',
  expired: 'border-ink/20 text-ink-muted line-through',
  no_show: 'border-erro text-erro',
}

export function StatusTag({ status }: { status: EnrollmentStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-xs border px-1.5 py-0.5 text-xs',
        TONE[status],
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  )
}

/** People who still hold a place, for summaries; the detail page lists everyone. */
export const activePeople = (s: AgendaSession) =>
  s.enrollments.filter((e) => e.status !== 'cancelled' && e.status !== 'expired')

export function SessionCard({
  s,
  time,
  badge,
  past = false,
}: {
  s: AgendaSession
  time: Intl.DateTimeFormat
  /** Already over: drawn flat, without lowering contrast. */
  past?: boolean
  /** Short marker such as "Agora" or "A seguir", shown as text, not colour alone. */
  badge?: string
}) {
  const people = activePeople(s)
  const cancelled = s.status === 'cancelled'
  return (
    <Link
      href={`/admin/agenda/sessao/${s.id}`}
      className={cn(
        'grid grid-cols-[3.25rem_1fr] gap-x-3 border-l-4 bg-surface-raised py-3 pr-4 pl-3 hover:bg-surface-muted sm:grid-cols-[4rem_1fr] sm:gap-x-5 sm:pl-4',
        (cancelled || past) && 'bg-surface-muted',
      )}
      style={{ borderLeftColor: s.color ?? 'var(--color-ink)' }}
    >
      <span className="flex flex-col tabular">
        <span className="font-medium">{time.format(new Date(s.startsAt))}</span>
        <span className="text-sm text-ink-muted">
          <span className="sr-only">até </span>
          {time.format(new Date(s.endsAt))}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className={cn('font-medium', cancelled && 'line-through')}>{s.serviceName}</span>
          {s.modality === 'group' ? (
            <span className="text-sm text-ink-muted">
              {s.active}/{s.capacity} vagas
            </span>
          ) : null}
          {cancelled ? <span className="text-sm text-erro">cancelada</span> : null}
          {badge ? (
            <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-surface">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="truncate text-sm text-ink-muted">
          {s.professionalName}
          {s.rooms.length ? ` · ${s.rooms.join(', ')}` : ''}
        </span>
        {people.length ? (
          <span className="flex flex-col gap-1 text-sm">
            {people.map((e) => (
              <span key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0">{e.patientName}</span> <StatusTag status={e.status} />
              </span>
            ))}
          </span>
        ) : s.modality === 'group' && !cancelled ? (
          <span className="text-sm text-ink-muted">Sem alunos ainda.</span>
        ) : null}
      </span>
    </Link>
  )
}

export type PendingRequest = Awaited<ReturnType<typeof pendingRequests>>[number]

/** Online requests waiting for the clinic, each a full-width tap target. */
export function PendingRequests({
  pending,
  full,
  time,
}: {
  pending: PendingRequest[]
  full: Intl.DateTimeFormat
  time: Intl.DateTimeFormat
}) {
  if (!pending.length) return null
  return (
    <section
      aria-labelledby="pedidos"
      className="flex flex-col border border-alerta/50 bg-surface-raised"
    >
      <h2 id="pedidos" className="flex items-center gap-2 px-4 pt-3 pb-2 font-medium">
        <span aria-hidden="true" className="size-2 rounded-full bg-alerta" />
        {pending.length === 1
          ? '1 pedido aguardando confirmação'
          : `${pending.length} pedidos aguardando confirmação`}
      </h2>
      <ul className="flex flex-col divide-y divide-rule border-t border-rule">
        {pending.map((p) => (
          <li key={p.id}>
            <Link
              href={`/admin/agenda/sessao/${p.sessionId}`}
              className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 hover:bg-surface-muted"
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{p.patientName}</span>
                <span className="text-sm text-ink-muted first-letter:uppercase">
                  {p.serviceName}, {full.format(p.startsAt)}
                </span>
                <span className="text-sm text-alerta">
                  Reserva até {time.format(p.holdExpiresAt)}
                </span>
              </span>
              <span aria-hidden="true" className="text-ink-muted">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
