import { describe, expect, it } from 'vitest'
import { addDays, localDateOf, localTimeOf, weekdayOf, zonedToInstant } from './zoned'

const SP = 'America/Sao_Paulo'
const NY = 'America/New_York'

describe('zonedToInstant', () => {
  it('converts São Paulo local time (UTC-3, no DST since 2019)', () => {
    expect(zonedToInstant('2026-12-28', '08:00', SP).toISOString()).toBe('2026-12-28T11:00:00.000Z')
    expect(zonedToInstant('2026-07-01', '19:30', SP).toISOString()).toBe('2026-07-01T22:30:00.000Z')
  })

  it('handles historical São Paulo DST (2018-11-04 jumped 00:00 → 01:00)', () => {
    // 00:30 did not exist; shifted forward by the gap.
    expect(zonedToInstant('2018-11-04', '00:30', SP).toISOString()).toBe('2018-11-04T03:30:00.000Z')
    // 10:00 in DST is UTC-2.
    expect(zonedToInstant('2018-11-04', '10:00', SP).toISOString()).toBe('2018-11-04T12:00:00.000Z')
  })

  it('resolves ambiguous fall-back time to the earlier instant (New York)', () => {
    // 2026-11-01 01:30 happens twice in New York; earlier one is EDT (UTC-4).
    expect(zonedToInstant('2026-11-01', '01:30', NY).toISOString()).toBe('2026-11-01T05:30:00.000Z')
  })

  it('shifts non-existent spring-forward time (New York 2026-03-08 02:30)', () => {
    expect(zonedToInstant('2026-03-08', '02:30', NY).toISOString()).toBe('2026-03-08T07:30:00.000Z')
  })

  it('does not depend on the process time zone', () => {
    const original = process.env.TZ
    process.env.TZ = 'Asia/Tokyo'
    try {
      expect(zonedToInstant('2026-12-28', '08:00', SP).toISOString()).toBe(
        '2026-12-28T11:00:00.000Z',
      )
    } finally {
      process.env.TZ = original
    }
  })

  it('rejects malformed input', () => {
    expect(() => zonedToInstant('2026-1-2', '08:00', SP)).toThrow(RangeError)
    expect(() => zonedToInstant('2026-01-02', '24:00', SP)).toThrow(RangeError)
  })
})

describe('local parts', () => {
  it('reads local date and time across the UTC midnight boundary', () => {
    const instant = new Date('2026-12-29T02:30:00.000Z') // 23:30 on the 28th in SP
    expect(localDateOf(instant, SP)).toBe('2026-12-28')
    expect(localTimeOf(instant, SP)).toBe('23:30')
  })

  it('computes weekday and adds days across month and year ends', () => {
    expect(weekdayOf('2026-12-28')).toBe(1) // Monday
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })
})
