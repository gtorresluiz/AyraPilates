import { describe, expect, it } from 'vitest'
import { zonedToInstant, type LocalDate } from '@/shared/time'
import {
  checkSlot,
  nearestSlots,
  openWindows,
  slotsOn,
  type ResourceCalendar,
  type SlotSearch,
} from './availability'
import { interval, maxConcurrent, merge, overlaps, withBuffers } from './interval'

const TZ = 'America/Sao_Paulo'
const DAY: LocalDate = '2027-03-10' // a Wednesday
const at = (time: string, date: string = DAY) => zonedToInstant(date, time, TZ)
const busy = (from: string, to: string) => interval(at(from), at(to))

const mayara: ResourceCalendar = {
  id: 'pro-mayara',
  workingHours: [
    { weekday: 3, start: '08:00', end: '12:00' },
    { weekday: 3, start: '14:00', end: '18:00' },
  ],
  exceptions: [],
  busy: [],
  sharing: 'exclusive',
  capacity: 1,
}
const room: ResourceCalendar = {
  id: 'room-1',
  workingHours: null,
  exceptions: [],
  busy: [],
  sharing: 'exclusive',
  capacity: 1,
}

function search(
  over: Partial<SlotSearch> = {},
  cals: ResourceCalendar[] = [mayara, room],
): SlotSearch {
  return {
    timeZone: TZ,
    granularityMinutes: 30,
    durationMinutes: 50,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 10,
    requirements: [
      { key: 'professional', candidates: ['pro-mayara'], quantity: 1 },
      { key: 'room', candidates: ['room-1'], quantity: 1 },
    ],
    resources: new Map(cals.map((c) => [c.id, c])),
    ...over,
  }
}

const times = (slots: { startsAt: Date }[]) =>
  slots.map((s) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, timeStyle: 'short' }).format(s.startsAt),
  )

describe('intervals', () => {
  it('are half-open: back-to-back does not overlap', () => {
    expect(overlaps(busy('10:00', '11:00'), busy('11:00', '12:00'))).toBe(false)
    expect(overlaps(busy('10:00', '11:00'), busy('10:59', '12:00'))).toBe(true)
  })

  it('buffers extend the occupied interval (docs/database.md §2.3)', () => {
    const occ = withBuffers(busy('10:00', '10:50'), 0, 10)
    expect(overlaps(occ, busy('11:00', '11:50'))).toBe(false)
    expect(overlaps(occ, busy('10:55', '11:45'))).toBe(true)
  })

  it('merge joins touching and overlapping intervals', () => {
    expect(merge([busy('10:00', '11:00'), busy('09:00', '10:00'), busy('13:00', '14:00')])).toEqual(
      [busy('09:00', '11:00'), busy('13:00', '14:00')],
    )
  })

  it('maxConcurrent counts simultaneous intervals, not all that touch', () => {
    expect(maxConcurrent([busy('09:00', '10:00'), busy('10:00', '11:00')])).toBe(1)
    expect(
      maxConcurrent([busy('09:00', '10:30'), busy('10:00', '11:00'), busy('10:15', '10:20')]),
    ).toBe(3)
  })

  it('rejects empty intervals', () => {
    expect(() => interval(at('10:00'), at('10:00'))).toThrow()
  })
})

describe('open windows', () => {
  it('uses the working hours of the weekday', () => {
    expect(openWindows(mayara, DAY, TZ)).toEqual([busy('08:00', '12:00'), busy('14:00', '18:00')])
    expect(openWindows(mayara, '2027-03-11', TZ)).toEqual([]) // Thursday: closed
  })

  it('an exception replaces the day; null closes it', () => {
    const special = {
      ...mayara,
      exceptions: [{ date: DAY, start: '09:00', end: '10:00' }],
    } as const
    expect(openWindows(special, DAY, TZ)).toEqual([busy('09:00', '10:00')])
    const closed = { ...mayara, exceptions: [{ date: DAY, start: null, end: null }] }
    expect(openWindows(closed, DAY, TZ)).toEqual([])
  })

  it('respects validity ranges', () => {
    const future = {
      ...mayara,
      workingHours: [{ weekday: 3, start: '08:00', end: '09:00', validFrom: '2027-04-01' }],
    } as const
    expect(openWindows(future, DAY, TZ)).toEqual([])
  })

  it('a resource without hours of its own is unconstrained', () => {
    expect(openWindows(room, DAY, TZ)).toBeNull()
  })
})

