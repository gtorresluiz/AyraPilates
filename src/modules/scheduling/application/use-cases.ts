import { err, ok, type Result } from '@/shared/errors'
import { addDays, localDateOf, type LocalDate, type LocalTime } from '@/shared/time'
import {
  checkSlot,
  nearestSlots,
  slotsBetween,
  slotsOn,
  type Requirement,
  type ResourceCalendar,
  type Slot,
  type SlotSearch,
} from '../domain/availability'
import {
  transition,
  type EnrollmentEvent,
  type EnrollmentStatus,
} from '../domain/enrollment-status'
import { interval, minutes, withBuffers } from '../domain/interval'
import {
  cancellationTerms,
  checkBookingWindow,
  creditEffect,
  type CreditEffect,
} from '../domain/policy'
import {
  MATERIALIZATION_HORIZON_DAYS,
  occurrences,
  splitAt,
  validateRule,
  type SeriesRule,
} from '../domain/recurrence'
import type {
  Actor,
  AgendaStore,
  AgendaUnitOfWork,
  ClinicPolicy,
  ServiceSpec,
  SessionInfo,
} from './ports'

const DAY = 86_400_000
const unique = <T>(xs: readonly T[]) => [...new Set(xs)]

/* ----------------------------------------------------------------------------
 * Building the search from the catalog
 * ------------------------------------------------------------------------- */

/** The reads that availability needs; the agenda store and the public snapshot both provide them. */
export type AvailabilityReader = Pick<
  AgendaStore,
  'policy' | 'service' | 'resourcesFor' | 'calendars'
>

export async function requirementsFor(
  store: Pick<AgendaStore, 'resourcesFor'>,
  spec: ServiceSpec,
  scopes: readonly ('session' | 'per_enrollment')[],
  professionalId?: string | null,
): Promise<Requirement[]> {
  const out: Requirement[] = []
  const specs = spec.requirements.filter((r) => scopes.includes(r.scope))
  const hasPro = spec.requirements.some((r) => r.kind === 'professional')
  if (scopes.includes('session') && !hasPro) {
    const candidates = await store.resourcesFor(
      {
        scope: 'session',
        kind: 'professional',
        resourceId: null,
        equipmentTypeId: null,
        quantity: 1,
      },
      professionalId,
    )
    out.push({ key: 'professional', candidates, quantity: 1 })
  }
  let i = 0
  for (const r of specs) {
    const fixed = r.kind === 'professional' ? (professionalId ?? null) : null
    // A service tied to one professional ignores another choice.
    const candidates =
      r.kind === 'professional' && r.resourceId && professionalId && r.resourceId !== professionalId
        ? []
        : await store.resourcesFor(r, fixed)
    out.push({
      key: r.kind === 'professional' ? 'professional' : `${r.kind}-${i++}`,
      candidates,
      quantity: r.quantity,
    })
  }
  return out
}

export function search(
  policy: ClinicPolicy,
  shape: Pick<ServiceSpec, 'durationMinutes' | 'bufferBeforeMinutes' | 'bufferAfterMinutes'>,
  requirements: Requirement[],
  calendars: Map<string, ResourceCalendar>,
  actor: Actor,
  opts: { ignoreHours?: boolean } = {},
): SlotSearch {
  const resources = opts.ignoreHours
    ? new Map([...calendars].map(([k, c]) => [k, { ...c, workingHours: null, exceptions: [] }]))
    : calendars
  return {
    timeZone: policy.timeZone,
    granularityMinutes: policy.granularityMinutes,
    durationMinutes: shape.durationMinutes,
    bufferBeforeMinutes: shape.bufferBeforeMinutes,
    bufferAfterMinutes: shape.bufferAfterMinutes,
    requirements,
    resources,
    ...(actor.kind === 'patient'
      ? {
          earliest: new Date(actor.now.getTime() + minutes(policy.minLeadMinutes)),
          latest: new Date(actor.now.getTime() + policy.maxLeadDays * DAY),
        }
      : {}),
  }
}

