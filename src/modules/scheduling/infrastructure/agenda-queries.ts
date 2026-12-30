import 'server-only'
import { sql } from 'drizzle-orm'
import type { EnrollmentStatus } from '../domain/enrollment-status'
import type { Scope } from './agenda-store'

const meta = (s: Scope) => ({ correlationId: s.correlationId })

export type AgendaEnrollment = {
  id: string
  patientId: string
  patientName: string
  status: EnrollmentStatus
  version: number
  holdExpiresAt: string | null
  lateCancel: boolean
}

export type AgendaSession = {
  id: string
  version: number
  serviceId: string
  serviceName: string
  color: string | null
  modality: 'individual' | 'group'
  professionalId: string
  professionalName: string
  rooms: string[]
  startsAt: string
  endsAt: string
  status: 'scheduled' | 'cancelled' | 'completed'
  capacity: number
  active: number
  seriesId: string | null
  enrollments: AgendaEnrollment[]
}

/**
 * Sessions overlapping `[from, to)` with their people, under RLS (a therapist
 * sees only their own agenda). Cancelled sessions are left out unless asked.
 */
export async function agendaRange(
  s: Scope,
  from: Date,
  to: Date,
  opts: { professionalId?: string | null; includeCancelled?: boolean } = {},
): Promise<AgendaSession[]> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{ data: AgendaSession }>(sql`
      select json_build_object(
        'id', se.id, 'version', se.version, 'serviceId', sv.id, 'serviceName', sv.name,
        'color', sv.color, 'modality', sv.modality,
        'professionalId', pr.id, 'professionalName', pr.name,
        'rooms', coalesce((select json_agg(r.name order by r.name) from public.allocations a
                           join public.resources r on r.id = a.resource_id
                           where a.session_id = se.id and a.active and r.kind <> 'professional'), '[]'),
        'startsAt', se.starts_at, 'endsAt', se.ends_at, 'status', se.status,
        'capacity', se.capacity, 'active', se.active_enrollments, 'seriesId', se.series_id,
        'enrollments', coalesce((select json_agg(json_build_object(
            'id', e.id, 'patientId', p.id, 'patientName', p.full_name, 'status', e.status,
            'version', e.version, 'holdExpiresAt', e.hold_expires_at, 'lateCancel', e.late_cancel)
            order by p.full_name)
          from public.enrollments e join public.patients p on p.id = e.patient_id
          where e.session_id = se.id), '[]')
      ) as data
      from public.sessions se
      join public.services sv on sv.id = se.service_id
      join public.resources pr on pr.id = se.professional_resource_id
      -- Plain comparisons, not &&: they are leakproof, so under RLS they run
      -- before the policy and use sessions_clinic_time (see sessions_max_length).
      where se.starts_at < ${to.toISOString()}::timestamptz
        and se.starts_at > ${from.toISOString()}::timestamptz - interval '12 hours'
        and se.ends_at > ${from.toISOString()}::timestamptz
        and (${opts.includeCancelled ?? false} or se.status <> 'cancelled')
        and (${opts.professionalId ?? null}::uuid is null or se.professional_resource_id = ${opts.professionalId ?? null}::uuid)
      order by se.starts_at, pr.name`),
  )
  return rows.map((r) => r.data)
}

export async function agendaSession(s: Scope, id: string): Promise<AgendaSession | null> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{ starts_at: Date }>(sql`select starts_at from public.sessions where id = ${id}`),
  )
  const start = rows[0]?.starts_at
  if (!start) return null
  const t = new Date(start)
  const list = await agendaRange(s, new Date(t.getTime() - 1), new Date(t.getTime() + 60_000), {
    includeCancelled: true,
  })
  return list.find((x) => x.id === id) ?? null
}

export type AgendaContext = {
  timeZone: string
  granularityMinutes: number
  professionals: { id: string; name: string; userId: string | null }[]
  services: {
    id: string
    name: string
    modality: 'individual' | 'group'
    durationMinutes: number
    capacity: number
    color: string | null
  }[]
}

