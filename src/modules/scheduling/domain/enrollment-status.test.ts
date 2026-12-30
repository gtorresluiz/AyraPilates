import { describe, expect, it } from 'vitest'
import {
  ENROLLMENT_EVENTS,
  ENROLLMENT_STATUSES,
  transition,
  type EnrollmentEvent,
  type EnrollmentStatus,
  type TransitionContext,
} from './enrollment-status'

const TZ = 'America/Sao_Paulo'
const startsAt = new Date('2027-03-10T13:00:00Z') // 10:00 in São Paulo
const endsAt = new Date('2027-03-10T13:50:00Z')

/** A context in which every guard of a valid transition passes. */
function permissive(from: EnrollmentStatus, event: EnrollmentEvent): TransitionContext {
  const actor = event === 'expire' ? 'system' : 'staff'
  return {
    now: new Date('2027-03-10T14:00:00Z'), // after the start, same local day
    actor,
    startsAt,
    endsAt,
    timeZone: TZ,
    holdExpiresAt: new Date('2027-03-10T12:00:00Z'),
    reason: from === 'no_show' ? 'Chegou atrasada, avisou a recepção' : null,
  }
}

const VALID: Record<string, EnrollmentStatus> = {
  'pending:confirm': 'confirmed',
  'pending:cancel': 'cancelled',
  'pending:expire': 'expired',
  'confirmed:check_in': 'checked_in',
  'confirmed:cancel': 'cancelled',
  'confirmed:mark_no_show': 'no_show',
  'checked_in:complete': 'completed',
  'no_show:undo_no_show': 'confirmed',
}

describe('enrollment state machine: every state × event', () => {
  for (const from of ENROLLMENT_STATUSES) {
    for (const event of ENROLLMENT_EVENTS) {
      const key = `${from}:${event}`
      const expected = VALID[key]
      it(`${key} → ${expected ?? 'INVALID_TRANSITION'}`, () => {
        const r = transition(from, event, permissive(from, event))
        if (expected) {
          expect(r).toEqual({ ok: true, value: expected })
        } else {
          expect(r.ok).toBe(false)
          if (!r.ok) expect(r.error.code).toBe('INVALID_TRANSITION')
        }
      })
    }
  }
})

describe('guards', () => {
  const base = (over: Partial<TransitionContext>): TransitionContext => ({
    now: new Date('2027-03-10T14:00:00Z'),
    actor: 'staff',
    startsAt,
    endsAt,
    timeZone: TZ,
    ...over,
  })

  it('only staff confirm a pending request', () => {
    const r = transition('pending', 'confirm', base({ actor: 'patient' }))
    expect(r.ok || r.error.code).toBe('FORBIDDEN')
  })

  it('a hold expires only after its deadline, and only by the system', () => {
    const early = transition(
      'pending',
      'expire',
      base({ actor: 'system', holdExpiresAt: new Date('2027-03-10T15:00:00Z') }),
    )
    expect(early.ok || early.error.code).toBe('INVALID_TRANSITION')
    const byStaff = transition(
      'pending',
      'expire',
      base({ holdExpiresAt: new Date('2027-03-10T12:00:00Z') }),
    )
    expect(byStaff.ok || byStaff.error.code).toBe('FORBIDDEN')
    const noHold = transition('pending', 'expire', base({ actor: 'system', holdExpiresAt: null }))
    expect(noHold.ok).toBe(false)
  })

  it('no-show only after the start', () => {
    const r = transition(
      'confirmed',
      'mark_no_show',
      base({ now: new Date('2027-03-10T12:59:00Z') }),
    )
    expect(r.ok || r.error.code).toBe('INVALID_TRANSITION')
    expect(transition('confirmed', 'mark_no_show', base({ now: startsAt })).ok).toBe(true)
  })

  it('check-in opens one hour before the start', () => {
    const tooEarly = transition(
      'confirmed',
      'check_in',
      base({ now: new Date('2027-03-10T11:59:00Z') }),
    )
    expect(tooEarly.ok).toBe(false)
    const onTime = transition(
      'confirmed',
      'check_in',
      base({ now: new Date('2027-03-10T12:00:00Z') }),
    )
    expect(onTime.ok).toBe(true)
  })

  it('completing requires the session to have started', () => {
    const r = transition('checked_in', 'complete', base({ now: new Date('2027-03-10T12:30:00Z') }))
    expect(r.ok).toBe(false)
  })

  it('undoing a no-show needs a reason and the same local day', () => {
    const noReason = transition('no_show', 'undo_no_show', base({ reason: '  ' }))
    expect(noReason.ok || noReason.error.code).toBe('VALIDATION')
    // 00:30 next day in São Paulo (03:30Z) is another local day, even though
    // it is less than 24 h later.
    const nextDay = transition(
      'no_show',
      'undo_no_show',
      base({ reason: 'Erro de registro', now: new Date('2027-03-11T03:30:00Z') }),
    )
    expect(nextDay.ok || nextDay.error.code).toBe('INVALID_TRANSITION')
    // 23:30 local the same day (02:30Z next UTC day) is still the same day.
    const lateSameDay = transition(
      'no_show',
      'undo_no_show',
      base({ reason: 'Erro de registro', now: new Date('2027-03-11T02:30:00Z') }),
    )
    expect(lateSameDay.ok).toBe(true)
  })

  it('a patient cancels only before the start; staff any time', () => {
    const after = base({ actor: 'patient', now: new Date('2027-03-10T13:00:00Z') })
    expect(transition('confirmed', 'cancel', after).ok).toBe(false)
    const before = base({ actor: 'patient', now: new Date('2027-03-09T13:00:00Z') })
    expect(transition('confirmed', 'cancel', before).ok).toBe(true)
    expect(transition('confirmed', 'cancel', base({})).ok).toBe(true)
  })

  it('patients cannot check in, complete or mark no-shows', () => {
    for (const [from, ev] of [
      ['confirmed', 'check_in'],
      ['checked_in', 'complete'],
      ['confirmed', 'mark_no_show'],
      ['no_show', 'undo_no_show'],
    ] as const) {
      const r = transition(from, ev, base({ actor: 'patient', reason: 'motivo' }))
      expect(r.ok || r.error.code).toBe('FORBIDDEN')
    }
  })
})