/** Nearest free starts on the same day and the next two, for error messages. */
export function suggestions(
  q: SlotSearch,
  date: LocalDate,
  target: Date,
  exclude?: Date,
): string[] {
  const near = [
    ...slotsOn(date, q),
    ...slotsOn(addDays(date, 1), q),
    ...slotsOn(addDays(date, 2), q),
  ].filter((s) => s.startsAt.getTime() !== exclude?.getTime())
  return nearestSlots(near, target, 3).map((s) => s.startsAt.toISOString())
}

/** Checks a session start against the resources and returns the chosen ones. */
async function placeSession(
  store: AgendaStore,
  policy: ClinicPolicy,
  spec: ServiceSpec,
  actor: Actor,
  startsAt: Date,
  opts: {
    professionalId?: string | null
    scopes: readonly ('session' | 'per_enrollment')[]
    ignoreHours?: boolean
    withSuggestions?: boolean
  },
): Promise<Result<Slot>> {
  const reqs = await requirementsFor(store, spec, opts.scopes, opts.professionalId)
  const ids = unique(reqs.flatMap((r) => r.candidates))
  await store.expireHolds(ids, actor.now)
  const cals = await store.calendars(
    ids,
    new Date(startsAt.getTime() - DAY),
    new Date(startsAt.getTime() + 3 * DAY),
  )
  const q = search(policy, spec, reqs, cals, actor, opts)
  const date = localDateOf(startsAt, policy.timeZone)
  const r = checkSlot(startsAt, date, q)
  if (r.ok) return r
  return err(r.error.code, {
    ...r.error.details,
    ...(opts.withSuggestions ? { suggestions: suggestions(q, date, startsAt) } : {}),
  })
}

async function allocateSlot(
  store: AgendaStore,
  spec: ServiceSpec,
  slot: Slot,
  owner: { sessionId?: string; enrollmentId?: string },
) {
  const during = withBuffers(
    interval(slot.startsAt, slot.endsAt),
    spec.bufferBeforeMinutes,
    spec.bufferAfterMinutes,
  )
  for (const id of unique(Object.values(slot.resources).flat())) {
    await store.allocate({ resourceId: id, ...owner, during })
  }
}

function holdUntil(spec: ServiceSpec, startsAt: Date, now: Date): Date {
  return new Date(Math.min(now.getTime() + minutes(spec.holdMinutes), startsAt.getTime()))
}

/* ----------------------------------------------------------------------------
 * Free slots
 * ------------------------------------------------------------------------- */

export async function searchSlots(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: { serviceId: string; professionalId?: string | null; from: LocalDate; days: number },
): Promise<Result<Slot[]>> {
  return uow((store) => findSlots(store, actor, input))
}

/** Free starts over `days` local days from `from`. Read-only. */
export async function findSlots(
  store: AvailabilityReader,
  actor: Actor,
  input: { serviceId: string; professionalId?: string | null; from: LocalDate; days: number },
): Promise<Result<Slot[]>> {
  const [policy, spec] = await Promise.all([store.policy(), store.service(input.serviceId)])
  if (!spec || !spec.active || (actor.kind === 'patient' && !spec.onlineBooking)) {
    return err('NOT_FOUND')
  }
  if (spec.modality !== 'individual') return err('VALIDATION', { reason: 'group_service' })
  const reqs = await requirementsFor(
    store,
    spec,
    ['session', 'per_enrollment'],
    input.professionalId,
  )
  const ids = unique(reqs.flatMap((r) => r.candidates))
  const start = new Date(`${input.from}T00:00:00Z`).getTime()
  const cals = await store.calendars(
    ids,
    new Date(start - DAY),
    new Date(start + (input.days + 1) * DAY),
  )
  return ok(slotsBetween(input.from, input.days, search(policy, spec, reqs, cals, actor)))
}

/* ----------------------------------------------------------------------------
 * Booking an individual service: session + allocations + enrollment
 * ------------------------------------------------------------------------- */

