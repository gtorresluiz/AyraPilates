import { describe, expect, it } from 'vitest'
import { localTimeOf } from '@/shared/time'
import { occurrences, splitAt, validateRule, type SeriesRule } from './recurrence'

const TZ = 'America/Sao_Paulo'
const tuesThu: SeriesRule = {
  weekdays: [2, 4],
  startLocal: '18:00',
  durationMinutes: 55,
  startsOn: '2027-03-01',
  endsOn: null,
}

describe('series rules', () => {
  it('rejects empty, repeated or out-of-range weekdays', () => {
    expect(validateRule({ ...tuesThu, weekdays: [] }).ok).toBe(false)
    expect(validateRule({ ...tuesThu, weekdays: [2, 2] }).ok).toBe(false)
    expect(validateRule({ ...tuesThu, weekdays: [7] }).ok).toBe(false)
  })

  it('rejects an end before the start', () => {
    expect(validateRule({ ...tuesThu, endsOn: '2027-02-28' }).ok).toBe(false)
  })
})

describe('occurrences', () => {
  it('generates the weekdays in range, in local time', () => {
    const o = occurrences(tuesThu, '2027-03-01', '2027-03-14', TZ)
    expect(o.map((x) => x.date)).toEqual(['2027-03-02', '2027-03-04', '2027-03-09', '2027-03-11'])
    expect(o[0]?.startsAt.toISOString()).toBe('2027-03-02T21:00:00.000Z')
    expect(o[0]?.endsAt.toISOString()).toBe('2027-03-02T21:55:00.000Z')
  })

  it('respects starts_on, ends_on and skipped dates', () => {
    const o = occurrences(
      { ...tuesThu, startsOn: '2027-03-04', endsOn: '2027-03-11' },
      '2027-03-01',
      '2027-03-31',
      TZ,
      new Set(['2027-03-09']),
    )
    expect(o.map((x) => x.date)).toEqual(['2027-03-04', '2027-03-11'])
  })

  it('keeps the wall-clock time across a DST change', () => {
    // New York switches on 2027-03-14; the class stays at 18:00 local.
    const o = occurrences(
      { ...tuesThu, weekdays: [5, 1] },
      '2027-03-12',
      '2027-03-15',
      'America/New_York',
    )
    expect(o.map((x) => localTimeOf(x.startsAt, 'America/New_York'))).toEqual(['18:00', '18:00'])
    expect(o.map((x) => x.startsAt.toISOString())).toEqual([
      '2027-03-12T23:00:00.000Z',
      '2027-03-15T22:00:00.000Z',
    ])
  })
})

describe('"this and the following"', () => {
  it('ends the original the day before and starts a new one', () => {
    const r = splitAt(tuesThu, '2027-03-09', { startLocal: '19:00' })
    expect(r.ok && r.value.before?.endsOn).toBe('2027-03-08')
    expect(r.ok && r.value.after).toEqual({
      ...tuesThu,
      startsOn: '2027-03-09',
      startLocal: '19:00',
    })
  })

  it('split on the first day leaves no original', () => {
    const r = splitAt(tuesThu, '2027-03-01', { weekdays: [1] })
    expect(r.ok && r.value.before).toBeNull()
  })

  it('refuses dates outside the series and invalid changes', () => {
    expect(splitAt(tuesThu, '2027-02-01', {}).ok).toBe(false)
    expect(splitAt(tuesThu, '2027-03-09', { weekdays: [] }).ok).toBe(false)
  })

  it('the two halves together give the same dates as the original', () => {
    const r = splitAt(tuesThu, '2027-03-09', {})
    if (!r.ok || !r.value.before) throw new Error('split failed')
    const whole = occurrences(tuesThu, '2027-03-01', '2027-03-31', TZ)
    const parts = [
      ...occurrences(r.value.before, '2027-03-01', '2027-03-31', TZ),
      ...occurrences(r.value.after, '2027-03-01', '2027-03-31', TZ),
    ]
    expect(parts).toEqual(whole)
  })
})
