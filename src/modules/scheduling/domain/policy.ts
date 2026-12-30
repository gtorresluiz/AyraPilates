import { err, ok, type Result } from '@/shared/errors'
import type { Actor, EnrollmentStatus } from './enrollment-status'

/** The clinic's booking rules (`clinic_settings`). */
export type BookingPolicy = {
  readonly minLeadMinutes: number
  readonly maxLeadDays: number
  readonly cancelDeadlineHours: number
  readonly lateCancelEffect: 'consume' | 'refund'
  readonly noShowEffect: 'consume' | 'refund'
}

const MINUTE = 60_000

/**
 * Online booking must respect the minimum notice and the horizon. Staff book
 * anything, including past sessions entered after the fact.
 */
export function checkBookingWindow(
  startsAt: Date,
  now: Date,
  actor: Actor,
  policy: BookingPolicy,
): Result<true> {
  if (actor !== 'patient') return ok(true)
  const ahead = startsAt.getTime() - now.getTime()
  if (ahead < policy.minLeadMinutes * MINUTE) {
    return err('VALIDATION', {
      field: 'startsAt',
      reason: 'min_lead',
      minutes: policy.minLeadMinutes,
    })
  }
  if (ahead > policy.maxLeadDays * 24 * 60 * MINUTE) {
    return err('VALIDATION', { field: 'startsAt', reason: 'max_lead', days: policy.maxLeadDays })
  }
  return ok(true)
}

/** The last instant to cancel without the late-cancel rule. */
export function cancelDeadline(startsAt: Date, policy: BookingPolicy): Date {
  return new Date(startsAt.getTime() - policy.cancelDeadlineHours * 60 * MINUTE)
}

export type CancellationTerms = {
  readonly late: boolean
  /** Whether the credit used for this enrollment goes back to the package. */
  readonly refund: boolean
}

/**
 * Cancelling after the deadline: staff may still do it (the cancellation is
 * flagged `late` and the credit follows `lateCancelEffect`); the patient is
 * told to contact the clinic (`TOO_LATE_TO_CANCEL`).
 */
export function cancellationTerms(
  startsAt: Date,
  now: Date,
  actor: Actor,
  policy: BookingPolicy,
): Result<CancellationTerms> {
  const late = now.getTime() > cancelDeadline(startsAt, policy).getTime()
  if (late && actor === 'patient') {
    return err('TOO_LATE_TO_CANCEL', { deadline: cancelDeadline(startsAt, policy).toISOString() })
  }
  return ok({ late, refund: !late || policy.lateCancelEffect === 'refund' })
}

/**
 * What happens to the credit on each transition (docs/database.md §3).
 * - `refund`: reverse the `use` entry, if there is one.
 * - `debit`: use a credit again (undoing a refunded no-show).
 */
export type CreditEffect = 'none' | 'refund' | 'debit'

export function creditEffect(
  from: EnrollmentStatus,
  to: EnrollmentStatus,
  policy: BookingPolicy,
  terms?: CancellationTerms,
): CreditEffect {
  if (to === 'expired') return 'refund'
  if (to === 'cancelled') return terms?.refund === false ? 'none' : 'refund'
  if (to === 'no_show') return policy.noShowEffect === 'refund' ? 'refund' : 'none'
  if (from === 'no_show' && to === 'confirmed') {
    return policy.noShowEffect === 'refund' ? 'debit' : 'none'
  }
  return 'none'
}
