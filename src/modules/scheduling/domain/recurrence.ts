import { err, ok, type Result } from '@/shared/errors'
import { addDays, weekdayOf, zonedToInstant, type LocalDate, type LocalTime } from '@/shared/time'
import { minutes } from './interval'

/**
 * Recurring series (docs/database.md §5). The rule is in local wall-clock
 * time and converted occurrence by occurrence with the clinic's time zone,
 * so a DST change (if Brazil brings it back) keeps the class at 18:00.
 */
export type SeriesRule = {
  readonly weekdays: readonly number[]
  readonly startLocal: LocalTime
  readonly durationMinutes: number
  readonly startsOn: LocalDate
  readonly endsOn: LocalDate | null
}

export type Occurrence = {
  readonly date: LocalDate
  readonly startsAt: Date
  readonly endsAt: Date
}

/** Sessions are materialized this many days ahead; a daily job extends it. */
export const MATERIALIZATION_HORIZON_DAYS = 90

export function validateRule(rule: SeriesRule): Result<SeriesRule> {
  const wds = new Set(rule.weekdays)
  if (wds.size === 0 || wds.size !== rule.weekdays.length) {
    return err('VALIDATION', { field: 'weekdays', reason: 'empty_or_repeated' })
  }
  if ([...wds].some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return err('VALIDATION', { field: 'weekdays', reason: 'range' })
  }
  if (rule.endsOn && rule.endsOn < rule.startsOn) {
    return err('VALIDATION', { field: 'endsOn', reason: 'before_start' })
  }
  if (!Number.isInteger(rule.durationMinutes) || rule.durationMinutes < 5) {
    return err('VALIDATION', { field: 'durationMinutes', reason: 'range' })
  }
  return ok(rule)
}

/**
 * Occurrences between two local dates (inclusive), skipping the dates in
 * `skip` (series exceptions). Idempotent by date: the database has
 * `unique (series_id, occurrence_date)`.
 */
export function occurrences(
  rule: SeriesRule,
  from: LocalDate,
  to: LocalDate,
  timeZone: string,
  skip: ReadonlySet<string> = new Set(),
): Occurrence[] {
  const first = from > rule.startsOn ? from : rule.startsOn
  const last = rule.endsOn && rule.endsOn < to ? rule.endsOn : to
  const out: Occurrence[] = []
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (!rule.weekdays.includes(weekdayOf(d)) || skip.has(d)) continue
    const startsAt = zonedToInstant(d, rule.startLocal, timeZone)
    out.push({
      date: d,
      startsAt,
      endsAt: new Date(startsAt.getTime() + minutes(rule.durationMinutes)),
    })
  }
  return out
}

/**
 * "Esta e as próximas": the original series ends the day before `date`, and
 * a new one with the new parameters starts on `date`. The past is untouched.
 * When `date` is the first day, the original simply has no occurrences left
 * (`before` is null) and the caller cancels it entirely.
 */
export function splitAt(
  rule: SeriesRule,
  date: LocalDate,
  changes: Partial<Omit<SeriesRule, 'startsOn'>>,
): Result<{ before: SeriesRule | null; after: SeriesRule }> {
  if (date < rule.startsOn || (rule.endsOn && date > rule.endsOn)) {
    return err('VALIDATION', { field: 'date', reason: 'outside_series' })
  }
  const after = validateRule({ ...rule, ...changes, startsOn: date })
  if (!after.ok) return after
  const before = date === rule.startsOn ? null : { ...rule, endsOn: addDays(date, -1) }
  return ok({ before, after: after.value })
}
