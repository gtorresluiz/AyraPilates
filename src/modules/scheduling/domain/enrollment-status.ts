import { err, ok, type Result } from '@/shared/errors'
import { localDateOf } from '@/shared/time'

/**
 * The enrollment (a patient in a session) carries the state machine of the
 * appointment (docs/database.md §3). The database repeats this table in the
 * `enrollments_validate_transition` trigger as a second line of defence.
 */
export const ENROLLMENT_STATUSES = [
  'pending',
  'confirmed',
  'checked_in',
  'completed',
  'cancelled',
  'expired',
  'no_show',
] as const
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number]

export const ENROLLMENT_EVENTS = [
  'confirm',
  'cancel',
  'expire',
  'check_in',
  'mark_no_show',
  'undo_no_show',
  'complete',
] as const
export type EnrollmentEvent = (typeof ENROLLMENT_EVENTS)[number]

/** States that hold a place in the session and its resources. */
export const OCCUPYING_STATUSES: readonly EnrollmentStatus[] = [
  'pending',
  'confirmed',
  'checked_in',
]
/** States that count for the patient's no-overlap rule (invariant 4). */
export const OVERLAP_STATUSES: readonly EnrollmentStatus[] = [...OCCUPYING_STATUSES, 'completed']

export const STATUS_LABELS: Readonly<Record<EnrollmentStatus, string>> = {
  pending: 'Aguardando confirmação',
  confirmed: 'Confirmado',
  checked_in: 'Chegou',
  completed: 'Atendido',
  cancelled: 'Cancelado',
  expired: 'Expirado',
  no_show: 'Faltou',
}

export type Actor = 'staff' | 'patient' | 'system'

export type TransitionContext = {
  readonly now: Date
  readonly actor: Actor
  readonly startsAt: Date
  readonly endsAt: Date
  readonly timeZone: string
  readonly holdExpiresAt?: Date | null
  readonly reason?: string | null
}

type Guard = (c: TransitionContext) => Result<true>

/** Check-in opens one hour before the start; the reception arrives early. */
export const CHECK_IN_OPENS_MINUTES = 60

const only =
  (...actors: Actor[]): Guard =>
  (c) =>
    actors.includes(c.actor) ? ok(true) : err('FORBIDDEN', { reason: 'actor' })
const all =
  (...guards: Guard[]): Guard =>
  (c) => {
    for (const g of guards) {
      const r = g(c)
      if (!r.ok) return r
    }
    return ok(true)
  }

const holdExpired: Guard = (c) =>
  c.holdExpiresAt && c.holdExpiresAt.getTime() <= c.now.getTime()
    ? ok(true)
    : err('INVALID_TRANSITION', { reason: 'hold_not_expired' })

const afterStart: Guard = (c) =>
  c.now.getTime() >= c.startsAt.getTime()
    ? ok(true)
    : err('INVALID_TRANSITION', { reason: 'not_started' })

const checkInOpen: Guard = (c) =>
  c.now.getTime() >= c.startsAt.getTime() - CHECK_IN_OPENS_MINUTES * 60_000
    ? ok(true)
    : err('INVALID_TRANSITION', { reason: 'too_early' })

const sameLocalDay: Guard = (c) =>
  localDateOf(c.now, c.timeZone) === localDateOf(c.startsAt, c.timeZone)
    ? ok(true)
    : err('INVALID_TRANSITION', { reason: 'not_same_day' })

const withReason: Guard = (c) =>
  c.reason && c.reason.trim().length >= 3
    ? ok(true)
    : err('VALIDATION', { field: 'reason', reason: 'required' })

const notStartedYet: Guard = (c) =>
  c.now.getTime() < c.startsAt.getTime()
    ? ok(true)
    : err('INVALID_TRANSITION', { reason: 'already_started' })

/**
 * A patient may cancel only their own future appointment (deadline rules
 * are applied separately by `cancellationTerms`); staff may always cancel.
 */
const cancelGuard: Guard = (c) => (c.actor === 'patient' ? notStartedYet(c) : ok(true))

type Rule = { readonly to: EnrollmentStatus; readonly guard: Guard }

export const TRANSITIONS: Readonly<
  Record<EnrollmentStatus, Partial<Record<EnrollmentEvent, Rule>>>
> = {
  pending: {
    confirm: { to: 'confirmed', guard: only('staff') },
    cancel: { to: 'cancelled', guard: cancelGuard },
    expire: { to: 'expired', guard: all(only('system'), holdExpired) },
  },
  confirmed: {
    check_in: { to: 'checked_in', guard: all(only('staff'), checkInOpen) },
    cancel: { to: 'cancelled', guard: cancelGuard },
    mark_no_show: { to: 'no_show', guard: all(only('staff'), afterStart) },
  },
  checked_in: {
    complete: { to: 'completed', guard: all(only('staff'), afterStart) },
  },
  no_show: {
    undo_no_show: { to: 'confirmed', guard: all(only('staff'), sameLocalDay, withReason) },
  },
  completed: {},
  cancelled: {},
  expired: {},
}

/** Applies an event. Anything not in the table is `INVALID_TRANSITION`. */
export function transition(
  from: EnrollmentStatus,
  event: EnrollmentEvent,
  ctx: TransitionContext,
): Result<EnrollmentStatus> {
  const rule = TRANSITIONS[from][event]
  if (!rule) return err('INVALID_TRANSITION', { from, event })
  const g = rule.guard(ctx)
  if (!g.ok) return g
  return ok(rule.to)
}

export function isOccupying(s: EnrollmentStatus): boolean {
  return OCCUPYING_STATUSES.includes(s)
}
