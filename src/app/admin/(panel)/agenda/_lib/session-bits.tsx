import Link from 'next/link'
import { STATUS_LABELS, type AgendaSession, type EnrollmentStatus } from '@/modules/scheduling'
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

export function SessionCard({ s, time }: { s: AgendaSession; time: Intl.DateTimeFormat }) {
  const people = activePeople(s)
  const cancelled = s.status === 'cancelled'
  return (
    <Link
      href={`/admin/agenda/sessao/${s.id}`}
      className={cn(
        'flex flex-col gap-2 border-l-4 bg-surface-raised px-4 py-3 hover:bg-surface-muted sm:flex-row sm:items-start sm:gap-6',
        cancelled && 'opacity-60',
      )}
      style={{ borderLeftColor: s.color ?? 'var(--color-ink)' }}
    >
      <span className="shrink-0 font-medium tabular sm:w-28">
        {time.format(new Date(s.startsAt))}–{time.format(new Date(s.endsAt))}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium">
          {s.serviceName}
          {s.modality === 'group' ? (
            <span className="font-normal text-ink-muted">
              {' '}
              · {s.active}/{s.capacity} vagas
            </span>
          ) : null}
          {cancelled ? <span className="font-normal text-erro"> · cancelada</span> : null}
        </span>
        <span className="text-sm text-ink-muted">
          {s.professionalName}
          {s.rooms.length ? ` · ${s.rooms.join(', ')}` : ''}
        </span>
        {people.length ? (
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {people.map((e) => (
              <span key={e.id} className="flex items-center gap-1.5">
                {e.patientName} <StatusTag status={e.status} />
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