describe('slots', () => {
  it('lists starts where the whole session fits the working hours', () => {
    // 50 min sessions, 30 min grid: 08:00…11:00, 14:00…17:00
    expect(times(slotsOn(DAY, search()))).toEqual([
      '08:00',
      '08:30',
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
      '14:00',
      '14:30',
      '15:00',
      '15:30',
      '16:00',
      '16:30',
      '17:00',
    ])
  })

  it('a busy professional removes the overlapping starts, buffers included', () => {
    const cal = { ...mayara, busy: [busy('10:00', '11:00')] }
    const t = times(slotsOn(DAY, search({}, [cal, room])))
    // 09:30 + 50 min + 10 min buffer = 10:30 > 10:00 → taken; 09:00 ends 10:00 → ok
    expect(t).toContain('09:00')
    expect(t).not.toContain('09:30')
    expect(t).not.toContain('10:30')
    expect(t).toContain('11:00')
  })

  it('a block (holiday) on the room removes the whole day', () => {
    const blocked = { ...room, busy: [busy('00:00', '23:59')] }
    expect(slotsOn(DAY, search({}, [mayara, blocked]))).toEqual([])
  })

  it('pools: picks the first free unit of the type', () => {
    const reformer = { ...room, id: 'reformer-1', busy: [busy('08:00', '09:00')] }
    const cadillac = { ...room, id: 'cadillac-1' }
    const q = search(
      {
        requirements: [
          { key: 'professional', candidates: ['pro-mayara'], quantity: 1 },
          { key: 'equipment', candidates: ['reformer-1', 'cadillac-1'], quantity: 1 },
        ],
      },
      [mayara, reformer, cadillac],
    )
    const r = checkSlot(at('08:00'), DAY, q)
    expect(r.ok && r.value.resources).toEqual({
      professional: ['pro-mayara'],
      equipment: ['cadillac-1'],
    })
  })

  it('the same resource is not chosen twice for two requirements', () => {
    const q = search({
      requirements: [
        { key: 'a', candidates: ['room-1'], quantity: 1 },
        { key: 'b', candidates: ['room-1'], quantity: 1 },
      ],
    })
    const r = checkSlot(at('08:00'), DAY, q)
    expect(r.ok || r.error.code).toBe('SLOT_TAKEN')
  })

  it('shared resources count simultaneous use against capacity', () => {
    const studio: ResourceCalendar = {
      ...room,
      id: 'studio',
      sharing: 'shared',
      capacity: 2,
      busy: [busy('08:00', '09:00'), busy('08:30', '09:30')],
    }
    const q = search({ requirements: [{ key: 'room', candidates: ['studio'], quantity: 1 }] }, [
      studio,
    ])
    expect(checkSlot(at('08:30'), DAY, { ...q, bufferAfterMinutes: 0 }).ok).toBe(false)
    expect(checkSlot(at('09:30'), DAY, q).ok).toBe(true)
  })

  it('explains why a time is refused', () => {
    const closed = checkSlot(at('12:30'), DAY, search())
    expect(closed.ok || closed.error.code).toBe('OUTSIDE_WORKING_HOURS')
    const taken = checkSlot(
      at('10:00'),
      DAY,
      search({}, [{ ...mayara, busy: [busy('10:00', '10:30')] }, room]),
    )
    expect(taken.ok || taken.error.code).toBe('SLOT_TAKEN')
  })

  it('applies the booking window', () => {
    const q = search({ earliest: at('10:00'), latest: at('15:00') })
    expect(times(slotsOn(DAY, q))).toEqual(['10:00', '10:30', '11:00', '14:00', '14:30', '15:00'])
  })

  it('suggests the nearest free slots', () => {
    const cal = { ...mayara, busy: [busy('09:00', '12:00')] }
    const all = slotsOn(DAY, search({}, [cal, room]))
    expect(times(nearestSlots(all, at('10:00')))).toEqual(['08:00', '14:00', '14:30'])
  })
})

describe('time zones', () => {
  it('slots are computed in the clinic zone, not the server zone', () => {
    const ny = slotsOn(DAY, search({ timeZone: 'America/New_York' }))
    // 08:00 in New York on 2027-03-10 is 13:00Z (EST, UTC−5, before the 14 March switch).
    expect(ny[0]?.startsAt.toISOString()).toBe('2027-03-10T13:00:00.000Z')
  })

  it('a DST spring-forward day does not invent or duplicate slots', () => {
    // 2027-03-14: New York jumps from 02:00 to 03:00.
    const allDay = {
      ...mayara,
      workingHours: [{ weekday: 0, start: '00:00', end: '23:59' }],
    } as const
    const q = search({ timeZone: 'America/New_York', durationMinutes: 30, bufferAfterMinutes: 0 }, [
      allDay,
      room,
    ])
    const slots = slotsOn('2027-03-14', q)
    const isos = slots.map((s) => s.startsAt.getTime())
    expect(new Set(isos).size).toBe(isos.length)
    // 23 hours of 30-minute starts minus the last (23:30 + 30 > 23:59).
    expect(slots.length).toBe(45)
  })
})