export type BookingResult = {
  sessionId: string
  enrollmentId: string
  status: 'pending' | 'confirmed'
  startsAt: string
  endsAt: string
}

export async function bookIndividual(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: {
    serviceId: string
    professionalId?: string | null
    startsAt: Date
    patientId: string
    ignoreHours?: boolean
    idempotency?: { key: string; hash: Buffer }
  },
): Promise<Result<BookingResult>> {
  return uow(async (store) => {
    if (input.idempotency) {
      const c = await store.idempotency.claim(
        'booking',
        input.idempotency.key,
        input.idempotency.hash,
      )
      if (!c.ok) return c
      if (c.value) return ok(c.value.replay as BookingResult)
    }
    const [policy, spec] = await Promise.all([store.policy(), store.service(input.serviceId)])
    if (!spec || !spec.active || (actor.kind === 'patient' && !spec.onlineBooking)) {
      return err('NOT_FOUND')
    }
    if (spec.modality !== 'individual') return err('VALIDATION', { reason: 'group_service' })
    const window = checkBookingWindow(input.startsAt, actor.now, actor.kind, policy)
    if (!window.ok) return window

    const placed = await placeSession(store, policy, spec, actor, input.startsAt, {
      professionalId: input.professionalId ?? null,
      scopes: ['session', 'per_enrollment'],
      ignoreHours: actor.kind === 'staff' && input.ignoreHours === true,
      withSuggestions: true,
    })
    if (!placed.ok) return placed
    const slot = placed.value
    const sessionId = await store.createSession({
      serviceId: spec.id,
      professionalResourceId: slot.resources.professional![0]!,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      capacity: 1,
    })
    await allocateSlot(store, spec, slot, { sessionId })
    const pending = actor.kind === 'patient' && spec.confirmation === 'manual'
    const enrollmentId = await store.enroll({
      sessionId,
      patientId: input.patientId,
      status: pending ? 'pending' : 'confirmed',
      source: actor.kind === 'patient' ? 'online' : 'admin',
      holdExpiresAt: pending ? holdUntil(spec, slot.startsAt, actor.now) : null,
    })
    const result: BookingResult = {
      sessionId,
      enrollmentId,
      status: pending ? 'pending' : 'confirmed',
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
    }
    if (input.idempotency) await store.idempotency.save('booking', input.idempotency.key, result)
    return ok(result)
  })
}

/* ----------------------------------------------------------------------------
 * Group classes: a session with places; students enroll
 * ------------------------------------------------------------------------- */

export async function createGroupSession(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: {
    serviceId: string
    professionalId: string | null
    startsAt: Date
    capacity?: number
    ignoreHours?: boolean
  },
): Promise<Result<{ sessionId: string }>> {
  return uow(async (store) => {
    const [policy, spec] = await Promise.all([store.policy(), store.service(input.serviceId)])
    if (!spec || !spec.active) return err('NOT_FOUND')
    const placed = await placeSession(store, policy, spec, actor, input.startsAt, {
      professionalId: input.professionalId,
      scopes: ['session'],
      ignoreHours: input.ignoreHours === true,
      withSuggestions: true,
    })
    if (!placed.ok) return placed
    const sessionId = await store.createSession({
      serviceId: spec.id,
      professionalResourceId: placed.value.resources.professional![0]!,
      startsAt: placed.value.startsAt,
      endsAt: placed.value.endsAt,
      capacity: input.capacity ?? spec.capacity,
    })
    await allocateSlot(store, spec, placed.value, { sessionId })
    return ok({ sessionId })
  })
}

