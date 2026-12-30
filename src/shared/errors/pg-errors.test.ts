import { describe, expect, it } from 'vitest'
import { mapPgError } from './pg-errors'

const wrap = (cause: object) => Object.assign(new Error('Failed query: ...'), { cause })

describe('mapPgError', () => {
  it('maps a known exclusion constraint through the Drizzle wrapper', () => {
    expect(mapPgError(wrap({ code: '23P01', constraint_name: 'allocations_no_overlap' }))).toEqual({
      ok: false,
      error: { code: 'SLOT_TAKEN' },
    })
  })

  it('maps trigger-raised app codes only when allowed', () => {
    expect(
      mapPgError(wrap({ code: 'P0001', message: 'app:INVALID_TRANSITION from x' }))?.error.code,
    ).toBe('INVALID_TRANSITION')
    expect(
      mapPgError(wrap({ code: 'P0001', message: 'app:SLOT_TAKEN shared resource full' }))?.error
        .code,
    ).toBe('SLOT_TAKEN')
    expect(
      mapPgError(wrap({ code: 'P0001', message: 'app:VALIDATION too_many_pending' }))?.error,
    ).toEqual({ code: 'VALIDATION', details: { reason: 'too_many_pending' } })
    // Free text after the code is not a reason.
    expect(
      mapPgError(wrap({ code: 'P0001', message: 'app:VALIDATION outside booking window' }))?.error,
    ).toEqual({ code: 'VALIDATION' })
    // Codes no trigger raises are not trusted from a message.
    expect(mapPgError(wrap({ code: 'P0001', message: 'app:RATE_LIMITED forged' }))).toBeUndefined()
  })

  it('maps insufficient privilege and generic unique violations', () => {
    expect(mapPgError(wrap({ code: '42501' }))?.error.code).toBe('FORBIDDEN')
    expect(mapPgError(wrap({ code: '23505', constraint_name: 'other' }))?.error.code).toBe(
      'CONFLICT',
    )
  })

  it('returns undefined for non-database errors', () => {
    expect(mapPgError(new Error('boom'))).toBeUndefined()
    expect(mapPgError('x')).toBeUndefined()
  })
})
