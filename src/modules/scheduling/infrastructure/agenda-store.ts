import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import type { DbClaims, Tx, UserScopedDb } from '@/shared/db'
import {
  allocations,
  enrollments,
  recurringSeries,
  seriesMembers,
  sessions,
} from '@/shared/db/schema'
import { claimIdempotency, saveIdempotency, savepoint, unitOfWork } from '@/shared/db/unit-of-work'
import { ok } from '@/shared/errors'
import type { LocalDate, LocalTime } from '@/shared/time'
import type { ResourceCalendar } from '../domain/availability'
import type { EnrollmentStatus } from '../domain/enrollment-status'
import type {
  AgendaStore,
  AgendaUnitOfWork,
  EnrollmentInfo,
  RequirementSpec,
  SeriesInfo,
  ServiceSpec,
  SessionInfo,
} from '../application/ports'

export type Scope = { db: UserScopedDb; claims: DbClaims; correlationId: string }

const range = (start: Date, end: Date) =>
  sql`tstzrange(${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz, '[)')`

type SessionRow = {
  id: string
  service_id: string
  series_id: string | null
  professional_resource_id: string
  starts_at: Date
  ends_at: Date
  status: SessionInfo['status']
  capacity: number
  active_enrollments: number
  version: number
}

const toSession = (r: SessionRow): SessionInfo => ({
  id: r.id,
  serviceId: r.service_id,
  seriesId: r.series_id,
  professionalResourceId: r.professional_resource_id,
  startsAt: new Date(r.starts_at),
  endsAt: new Date(r.ends_at),
  status: r.status,
  capacity: r.capacity,
  activeEnrollments: r.active_enrollments,
  version: r.version,
})

const SESSION_COLS = sql`id, service_id, series_id, professional_resource_id, starts_at, ends_at,
  status, capacity, active_enrollments, version`