async function enrollInto(
  store: AgendaStore,
  policy: ClinicPolicy,
  actor: Actor,
  session: SessionInfo,
  spec: ServiceSpec,
  patientId: string,
  source: 'admin' | 'online' | 'series',
): Promise<Result<{ enrollmentId: string; status: 'pending' | 'confirmed' }>> {
  if (session.status !== 'scheduled')
    return err('INVALID_TRANSITION', { reason: 'session_not_scheduled' })
  const window = checkBookingWindow(session.startsAt, actor.now, actor.kind, policy)
  if (!window.ok) return window
  const already = (await store.enrollmentsOf(session.id)).some(
    (e) => e.patientId === patientId && ['pending', 'confirmed', 'checked_in'].includes(e.status),
  )
  if (already) return err('PATIENT_OVERLAP', { reason: 'already_enrolled' })
  let slot: Slot | null = null
  if (spec.requirements.some((r) => r.scope === 'per_enrollment')) {
    // The session already decided the hours; a device only needs to be free.
    const placed = await placeSession(store, policy, spec, actor, session.startsAt, {
      scopes: ['per_enrollment'],
      ignoreHours: true,
    })
    if (!placed.ok) return err('SLOT_TAKEN', { reason: 'no_equipment' })
    slot = placed.value
  }
  const pending = actor.kind === 'patient' && spec.confirmation === 'manual'
  const enrollmentId = await store.enroll({
    sessionId: session.id,
    patientId,
    status: pending ? 'pending' : 'confirmed',
    source,
    holdExpiresAt: pending ? holdUntil(spec, session.startsAt, actor.now) : null,
  })
  if (slot) await allocateSlot(store, spec, slot, { enrollmentId })
  return ok({ enrollmentId, status: pending ? 'pending' : 'confirmed' })
}

export async function enrollInSession(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: { sessionId: string; patientId: string; idempotency?: { key: string; hash: Buffer } },
): Promise<Result<{ enrollmentId: string; status: 'pending' | 'confirmed' }>> {
  return uow(async (store) => {
    if (input.idempotency) {
      const c = await store.idempotency.claim(
        'enroll',
        input.idempotency.key,
        input.idempotency.hash,
      )
      if (!c.ok) return c
      if (c.value)
        return ok(c.value.replay as { enrollmentId: string; status: 'pending' | 'confirmed' })
    }
    const session = await store.session(input.sessionId)
    if (!session) return err('NOT_FOUND')
    const [policy, spec] = await Promise.all([store.policy(), store.service(session.serviceId)])
    if (!spec || (actor.kind === 'patient' && !spec.onlineBooking)) return err('NOT_FOUND')
    await store.expireHolds([session.professionalResourceId], actor.now)
    const r = await enrollInto(
      store,
      policy,
      actor,
      session,
      spec,
      input.patientId,
      actor.kind === 'patient' ? 'online' : 'admin',
    )
    if (r.ok && input.idempotency)
      await store.idempotency.save('enroll', input.idempotency.key, r.value)
    return r
  })
}

/* ----------------------------------------------------------------------------
 * State changes of an enrollment
 * ------------------------------------------------------------------------- */

export async function changeEnrollment(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: { enrollmentId: string; version: number; event: EnrollmentEvent; reason?: string | null },
): Promise<Result<{ status: EnrollmentStatus; credit: CreditEffect; late: boolean }>> {
  return uow(async (store) => {
    const e = await store.enrollment(input.enrollmentId)
    if (!e) return err('NOT_FOUND')
    if (e.version !== input.version) return err('STALE_VERSION')
    const session = await store.session(e.sessionId)
    if (!session) return err('NOT_FOUND')
    const [policy, spec] = await Promise.all([store.policy(), store.service(session.serviceId)])
    const t = transition(e.status, input.event, {
      now: actor.now,
      actor: actor.kind,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      timeZone: policy.timeZone,
      holdExpiresAt: e.holdExpiresAt,
      reason: input.reason ?? null,
    })
    if (!t.ok) return t
    let late = false
    let terms: { late: boolean; refund: boolean } | undefined
    if (input.event === 'cancel') {
      const c = cancellationTerms(session.startsAt, actor.now, actor.kind, policy)
      if (!c.ok) return c
      terms = c.value
      late = c.value.late
    }
    const done = await store.setEnrollmentStatus(e.id, e.version, t.value, {
      lateCancel: late,
      reason: input.reason ?? null,
    })
    if (!done) return err('STALE_VERSION')
    if (t.value === 'completed' && spec?.modality === 'individual') {
      await store.setSessionStatus(session.id, null, 'completed')
    }
    return ok({ status: t.value, credit: creditEffect(e.status, t.value, policy, terms), late })
  })
}

