import { err, ok, type Result } from '@/shared/errors'
import { addDays, weekdayOf, zonedToInstant, type LocalDate, type LocalTime } from '@/shared/time'
import {
  contains,
  interval,
  maxConcurrent,
  minutes,
  overlaps,
  withBuffers,
  type Interval,
} from './interval'

/**
 * Free-slot search (docs/database.md §2). Pure: the caller loads the
 * calendars of the candidate resources for the days asked and passes them
 * in. The database constraints remain the guarantee; this only offers slots
 * that will pass them, and explains why a chosen time does not.
 */

export type WorkingHours = {
  readonly weekday: number // 0 = Sunday
  readonly start: LocalTime
  readonly end: LocalTime
  readonly validFrom?: LocalDate | null
  readonly validTo?: LocalDate | null
}

/**
 * An exception on a date replaces that day's working hours: `start`/`end`
 * null means closed all day; several open windows may be given.
 */
export type DayException = {
  readonly date: LocalDate
  readonly start: LocalTime | null
  readonly end: LocalTime | null
}

export type ResourceCalendar = {
  readonly id: string
  /** null: the resource has no hours of its own (a room or a device). */
  readonly workingHours: readonly WorkingHours[] | null
  readonly exceptions: readonly DayException[]
  /** Active allocations, buffers included (sessions, enrollments, blocks). */
  readonly busy: readonly Interval[]
  readonly sharing: 'exclusive' | 'shared'
  readonly capacity: number
}

/** "One of these resources, `quantity` of them": a professional, a room, a device type. */
export type Requirement = {
  readonly key: string
  readonly candidates: readonly string[]
  readonly quantity: number
}

export type ServiceShape = {
  readonly durationMinutes: number
  readonly bufferBeforeMinutes: number
  readonly bufferAfterMinutes: number
}

export type SlotSearch = ServiceShape & {
  readonly timeZone: string
  readonly granularityMinutes: number
  readonly requirements: readonly Requirement[]
  readonly resources: ReadonlyMap<string, ResourceCalendar>
  /** Inclusive bounds on the session start (booking window). */
  readonly earliest?: Date
  readonly latest?: Date
}

export type Slot = {
  readonly startsAt: Date
  readonly endsAt: Date
  /** Chosen resources, by requirement key. */
  readonly resources: Readonly<Record<string, readonly string[]>>
}

const inRange = (d: LocalDate, from?: LocalDate | null, to?: LocalDate | null) =>
  (!from || d >= from) && (!to || d <= to)

/** Open windows of a resource on a local date, as instants. */
export function openWindows(
  cal: Pick<ResourceCalendar, 'workingHours' | 'exceptions'>,
  date: LocalDate,
  timeZone: string,
): Interval[] | null {
  const toInterval = (s: LocalTime, e: LocalTime) =>
    interval(zonedToInstant(date, s, timeZone), zonedToInstant(date, e, timeZone))
  const exceptions = cal.exceptions.filter((x) => x.date === date)
  if (exceptions.length > 0) {
    return exceptions.flatMap((x) => (x.start && x.end ? [toInterval(x.start, x.end)] : []))
  }
  if (cal.workingHours === null) return null
  const wd = weekdayOf(date)
  return cal.workingHours
    .filter((h) => h.weekday === wd && inRange(date, h.validFrom, h.validTo))
    .map((h) => toInterval(h.start, h.end))
}

export type ResourceVerdict = 'free' | 'closed' | 'busy'

/**
 * Whether one resource can take the session. The session itself must fit in
 * the open hours; the buffers only need the resource not to be taken (setting
 * up a room before opening is the clinic's business, not the patient's).
 */
export function resourceVerdict(
  cal: ResourceCalendar,
  session: Interval,
  shape: ServiceShape,
  date: LocalDate,
  timeZone: string,
): ResourceVerdict {
  const windows = openWindows(cal, date, timeZone)
  if (windows !== null && !windows.some((w) => contains(w, session))) return 'closed'
  const occupied = withBuffers(session, shape.bufferBeforeMinutes, shape.bufferAfterMinutes)
  const touching = cal.busy.filter((b) => overlaps(b, occupied))
  if (cal.sharing === 'exclusive') return touching.length === 0 ? 'free' : 'busy'
  return maxConcurrent([...touching, occupied]) <= cal.capacity ? 'free' : 'busy'
}

export type SlotCheck = Result<Slot, 'OUTSIDE_WORKING_HOURS' | 'SLOT_TAKEN' | 'VALIDATION'>

/** Checks one start time, choosing resources in candidate order. */
export function checkSlot(startsAt: Date, date: LocalDate, q: SlotSearch): SlotCheck {
  if (q.earliest && startsAt < q.earliest) return err('VALIDATION', { reason: 'min_lead' })
  if (q.latest && startsAt > q.latest) return err('VALIDATION', { reason: 'max_lead' })
  const session = interval(startsAt, startsAt.getTime() + minutes(q.durationMinutes))
  const chosen: Record<string, string[]> = {}
  const used = new Set<string>()
  for (const req of q.requirements) {
    const picks: string[] = []
    let closed = 0
    for (const id of req.candidates) {
      if (picks.length === req.quantity) break
      const cal = q.resources.get(id)
      if (!cal || used.has(id)) continue
      const v = resourceVerdict(cal, session, q, date, q.timeZone)
      if (v === 'free') picks.push(id)
      else if (v === 'closed') closed++
    }
    if (picks.length < req.quantity) {
      const allClosed = closed === req.candidates.length
      return err(allClosed ? 'OUTSIDE_WORKING_HOURS' : 'SLOT_TAKEN', { requirement: req.key })
    }
    for (const id of picks) used.add(id)
    chosen[req.key] = picks
  }
  return ok({ startsAt, endsAt: new Date(session.end), resources: chosen })
}

/** Every bookable start on a local date, at the clinic's granularity. */
export function slotsOn(date: LocalDate, q: SlotSearch): Slot[] {
  if (q.granularityMinutes <= 0 || 1440 % q.granularityMinutes !== 0) {
    throw new RangeError('Granularidade inválida.')
  }
  const out: Slot[] = []
  const seen = new Set<number>()
  for (let m = 0; m < 1440; m += q.granularityMinutes) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0')
    const mm = String(m % 60).padStart(2, '0')
    const startsAt = zonedToInstant(date, `${hh}:${mm}` as LocalTime, q.timeZone)
    // A wall time in a DST gap maps onto an existing instant: list it once.
    if (seen.has(startsAt.getTime())) continue
    seen.add(startsAt.getTime())
    const r = checkSlot(startsAt, date, q)
    if (r.ok) out.push(r.value)
  }
  return out
}

/** Slots over consecutive local dates, `days` long. */
export function slotsBetween(from: LocalDate, days: number, q: SlotSearch): Slot[] {
  const out: Slot[] = []
  for (let i = 0; i < days; i++) out.push(...slotsOn(addDays(from, i), q))
  return out
}

/** The `n` slots closest to the requested time, earliest first among ties. */
export function nearestSlots(slots: readonly Slot[], target: Date, n = 3): Slot[] {
  return [...slots]
    .sort(
      (a, b) =>
        Math.abs(a.startsAt.getTime() - target.getTime()) -
          Math.abs(b.startsAt.getTime() - target.getTime()) ||
        a.startsAt.getTime() - b.startsAt.getTime(),
    )
    .slice(0, n)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
}