/** The store bound to one transaction. Every query runs under RLS. */
export function agendaStore(tx: Tx, clinicId: string): AgendaStore {
  const rows = <T>(q: ReturnType<typeof sql>) => tx.execute(q) as unknown as Promise<T[]>

  return {
    clinicId,

    async policy() {
      const [r] = await rows<{
        timezone: string
        min_lead_minutes: number
        max_lead_days: number
        cancel_deadline_hours: number
        late_cancel_effect: 'consume' | 'refund'
        no_show_effect: 'consume' | 'refund'
        slot_granularity_minutes: number
      }>(sql`
        select c.timezone, s.min_lead_minutes, s.max_lead_days, s.cancel_deadline_hours,
               s.late_cancel_effect, s.no_show_effect, s.slot_granularity_minutes
        from public.clinics c join public.clinic_settings s on s.clinic_id = c.id
        where c.id = ${clinicId}`)
      if (!r) throw new Error('clinic settings not visible')
      return {
        timeZone: r.timezone,
        minLeadMinutes: r.min_lead_minutes,
        maxLeadDays: r.max_lead_days,
        cancelDeadlineHours: r.cancel_deadline_hours,
        lateCancelEffect: r.late_cancel_effect,
        noShowEffect: r.no_show_effect,
        granularityMinutes: r.slot_granularity_minutes,
      }
    },

    async service(id) {
      const [s] = await rows<{
        id: string
        name: string
        modality: ServiceSpec['modality']
        duration_minutes: number
        buffer_before_minutes: number
        buffer_after_minutes: number
        capacity: number
        online_booking: boolean
        confirmation: ServiceSpec['confirmation']
        hold_minutes: number
        active: boolean
      }>(sql`select id, name, modality, duration_minutes, buffer_before_minutes,
                    buffer_after_minutes, capacity, online_booking, confirmation, hold_minutes,
                    active and deleted_at is null as active
             from public.services where id = ${id}`)
      if (!s) return null
      const reqs = await rows<{
        scope: RequirementSpec['scope']
        resource_kind: RequirementSpec['kind']
        resource_id: string | null
        equipment_type_id: string | null
        quantity: number
      }>(sql`select scope, resource_kind, resource_id, equipment_type_id, quantity
             from public.service_requirements where service_id = ${id}
             order by resource_kind, id`)
      return {
        id: s.id,
        name: s.name,
        modality: s.modality,
        durationMinutes: s.duration_minutes,
        bufferBeforeMinutes: s.buffer_before_minutes,
        bufferAfterMinutes: s.buffer_after_minutes,
        capacity: s.capacity,
        onlineBooking: s.online_booking,
        confirmation: s.confirmation,
        holdMinutes: s.hold_minutes,
        active: s.active,
        requirements: reqs.map((r) => ({
          scope: r.scope,
          kind: r.resource_kind,
          resourceId: r.resource_id,
          equipmentTypeId: r.equipment_type_id,
          quantity: r.quantity,
        })),
      }
    },

    async resourcesFor(req, fixed) {
      const id = fixed ?? req.resourceId
      const r = await rows<{ id: string }>(sql`
        select id from public.resources
        where deleted_at is null and kind = ${req.kind}
          and (${id}::uuid is null or id = ${id}::uuid)
          and (${req.equipmentTypeId}::uuid is null or equipment_type_id = ${req.equipmentTypeId}::uuid)
        order by name, id`)
      return r.map((x) => x.id)
    },

    async calendars(ids, from, to, ignoreSession) {
      const out = new Map<string, ResourceCalendar>()
      if (!ids.length) return out
      const idArr = sql`array[${sql.join(
        ids.map((i) => sql`${i}::uuid`),
        sql`, `,
      )}]`
      const [res, hours, exceptions, busy] = await Promise.all([
        rows<{ id: string; sharing: 'exclusive' | 'shared'; capacity: number }>(
          sql`select id, sharing, capacity from public.resources where id = any(${idArr})`,
        ),
        rows<{
          resource_id: string
          weekday: number
          start: string
          end: string
          valid_from: string | null
          valid_to: string | null
        }>(sql`select resource_id, weekday, to_char(start_local, 'HH24:MI') as start,
                      to_char(end_local, 'HH24:MI') as "end",
                      valid_from::text, valid_to::text
               from public.working_hours where resource_id = any(${idArr})`),
        rows<{ resource_id: string; on_date: string; start: string | null; end: string | null }>(
          sql`select resource_id, on_date::text, to_char(start_local, 'HH24:MI') as start,
                     to_char(end_local, 'HH24:MI') as "end"
              from public.schedule_exceptions
              where resource_id = any(${idArr})
                and on_date between (${from.toISOString()}::timestamptz)::date - 1
                                and (${to.toISOString()}::timestamptz)::date + 1`,
        ),
        rows<{ resource_id: string; lo: Date; hi: Date }>(sql`
          select a.resource_id, lower(a.during) as lo, upper(a.during) as hi
          from public.allocations a
          where a.active and a.resource_id = any(${idArr}) and a.during && ${range(from, to)}
            and not (
              coalesce(a.session_id = ${ignoreSession ?? null}::uuid, false)
              or coalesce(a.enrollment_id in (select e.id from public.enrollments e
                                              where e.session_id = ${ignoreSession ?? null}::uuid), false))`),
      ])
      for (const r of res) {
        const h = hours.filter((x) => x.resource_id === r.id)
        out.set(r.id, {
          id: r.id,
          // A resource without any hours row is unconstrained (rooms, devices).
          workingHours: h.length
            ? h.map((x) => ({
                weekday: x.weekday,
                start: x.start as LocalTime,
                end: x.end as LocalTime,
                validFrom: x.valid_from as LocalDate | null,
                validTo: x.valid_to as LocalDate | null,
              }))
            : null,
          exceptions: exceptions
            .filter((x) => x.resource_id === r.id)
            .map((x) => ({
              date: x.on_date as LocalDate,
              start: x.start as LocalTime | null,
              end: x.end as LocalTime | null,
            })),
          busy: busy
            .filter((x) => x.resource_id === r.id)
            .map((x) => ({ start: new Date(x.lo).getTime(), end: new Date(x.hi).getTime() })),
          sharing: r.sharing,
          capacity: r.capacity,
        })
      }
      return out
    },

    async expireHolds(ids, now) {
      if (!ids.length) return
      await tx.execute(sql`select app.expire_stale_holds(${clinicId}::uuid,
        array[${sql.join(
          ids.map((i) => sql`${i}::uuid`),
          sql`, `,
        )}], ${now.toISOString()}::timestamptz)`)
    },

    async sessionResources(sessionId) {
      const r = await rows<{ resource_id: string; kind: string }>(sql`
        select a.resource_id, r.kind from public.allocations a
        join public.resources r on r.id = a.resource_id
        where a.session_id = ${sessionId} and a.active
        order by (r.kind = 'professional') desc, r.name`)
      return r.map((x) => x.resource_id)
    },

    async createSession(x) {
      const [row] = await tx
        .insert(sessions)
        .values({
          clinicId,
          serviceId: x.serviceId,
          professionalResourceId: x.professionalResourceId,
          startsAt: x.startsAt,
          endsAt: x.endsAt,
          capacity: x.capacity,
          seriesId: x.seriesId ?? null,
          occurrenceDate: x.occurrenceDate ?? null,
        })
        .returning({ id: sessions.id })
      return row!.id
    },

    async allocate(x) {
      await tx.insert(allocations).values({
        clinicId,
        resourceId: x.resourceId,
        sessionId: x.sessionId ?? null,
        enrollmentId: x.enrollmentId ?? null,
        during: range(new Date(x.during.start), new Date(x.during.end)) as unknown as string,
      })
    },

    async enroll(x) {
      const [row] = await tx
        .insert(enrollments)
        .values({
          clinicId,
          sessionId: x.sessionId,
          patientId: x.patientId,
          status: x.status,
          source: x.source,
          holdExpiresAt: x.holdExpiresAt,
        })
        .returning({ id: enrollments.id })
      return row!.id
    },

    async session(id) {
      const [r] = await rows<SessionRow>(
        sql`select ${SESSION_COLS} from public.sessions where id = ${id}`,
      )
      return r ? toSession(r) : null
    },

    async enrollment(id) {
      const [r] = await rows<{
        id: string
        session_id: string
        patient_id: string
        status: EnrollmentStatus
        hold_expires_at: Date | null
        version: number
      }>(sql`select id, session_id, patient_id, status, hold_expires_at, version
             from public.enrollments where id = ${id}`)
      return r ? toEnrollment(r) : null
    },

    async enrollmentsOf(sessionId) {
      const r = await rows<{
        id: string
        session_id: string
        patient_id: string
        status: EnrollmentStatus
        hold_expires_at: Date | null
        version: number
      }>(sql`select id, session_id, patient_id, status, hold_expires_at, version
             from public.enrollments where session_id = ${sessionId} order by created_at`)
      return r.map(toEnrollment)
    },

    async setEnrollmentStatus(id, version, to, extra) {
      const r = await tx
        .update(enrollments)
        .set({
          status: to,
          ...(extra.lateCancel !== undefined ? { lateCancel: extra.lateCancel } : {}),
          ...(extra.reason !== undefined ? { statusReason: extra.reason } : {}),
        })
        .where(and(eq(enrollments.id, id), eq(enrollments.version, version)))
        .returning({ id: enrollments.id })
      return r.length === 1
    },

    async moveSession(id, version, startsAt, endsAt) {
      const r = await tx
        .update(sessions)
        .set({ startsAt, endsAt, ...(await detachIfSeries(tx, id)) })
        .where(and(eq(sessions.id, id), eq(sessions.version, version)))
        .returning({ id: sessions.id })
      return r.length === 1
    },

    async setSessionStatus(id, version, status, reason) {
      const r = await tx
        .update(sessions)
        .set({ status, ...(reason !== undefined ? { cancelReason: reason } : {}) })
        .where(
          version === null
            ? eq(sessions.id, id)
            : and(eq(sessions.id, id), eq(sessions.version, version)),
        )
        .returning({ id: sessions.id })
      return r.length === 1
    },

    async series(id) {
      const [r] = await rows<{
        id: string
        service_id: string
        professional_resource_id: string
        weekdays: number[]
        start_local: string
        starts_on: string
        ends_on: string | null
        capacity: number
        version: number
      }>(sql`select id, service_id, professional_resource_id, weekdays,
                    to_char(start_local, 'HH24:MI') as start_local, starts_on::text,
                    ends_on::text, capacity, version
             from public.recurring_series where id = ${id}`)
      return r
        ? ({
            id: r.id,
            serviceId: r.service_id,
            professionalResourceId: r.professional_resource_id,
            weekdays: r.weekdays.map(Number),
            startLocal: r.start_local,
            startsOn: r.starts_on,
            endsOn: r.ends_on,
            capacity: r.capacity,
            version: r.version,
          } satisfies SeriesInfo)
        : null
    },

    async createSeries(x) {
      const [row] = await tx
        .insert(recurringSeries)
        .values({
          clinicId,
          serviceId: x.serviceId,
          professionalResourceId: x.professionalResourceId,
          weekdays: [...x.weekdays],
          startLocal: x.startLocal,
          startsOn: x.startsOn,
          endsOn: x.endsOn,
          capacity: x.capacity,
          splitFromSeriesId: x.splitFrom ?? null,
        })
        .returning({ id: recurringSeries.id })
      return row!.id
    },

    async endSeries(id, version, endsOn) {
      const r = await tx
        .update(recurringSeries)
        .set({ endsOn })
        .where(and(eq(recurringSeries.id, id), eq(recurringSeries.version, version)))
        .returning({ id: recurringSeries.id })
      return r.length === 1
    },

    async existingOccurrences(seriesId, from, to) {
      const r = await rows<{ d: string }>(sql`
        select occurrence_date::text as d from public.sessions
        where series_id = ${seriesId} and occurrence_date between ${from}::date and ${to}::date
        union
        select occurrence_date::text from public.series_exceptions
        where series_id = ${seriesId} and occurrence_date between ${from}::date and ${to}::date`)
      return new Set(r.map((x) => x.d))
    },

    async skipOccurrence(seriesId, date, reason) {
      await tx.execute(sql`
        insert into public.series_exceptions (clinic_id, series_id, occurrence_date, reason)
        values (${clinicId}, ${seriesId}, ${date}::date, ${reason})
        on conflict do nothing`)
    },

    async seriesMembers(seriesId, date) {
      const r = await rows<{ patient_id: string }>(sql`
        select patient_id from public.series_members
        where series_id = ${seriesId} and from_date <= ${date}::date
          and (to_date is null or to_date >= ${date}::date)
        order by created_at`)
      return r.map((x) => x.patient_id)
    },

    async addSeriesMember(seriesId, patientId, fromDate) {
      await tx.insert(seriesMembers).values({ clinicId, seriesId, patientId, fromDate })
    },

    async futureSeriesSessions(seriesId, fromDate) {
      const r = await rows<SessionRow>(sql`
        select ${SESSION_COLS} from public.sessions
        where series_id = ${seriesId} and occurrence_date >= ${fromDate}::date
          and status = 'scheduled' and not detached_from_series
        order by starts_at`)
      return r.map(toSession)
    },

    idempotency: {
      async claim(scope, key, hash) {
        const c = await claimIdempotency(tx, clinicId, scope, key, hash)
        if (!c.ok) return c
        return ok(c.value.kind === 'replay' ? { replay: c.value.response } : null)
      },
      save: (scope, key, response) => saveIdempotency(tx, clinicId, scope, key, response),
    },

    attempt: (fn) => savepoint(tx, () => fn()),
  }
}

/** Moving one occurrence of a series detaches it ("só esta"). */
async function detachIfSeries(tx: Tx, id: string) {
  const [r] = (await tx.execute(
    sql`select series_id from public.sessions where id = ${id}`,
  )) as unknown as { series_id: string | null }[]
  return r?.series_id ? { detachedFromSeries: true } : {}
}

function toEnrollment(r: {
  id: string
  session_id: string
  patient_id: string
  status: EnrollmentStatus
  hold_expires_at: Date | null
  version: number
}): EnrollmentInfo {
  return {
    id: r.id,
    sessionId: r.session_id,
    patientId: r.patient_id,
    status: r.status,
    holdExpiresAt: r.hold_expires_at ? new Date(r.hold_expires_at) : null,
    version: r.version,
  }
}

/** The unit of work for scheduling use cases, as the acting staff member. */
export function agendaUnitOfWork(s: Scope): AgendaUnitOfWork {
  const run = unitOfWork(s.db, s.claims, { correlationId: s.correlationId })
  const clinicId = s.claims.clinic_id ?? ''
  return (fn) => run((tx) => fn(agendaStore(tx, clinicId)))
}