/* ----------------------------------------------------------------------------
 * Moving and cancelling sessions
 * ------------------------------------------------------------------------- */

export async function moveSession(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: { sessionId: string; version: number; startsAt: Date; ignoreHours?: boolean },
): Promise<Result<{ startsAt: string; endsAt: string }>> {
  return uow(async (store) => {
    const s = await store.session(input.sessionId)
    if (!s) return err('NOT_FOUND')
    if (s.version !== input.version) return err('STALE_VERSION')
    if (s.status !== 'scheduled')
      return err('INVALID_TRANSITION', { reason: 'session_not_scheduled' })
    const [policy, spec] = await Promise.all([store.policy(), store.service(s.serviceId)])
    if (!spec) return err('NOT_FOUND')
    const ids = await store.sessionResources(s.id)
    const duration = Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000)
    const reqs: Requirement[] = ids.map((id, i) => ({
      key: i === 0 ? 'professional' : `r${i}`,
      candidates: [id],
      quantity: 1,
    }))
    await store.expireHolds(ids, actor.now)
    const cals = await store.calendars(
      ids,
      new Date(input.startsAt.getTime() - DAY),
      new Date(input.startsAt.getTime() + 3 * DAY),
      s.id,
    )
    const q = search(policy, { ...spec, durationMinutes: duration }, reqs, cals, actor, {
      ignoreHours: input.ignoreHours === true,
    })
    const date = localDateOf(input.startsAt, policy.timeZone)
    const check = checkSlot(input.startsAt, date, q)
    if (!check.ok) {
      // The session's current time is free for itself, but offering it is no help.
      return err(check.error.code, {
        suggestions: suggestions(q, date, input.startsAt, new Date(s.startsAt)),
      })
    }
    const endsAt = new Date(input.startsAt.getTime() + minutes(duration))
    if (!(await store.moveSession(s.id, s.version, input.startsAt, endsAt)))
      return err('STALE_VERSION')
    return ok({ startsAt: input.startsAt.toISOString(), endsAt: endsAt.toISOString() })
  })
}

async function cancelWholeSession(
  store: AgendaStore,
  session: SessionInfo,
  reason: string | null,
): Promise<Result<true>> {
  for (const e of await store.enrollmentsOf(session.id)) {
    if (!['pending', 'confirmed', 'checked_in'].includes(e.status)) continue
    // Checked-in students: the session happened; leave them to be completed.
    if (e.status === 'checked_in') return err('INVALID_TRANSITION', { reason: 'has_checked_in' })
    await store.setEnrollmentStatus(e.id, e.version, 'cancelled', {
      reason: reason ?? 'session_cancelled',
    })
  }
  await store.setSessionStatus(session.id, null, 'cancelled', reason)
  return ok(true as const)
}

/** Cancels a session and every active enrollment in it (clinic-initiated: no late flag). */
export async function cancelSession(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: { sessionId: string; version: number; reason: string | null },
): Promise<Result<true>> {
  return uow(async (store) => {
    const s = await store.session(input.sessionId)
    if (!s) return err('NOT_FOUND')
    if (s.version !== input.version) return err('STALE_VERSION')
    if (s.status !== 'scheduled')
      return err('INVALID_TRANSITION', { reason: 'session_not_scheduled' })
    return cancelWholeSession(store, s, input.reason)
  })
}

/* ----------------------------------------------------------------------------
 * Recurring series (docs/database.md §5)
 * ------------------------------------------------------------------------- */

export type MaterializeReport = {
  created: string[]
  skipped: { date: string; reason: string }[]
  enrollFailures: { date: string; patientId: string; code: string }[]
}