export async function agendaContext(s: Scope): Promise<AgendaContext> {
  return s.db.withUser(s.claims, meta(s), async (tx) => {
    const [c] = (await tx.execute(sql`
      select c.timezone, cs.slot_granularity_minutes
      from public.clinics c join public.clinic_settings cs on cs.clinic_id = c.id`)) as unknown as {
      timezone: string
      slot_granularity_minutes: number
    }[]
    const professionals = (await tx.execute(sql`
      select id, name, user_id from public.resources
      where kind = 'professional' and deleted_at is null order by name`)) as unknown as {
      id: string
      name: string
      user_id: string | null
    }[]
    const services = (await tx.execute(sql`
      select id, name, modality, duration_minutes, capacity, color from public.services
      where deleted_at is null and active order by name`)) as unknown as {
      id: string
      name: string
      modality: 'individual' | 'group'
      duration_minutes: number
      capacity: number
      color: string | null
    }[]
    return {
      timeZone: c?.timezone ?? 'America/Sao_Paulo',
      granularityMinutes: c?.slot_granularity_minutes ?? 30,
      professionals: professionals.map((p) => ({ id: p.id, name: p.name, userId: p.user_id })),
      services: services.map((x) => ({
        id: x.id,
        name: x.name,
        modality: x.modality,
        durationMinutes: x.duration_minutes,
        capacity: x.capacity,
        color: x.color,
      })),
    }
  })
}

export type SeriesListItem = {
  id: string
  version: number
  serviceName: string
  professionalName: string
  weekdays: number[]
  startLocal: string
  startsOn: string
  endsOn: string | null
  capacity: number
  members: { patientId: string; name: string; fromDate: string; toDate: string | null }[]
  skipped: { date: string; reason: string }[]
}

/** Series still running (or future), with members and skipped dates. */
export async function listSeries(s: Scope, today: string): Promise<SeriesListItem[]> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{ data: SeriesListItem }>(sql`
      select json_build_object(
        'id', rs.id, 'version', rs.version, 'serviceName', sv.name, 'professionalName', pr.name,
        'weekdays', rs.weekdays, 'startLocal', to_char(rs.start_local, 'HH24:MI'),
        'startsOn', rs.starts_on, 'endsOn', rs.ends_on, 'capacity', rs.capacity,
        'members', coalesce((select json_agg(json_build_object('patientId', p.id, 'name', p.full_name,
                     'fromDate', m.from_date, 'toDate', m.to_date) order by p.full_name)
                   from public.series_members m join public.patients p on p.id = m.patient_id
                   where m.series_id = rs.id and (m.to_date is null or m.to_date >= ${today}::date)), '[]'),
        'skipped', coalesce((select json_agg(json_build_object('date', x.occurrence_date, 'reason', x.reason)
                     order by x.occurrence_date)
                   from public.series_exceptions x
                   where x.series_id = rs.id and x.occurrence_date >= ${today}::date), '[]')
      ) as data
      from public.recurring_series rs
      join public.services sv on sv.id = rs.service_id
      join public.resources pr on pr.id = rs.professional_resource_id
      where rs.ends_on is null or rs.ends_on >= ${today}::date
      order by sv.name, rs.start_local`),
  )
  return rows.map((r) => r.data)
}

/** Patients for the booking picker: name search, at most 20. */
export async function pickPatients(s: Scope, q: string) {
  if (q.trim().length < 2) return []
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{ id: string; full_name: string; phone_e164: string | null }>(sql`
      select id, full_name, phone_e164 from public.patients
      where deleted_at is null
        and (search_name like '%' || app.f_unaccent(lower(${q})) || '%'
             or phone_e164 like ${'%' + q.replace(/\D+/g, '') + '%'} and length(${q.replace(/\D+/g, '')}) >= 4)
      order by full_name limit 20`),
  )
  return rows.map((r) => ({ id: r.id, name: r.full_name, phone: r.phone_e164 }))
}

/** Requests waiting for confirmation (online bookings with manual confirmation). */
export async function pendingRequests(s: Scope) {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{
      id: string
      session_id: string
      starts_at: Date
      hold: Date
      name: string
      service: string
    }>(sql`
      select e.id, e.session_id, se.starts_at, e.hold_expires_at as hold, p.full_name as name, sv.name as service
      from public.enrollments e
      join public.sessions se on se.id = e.session_id
      join public.patients p on p.id = e.patient_id
      join public.services sv on sv.id = se.service_id
      where e.status = 'pending' and e.hold_expires_at > now()
      order by e.hold_expires_at`),
  )
  return rows.map((r) => ({
    id: r.id,
    sessionId: r.session_id,
    startsAt: new Date(r.starts_at),
    holdExpiresAt: new Date(r.hold),
    patientName: r.name,
    serviceName: r.service,
  }))
}
