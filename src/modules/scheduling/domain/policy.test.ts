import { describe, expect, it } from 'vitest'
import { cancellationTerms, checkBookingWindow, creditEffect, type BookingPolicy } from './policy'

const policy: BookingPolicy = {
  minLeadMinutes: 120,
  maxLeadDays: 60,
  cancelDeadlineHours: 24,
  lateCancelEffect: 'consume',
  noShowEffect: 'consume',
}
const startsAt = new Date('2027-03-10T13:00:00Z')
const hoursBefore = (h: number) => new Date(startsAt.getTime() - h * 3_600_000)

describe('booking window', () => {
  it('patients need the minimum notice', () => {
    const r = checkBookingWindow(startsAt, hoursBefore(1.99), 'patient', policy)
    expect(r.ok || r.error.details?.reason).toBe('min_lead')
    expect(checkBookingWindow(startsAt, hoursBefore(2), 'patient', policy).ok).toBe(true)
  })

  it('patients cannot book past the horizon', () => {
    const r = checkBookingWindow(startsAt, hoursBefore(60 * 24 + 1), 'patient', policy)
    expect(r.ok || r.error.details?.reason).toBe('max_lead')
  })

  it('staff are not bound by the window (entering past sessions)', () => {
    expect(checkBookingWindow(startsAt, hoursBefore(-48), 'staff', policy).ok).toBe(true)
  })
})

describe('cancellation terms', () => {
  it('before the deadline: not late, credit refunded', () => {
    expect(cancellationTerms(startsAt, hoursBefore(24), 'patient', policy)).toEqual({
      ok: true,
      value: { late: false, refund: true },
    })
  })

  it('after the deadline the patient is sent to the clinic', () => {
    const r = cancellationTerms(startsAt, hoursBefore(23.9), 'patient', policy)
    expect(r.ok || r.error.code).toBe('TOO_LATE_TO_CANCEL')
  })

  it('after the deadline staff cancel, flagged late, credit per policy', () => {
    expect(cancellationTerms(startsAt, hoursBefore(2), 'staff', policy)).toEqual({
      ok: true,
      value: { late: true, refund: false },
    })
    const lenient = { ...policy, lateCancelEffect: 'refund' as const }
    expect(cancellationTerms(startsAt, hoursBefore(2), 'staff', lenient)).toEqual({
      ok: true,
      value: { late: true, refund: true },
    })
  })
})

describe('credit effects', () => {
  it('expiry and early cancellation refund', () => {
    expect(creditEffect('pending', 'expired', policy)).toBe('refund')
    expect(creditEffect('confirmed', 'cancelled', policy, { late: false, refund: true })).toBe(
      'refund',
    )
  })

  it('late cancellation keeps the debit by default', () => {
    expect(creditEffect('confirmed', 'cancelled', policy, { late: true, refund: false })).toBe(
      'none',
    )
  })

  it('no-show follows the policy, and undoing it re-debits only if refunded', () => {
    expect(creditEffect('confirmed', 'no_show', policy)).toBe('none')
    expect(creditEffect('no_show', 'confirmed', policy)).toBe('none')
    const lenient = { ...policy, noShowEffect: 'refund' as const }
    expect(creditEffect('confirmed', 'no_show', lenient)).toBe('refund')
    expect(creditEffect('no_show', 'confirmed', lenient)).toBe('debit')
  })

  it('other transitions do not touch credit', () => {
    expect(creditEffect('pending', 'confirmed', policy)).toBe('none')
    expect(creditEffect('confirmed', 'checked_in', policy)).toBe('none')
    expect(creditEffect('checked_in', 'completed', policy)).toBe('none')
  })
})