async function materialize(
  store: AgendaStore,
  actor: Actor,
  seriesId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<Result<MaterializeReport>> {
  const series = await store.series(seriesId)
  if (!series) return err('NOT_FOUND')
  const [policy, spec] = await Promise.all([store.policy(), store.service(series.serviceId)])
  if (!spec) return err('NOT_FOUND')
  const rule: SeriesRule = {
    weekdays: series.weekdays,
    startLocal: series.startLocal as LocalTime,
    durationMinutes: spec.durationMinutes,
    startsOn: series.startsOn as LocalDate,
    endsOn: (series.endsOn as LocalDate | null) ?? null,
  }
  const skip = await store.existingOccurrences(seriesId, from, to)
  const report: MaterializeReport = { created: [], skipped: [], enrollFailures: [] }
  for (const occ of occurrences(rule, from, to, policy.timeZone, skip)) {
    if (occ.startsAt.getTime() < actor.now.getTime()) continue
    const placed = await placeSession(store, policy, spec, actor, occ.startsAt, {
      professionalId: series.professionalResourceId,
      scopes: ['session'],
    })
    if (!placed.ok) {
      await store.skipOccurrence(seriesId, occ.date, 'conflict')
      report.skipped.push({ date: occ.date, reason: placed.error.code })
      continue
    }
    const created = await store.attempt(async () => {
      const id = await store.createSession({
        serviceId: spec.id,
        professionalResourceId: series.professionalResourceId,
        startsAt: occ.startsAt,
        endsAt: occ.endsAt,
        capacity: series.capacity,
        seriesId,
        occurrenceDate: occ.date,
      })
      await allocateSlot(store, spec, placed.value, { sessionId: id })
      return id
    })
    if (!created.ok) {
      await store.skipOccurrence(seriesId, occ.date, 'conflict')
      report.skipped.push({ date: occ.date, reason: created.error.code })
      continue
    }
    report.created.push(occ.date)
    const session = await store.session(created.value)
    for (const patientId of await store.seriesMembers(seriesId, occ.date)) {
      const r = await store.attempt(() =>
        enrollInto(
          store,
          policy,
          { kind: 'staff', now: actor.now },
          session!,
          spec,
          patientId,
          'series',
        ),
      )
      const code = !r.ok ? r.error.code : !r.value.ok ? r.value.error.code : null
      if (code) report.enrollFailures.push({ date: occ.date, patientId, code })
    }
  }
  return ok(report)
}

export async function createSeries(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: {
    serviceId: string
    professionalId: string
    weekdays: number[]
    startLocal: LocalTime
    startsOn: LocalDate
    endsOn: LocalDate | null
    capacity: number
  },
): Promise<Result<{ seriesId: string; report: MaterializeReport }>> {
  return uow(async (store) => {
    const spec = await store.service(input.serviceId)
    if (!spec || !spec.active) return err('NOT_FOUND')
    const valid = validateRule({ ...input, durationMinutes: spec.durationMinutes })
    if (!valid.ok) return valid
    const policy = await store.policy()
    const seriesId = await store.createSeries({
      serviceId: input.serviceId,
      professionalResourceId: input.professionalId,
      weekdays: input.weekdays,
      startLocal: input.startLocal,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      capacity: input.capacity,
    })
    const today = localDateOf(actor.now, policy.timeZone)
    const from = input.startsOn > today ? input.startsOn : today
    const report = await materialize(
      store,
      actor,
      seriesId,
      from,
      addDays(today, MATERIALIZATION_HORIZON_DAYS),
    )
    if (!report.ok) return report
    return ok({ seriesId, report: report.value })
  })
}

/** Extends every series up to the horizon. Idempotent (daily job). */
export async function extendSeries(
  uow: AgendaUnitOfWork,
  actor: Actor,
  seriesId: string,
): Promise<Result<MaterializeReport>> {
  return uow(async (store) => {
    const policy = await store.policy()
    const today = localDateOf(actor.now, policy.timeZone)
    return materialize(store, actor, seriesId, today, addDays(today, MATERIALIZATION_HORIZON_DAYS))
  })
}

/** A student joins a class from a date: future sessions get the enrollment. */
export async function addSeriesMember(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: { seriesId: string; patientId: string; fromDate: LocalDate },
): Promise<Result<{ enrolled: number; failures: { date: string; code: string }[] }>> {
  return uow(async (store) => {
    const series = await store.series(input.seriesId)
    if (!series) return err('NOT_FOUND')
    const [policy, spec] = await Promise.all([store.policy(), store.service(series.serviceId)])
    if (!spec) return err('NOT_FOUND')
    await store.addSeriesMember(input.seriesId, input.patientId, input.fromDate)
    let enrolled = 0
    const failures: { date: string; code: string }[] = []
    for (const s of await store.futureSeriesSessions(input.seriesId, input.fromDate)) {
      const r = await store.attempt(() =>
        enrollInto(store, policy, actor, s, spec, input.patientId, 'series'),
      )
      const code = !r.ok ? r.error.code : !r.value.ok ? r.value.error.code : null
      if (code) failures.push({ date: localDateOf(s.startsAt, policy.timeZone), code })
      else enrolled++
    }
    return ok({ enrolled, failures })
  })
}

/**
 * "Esta e as próximas": the original ends the day before, future sessions
 * from that date are cancelled, a new series with the changes takes over
 * (members carried), and its sessions are generated. The past never changes.
 */
export async function changeSeriesFrom(
  uow: AgendaUnitOfWork,
  actor: Actor,
  input: {
    seriesId: string
    version: number
    fromDate: LocalDate
    changes: { startLocal?: LocalTime; weekdays?: number[]; professionalId?: string }
  },
): Promise<Result<{ seriesId: string; report: MaterializeReport }>> {
  return uow(async (store) => {
    const series = await store.series(input.seriesId)
    if (!series) return err('NOT_FOUND')
    if (series.version !== input.version) return err('STALE_VERSION')
    const [policy, spec] = await Promise.all([store.policy(), store.service(series.serviceId)])
    if (!spec) return err('NOT_FOUND')
    const rule: SeriesRule = {
      weekdays: series.weekdays,
      startLocal: series.startLocal as LocalTime,
      durationMinutes: spec.durationMinutes,
      startsOn: series.startsOn as LocalDate,
      endsOn: (series.endsOn as LocalDate | null) ?? null,
    }
    const split = splitAt(rule, input.fromDate, {
      ...(input.changes.startLocal ? { startLocal: input.changes.startLocal } : {}),
      ...(input.changes.weekdays ? { weekdays: input.changes.weekdays } : {}),
    })
    if (!split.ok) return split
    for (const s of await store.futureSeriesSessions(series.id, input.fromDate)) {
      const r = await cancelWholeSession(store, s, 'series_changed')
      if (!r.ok) return r
    }
    const members = await store.seriesMembers(series.id, input.fromDate)
    const ended = await store.endSeries(
      series.id,
      series.version,
      split.value.before?.endsOn ?? series.startsOn,
    )
    if (!ended) return err('STALE_VERSION')
    const seriesId = await store.createSeries({
      serviceId: series.serviceId,
      professionalResourceId: input.changes.professionalId ?? series.professionalResourceId,
      weekdays: split.value.after.weekdays,
      startLocal: split.value.after.startLocal,
      startsOn: split.value.after.startsOn,
      endsOn: split.value.after.endsOn,
      capacity: series.capacity,
      splitFrom: series.id,
    })
    for (const p of members) await store.addSeriesMember(seriesId, p, input.fromDate)
    const today = localDateOf(actor.now, policy.timeZone)
    const from = input.fromDate > today ? input.fromDate : today
    const report = await materialize(
      store,
      actor,
      seriesId,
      from,
      addDays(today, MATERIALIZATION_HORIZON_DAYS),
    )
    if (!report.ok) return report
    return ok({ seriesId, report: report.value })
  })
}
