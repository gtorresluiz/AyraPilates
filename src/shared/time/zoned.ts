/**
 * Clinic-time helpers. Rules (working hours, recurrence) are written in local
 * wall-clock time and converted to instants here, occurrence by occurrence,
 * with the clinic's IANA time zone. Never uses the server's zone.
 *
 * Pure TypeScript (Intl only) so the domain layer can use it.
 */

export type LocalDate = `${number}-${number}-${number}` // YYYY-MM-DD
export type LocalTime = `${number}:${number}` // HH:MM

const dtfCache = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = dtfCache.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    dtfCache.set(timeZone, f)
  }
  return f
}

type Parts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function partsIn(instant: Date, timeZone: string): Parts {
  const out: Partial<Parts> = {}
  for (const p of formatter(timeZone).formatToParts(instant)) {
    if (p.type in { year: 1, month: 1, day: 1, hour: 1, minute: 1, second: 1 }) {
      out[p.type as keyof Parts] = Number(p.value)
    }
  }
  return out as Parts
}

/** Offset (ms) of `timeZone` from UTC at `instant`. */
export function offsetMs(instant: Date, timeZone: string): number {
  const p = partsIn(instant, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000
}

function parseDate(date: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) throw new RangeError(`Data inválida: ${date}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function parseTime(time: string): [number, number] {
  const m = /^(\d{2}):(\d{2})$/.exec(time)
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new RangeError(`Hora inválida: ${time}`)
  return [Number(m[1]), Number(m[2])]
}

/**
 * Converts a local wall-clock date and time in `timeZone` to an instant.
 * - Ambiguous times (DST fall-back) resolve to the earlier instant.
 * - Non-existent times (DST spring-forward gap) shift forward by the gap,
 *   e.g. 00:30 on a 00:00→01:00 jump becomes 01:30.
 */
export function zonedToInstant(date: string, time: string, timeZone: string): Date {
  const [y, mo, d] = parseDate(date)
  const [h, mi] = parseTime(time)
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  const target = wallKey(y, mo, d, h, mi)
  // Offsets in force 12h before and after cover any single transition nearby.
  const before = offsetMs(new Date(wall - 43_200_000), timeZone)
  const after = offsetMs(new Date(wall + 43_200_000), timeZone)
  const candidates = [...new Set([before, after])]
    .map((o) => wall - o)
    .filter((t) => toWall(new Date(t), timeZone) === target)
  if (candidates.length > 0) return new Date(Math.min(...candidates))
  // In a gap: no instant shows this wall time. Keep the pre-transition offset.
  return new Date(wall - before)
}

function wallKey(y: number, mo: number, d: number, h: number, mi: number): string {
  return `${y}-${mo}-${d} ${h}:${mi}`
}

function toWall(instant: Date, timeZone: string): string {
  const p = partsIn(instant, timeZone)
  return wallKey(p.year, p.month, p.day, p.hour, p.minute)
}

/** Local calendar date (YYYY-MM-DD) of `instant` in `timeZone`. */
export function localDateOf(instant: Date, timeZone: string): LocalDate {
  const p = partsIn(instant, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}` as LocalDate
}

/** Local wall time (HH:MM) of `instant` in `timeZone`. */
export function localTimeOf(instant: Date, timeZone: string): LocalTime {
  const p = partsIn(instant, timeZone)
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` as LocalTime
}

/** ISO weekday 0 (Sunday) – 6 (Saturday) of a local date. */
export function weekdayOf(date: string): number {
  const [y, mo, d] = parseDate(date)
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay()
}

/** Adds whole calendar days to a local date. */
export function addDays(date: string, days: number): LocalDate {
  const [y, mo, d] = parseDate(date)
  const t = new Date(Date.UTC(y, mo - 1, d + days))
  return t.toISOString().slice(0, 10) as LocalDate
}

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo'
