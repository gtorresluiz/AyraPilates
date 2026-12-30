import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addSeriesMember,
  agendaUnitOfWork,
  bookIndividual,
  cancelSession,
  changeEnrollment,
  changeSeriesFrom,
  createGroupSession,
  createSeries,
  enrollInSession,
  extendSeries,
  moveSession,
  searchSlots,
  type Actor,
} from '@/modules/scheduling'
import { blockSchema, createBlock, listBlocks, removeBlock } from '@/modules/catalog'
import { requestHash } from '@/shared/db/unit-of-work'
import { zonedToInstant } from '@/shared/time'
import { admin, closeAll, createClinic, db, staff } from '../helpers/fixtures'

afterAll(closeAll)

const TZ = 'America/Sao_Paulo'
const at = (date: string, time: string) => zonedToInstant(date, time, TZ)
// "Now" is fixed: Monday 2027-03-01 08:00 in São Paulo.
const NOW = at('2027-03-01', '08:00')
const asStaff: Actor = { kind: 'staff', now: NOW }
const asPatient: Actor = { kind: 'patient', now: NOW }

async function world() {
  const clinic = await createClinic()
  const reception = await staff(clinic, 'receptionist')
  const a = admin()
  const one = async <T>(q: Promise<T[]>) => (await q)[0]!
  const pro = await one(
    a<{ id: string }[]>`insert into public.resources (clinic_id, kind, name)
                        values (${clinic}, 'professional', 'Profissional A') returning id`,
  )
  // Mon–Fri 08:00–12:00 and 14:00–18:00
  for (let d = 1; d <= 5; d++) {
    await a`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
            values (${clinic}, ${pro.id}, ${d}, '08:00', '12:00'), (${clinic}, ${pro.id}, ${d}, '14:00', '18:00')`
  }
  const room = await one(
    a<{ id: string }[]>`insert into public.resources (clinic_id, kind, name)
                        values (${clinic}, 'room', 'Sala 1') returning id`,
  )
  const type = await one(
    a<{ id: string }[]>`insert into public.equipment_types (clinic_id, name)
                        values (${clinic}, 'Reformer') returning id`,
  )
  const reformers = await a<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name, equipment_type_id)
    values (${clinic}, 'equipment', 'Reformer 1', ${type.id}), (${clinic}, 'equipment', 'Reformer 2', ${type.id})
    returning id`
  const physio = await one(
    a<{ id: string }[]>`insert into public.services
      (clinic_id, name, modality, duration_minutes, buffer_after_minutes, online_booking, confirmation, hold_minutes)
      values (${clinic}, 'Fisioterapia', 'individual', 50, 10, true, 'manual', 720) returning id`,
  )
  await a`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind)
          values (${clinic}, ${physio.id}, 'session', 'professional'), (${clinic}, ${physio.id}, 'session', 'room')`
  const pilates = await one(
    a<{ id: string }[]>`insert into public.services
      (clinic_id, name, modality, duration_minutes, capacity, online_booking, confirmation)
      values (${clinic}, 'Pilates em grupo', 'group', 55, 3, true, 'auto') returning id`,
  )
  await a`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, equipment_type_id)
          values (${clinic}, ${pilates.id}, 'session', 'professional', null),
                 (${clinic}, ${pilates.id}, 'per_enrollment', 'equipment', ${type.id})`
  const patients = await a<{ id: string }[]>`
    insert into public.patients (clinic_id, full_name, phone_e164)
    select ${clinic}, 'Paciente Teste ' || g, '+55119000000' || lpad(g::text, 2, '0')
    from generate_series(1, 6) g returning id`
  const scope = { db: db(), claims: reception.claims, correlationId: randomUUID() }
  const uow = agendaUnitOfWork(scope)
  return {
    clinic,
    scope,
    uow,
    pro: pro.id,
    room: room.id,
    reformers: reformers.map((r) => r.id),
    physio: physio.id,
    pilates: pilates.id,
    p: patients.map((r) => r.id),
  }
}

type W = Awaited<ReturnType<typeof world>>
const fmt = (d: Date | string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, timeStyle: 'short' }).format(new Date(d))

describe('individual booking', () => {
  let w: W
  beforeAll(async () => {
    w = await world()
  })

  it('lists free slots and removes the booked one (buffer included)', async () => {
    const before = await searchSlots(w.uow, asStaff, {
      serviceId: w.physio,
      from: '2027-03-02',
      days: 1,
    })
    expect(before.ok && before.value.map((s) => fmt(s.startsAt)).slice(0, 3)).toEqual([
      '08:00',
      '08:30',
      '09:00',
    ])
    const booked = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-02', '09:00'),
      patientId: w.p[0]!,
    })
    expect(booked.ok && booked.value.status).toBe('confirmed')
    const after = await searchSlots(w.uow, asStaff, {
      serviceId: w.physio,
      from: '2027-03-02',
      days: 1,
    })
    const t = after.ok ? after.value.map((s) => fmt(s.startsAt)) : []
    expect(t).toContain('08:00')
    expect(t).not.toContain('08:30') // would end 09:20
    expect(t).not.toContain('09:30') // inside 09:00–10:00 (with the 10 min buffer)
    expect(t).toContain('10:00')
  })

  it('a taken time answers SLOT_TAKEN with the nearest free times', async () => {
    const r = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-02', '09:30'),
      patientId: w.p[1]!,
    })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error.code).toBe('SLOT_TAKEN')
      const s = (r.error.details?.suggestions as string[]).map(fmt)
      expect(s).toEqual(['08:00', '10:00', '10:30'])
    }
  })

  it('outside working hours is refused, unless staff chooses to override', async () => {
    const r = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-02', '19:00'),
      patientId: w.p[1]!,
    })
    expect(r.ok || r.error.code).toBe('OUTSIDE_WORKING_HOURS')
    const forced = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-02', '19:00'),
      patientId: w.p[1]!,
      ignoreHours: true,
    })
    expect(forced.ok).toBe(true)
    const patient = await bookIndividual(w.uow, asPatient, {
      serviceId: w.physio,
      startsAt: at('2027-03-03', '19:00'),
      patientId: w.p[1]!,
      ignoreHours: true,
    })
    expect(patient.ok || patient.error.code).toBe('OUTSIDE_WORKING_HOURS')
  })

  it('online requests are pending with a hold; the minimum notice applies', async () => {
    const tooSoon = await bookIndividual(w.uow, asPatient, {
      serviceId: w.physio,
      startsAt: at('2027-03-01', '09:00'),
      patientId: w.p[2]!,
    })
    expect(tooSoon.ok || tooSoon.error.details?.reason).toBe('min_lead')
    const r = await bookIndividual(w.uow, asPatient, {
      serviceId: w.physio,
      startsAt: at('2027-03-03', '10:00'),
      patientId: w.p[2]!,
    })
    expect(r.ok && r.value.status).toBe('pending')
    const [row] = await admin()<{ hold: Date }[]>`
      select hold_expires_at as hold from public.enrollments where id = ${r.ok ? r.value.enrollmentId : ''}`
    expect(new Date(row!.hold).getTime()).toBe(NOW.getTime() + 720 * 60_000)
  })

  it('Idempotency-Key: a retry returns the same booking; another body is refused', async () => {
    const key = randomUUID()
    const body = { serviceId: w.physio, startsAt: '2027-03-04T14:00', patientId: w.p[3] }
    const run = (b: object) =>
      bookIndividual(w.uow, asStaff, {
        serviceId: w.physio,
        startsAt: at('2027-03-04', '14:00'),
        patientId: w.p[3]!,
        idempotency: { key, hash: requestHash(b) },
      })
    const [a, b] = await Promise.all([run(body), run(body)])
    expect(a.ok && b.ok && a.value.enrollmentId === b.value.enrollmentId).toBe(true)
    const other = await run({ ...body, patientId: w.p[4] })
    expect(other.ok || other.error.code).toBe('IDEMPOTENCY_CONFLICT')
  })

  it('cancelling the only enrollment cancels the session and frees the time', async () => {
    const r = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-05', '08:00'),
      patientId: w.p[4]!,
    })
    if (!r.ok) throw new Error(r.error.code)
    const c = await changeEnrollment(w.uow, asStaff, {
      enrollmentId: r.value.enrollmentId,
      version: 1,
      event: 'cancel',
    })
    expect(c).toEqual({ ok: true, value: { status: 'cancelled', credit: 'refund', late: false } })
    const again = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-05', '08:00'),
      patientId: w.p[5]!,
    })
    expect(again.ok).toBe(true)
  })

  it('a stale version is STALE_VERSION', async () => {
    const r = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-05', '15:00'),
      patientId: w.p[0]!,
    })
    if (!r.ok) throw new Error(r.error.code)
    const c = await changeEnrollment(w.uow, asStaff, {
      enrollmentId: r.value.enrollmentId,
      version: 7,
      event: 'cancel',
    })
    expect(c.ok || c.error.code).toBe('STALE_VERSION')
  })
})

describe('day of the appointment', () => {
  it('check-in, complete; no-show and undo with reason', async () => {
    const w = await world()
    const book = async (time: string, p: string) => {
      const r = await bookIndividual(w.uow, asStaff, {
        serviceId: w.physio,
        startsAt: at('2027-03-08', time),
        patientId: p,
      })
      if (!r.ok) throw new Error(r.error.code)
      return r.value
    }
    const a = await book('09:00', w.p[0]!)
    const during: Actor = { kind: 'staff', now: at('2027-03-08', '09:10') }
    const ci = await changeEnrollment(w.uow, during, {
      enrollmentId: a.enrollmentId,
      version: 1,
      event: 'check_in',
    })
    expect(ci.ok && ci.value.status).toBe('checked_in')
    const done = await changeEnrollment(w.uow, during, {
      enrollmentId: a.enrollmentId,
      version: 2,
      event: 'complete',
    })
    expect(done.ok && done.value.status).toBe('completed')
    const [s] = await admin()<
      { status: string }[]
    >`select status from public.sessions where id = ${a.sessionId}`
    expect(s!.status).toBe('completed')

    const b = await book('10:00', w.p[1]!)
    const later: Actor = { kind: 'staff', now: at('2027-03-08', '10:20') }
    await changeEnrollment(w.uow, later, {
      enrollmentId: b.enrollmentId,
      version: 1,
      event: 'mark_no_show',
    })
    const noReason = await changeEnrollment(w.uow, later, {
      enrollmentId: b.enrollmentId,
      version: 2,
      event: 'undo_no_show',
    })
    expect(noReason.ok || noReason.error.code).toBe('VALIDATION')
    const undo = await changeEnrollment(w.uow, later, {
      enrollmentId: b.enrollmentId,
      version: 2,
      event: 'undo_no_show',
      reason: 'Chegou atrasada',
    })
    expect(undo.ok && undo.value.status).toBe('confirmed')
  })

  it('a patient cannot cancel after the deadline; staff can, flagged late', async () => {
    const w = await world()
    const r = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-02', '08:00'),
      patientId: w.p[0]!,
    })
    if (!r.ok) throw new Error(r.error.code)
    const close: Actor = { kind: 'patient', now: at('2027-03-01', '20:00') }
    const p = await changeEnrollment(w.uow, close, {
      enrollmentId: r.value.enrollmentId,
      version: 1,
      event: 'cancel',
    })
    expect(p.ok || p.error.code).toBe('TOO_LATE_TO_CANCEL')
    const s = await changeEnrollment(
      w.uow,
      { kind: 'staff', now: close.now },
      {
        enrollmentId: r.value.enrollmentId,
        version: 1,
        event: 'cancel',
      },
    )
    expect(s).toEqual({ ok: true, value: { status: 'cancelled', credit: 'none', late: true } })
  })
})

describe('moving a session', () => {
  it('moves to a free time with its resources; refuses a taken one with suggestions', async () => {
    const w = await world()
    const a = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-09', '09:00'),
      patientId: w.p[0]!,
    })
    const b = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-09', '11:00'),
      patientId: w.p[1]!,
    })
    if (!a.ok || !b.ok) throw new Error('setup')
    const version = async () =>
      (
        await admin()<
          { v: number }[]
        >`select version as v from public.sessions where id = ${a.value.sessionId}`
      )[0]!.v
    // Moving onto itself (overlapping its own old time) is fine.
    const m1 = await moveSession(w.uow, asStaff, {
      sessionId: a.value.sessionId,
      version: await version(),
      startsAt: at('2027-03-09', '09:30'),
    })
    expect(m1.ok).toBe(true)
    const stale = await moveSession(w.uow, asStaff, {
      sessionId: a.value.sessionId,
      version: 1,
      startsAt: at('2027-03-09', '09:00'),
    })
    expect(stale.ok || stale.error.code).toBe('STALE_VERSION')
    const m2 = await moveSession(w.uow, asStaff, {
      sessionId: a.value.sessionId,
      version: await version(),
      startsAt: at('2027-03-09', '10:30'),
    })
    expect(m2.ok || m2.error.code).toBe('SLOT_TAKEN')
    if (!m2.ok) expect((m2.error.details?.suggestions as string[]).length).toBeGreaterThan(0)
    const [e] = await admin()<{ lo: Date }[]>`
      select lower(during) as lo from public.enrollments where id = ${a.value.enrollmentId}`
    expect(fmt(e!.lo)).toBe('09:30')
  })
})

describe('group classes', () => {
  it('each student gets a free device; places and devices both limit', async () => {
    const w = await world()
    const g = await createGroupSession(w.uow, asStaff, {
      serviceId: w.pilates,
      professionalId: w.pro,
      startsAt: at('2027-03-10', '17:00'),
    })
    if (!g.ok) throw new Error(g.error.code)
    const enroll = (p: string, actor: Actor = asStaff) =>
      enrollInSession(w.uow, actor, { sessionId: g.value.sessionId, patientId: p })
    expect((await enroll(w.p[0]!)).ok).toBe(true)
    expect((await enroll(w.p[1]!, asPatient)).ok).toBe(true) // auto confirmation
    // Capacity is 3 but there are only 2 Reformers.
    const third = await enroll(w.p[2]!)
    expect(third.ok || third.error.details?.reason).toBe('no_equipment')
    const devices = await admin()<{ name: string }[]>`
      select r.name from public.allocations a join public.resources r on r.id = a.resource_id
      join public.enrollments e on e.id = a.enrollment_id
      where e.session_id = ${g.value.sessionId} and a.active order by r.name`
    expect(devices.map((d) => d.name)).toEqual(['Reformer 1', 'Reformer 2'])
    const dup = await enroll(w.p[0]!)
    expect(dup.ok || dup.error.code).toBe('PATIENT_OVERLAP')
  })

  it('cancelling the class cancels every enrollment', async () => {
    const w = await world()
    const g = await createGroupSession(w.uow, asStaff, {
      serviceId: w.pilates,
      professionalId: w.pro,
      startsAt: at('2027-03-11', '17:00'),
    })
    if (!g.ok) throw new Error(g.error.code)
    await enrollInSession(w.uow, asStaff, { sessionId: g.value.sessionId, patientId: w.p[0]! })
    const [s] = await admin()<
      { version: number }[]
    >`select version from public.sessions where id = ${g.value.sessionId}`
    const c = await cancelSession(w.uow, asStaff, {
      sessionId: g.value.sessionId,
      version: s!.version,
      reason: 'Professora doente',
    })
    expect(c.ok).toBe(true)
    const rows = await admin()<{ status: string }[]>`
      select status from public.enrollments where session_id = ${g.value.sessionId}`
    expect(rows.map((r) => r.status)).toEqual(['cancelled'])
  })
})

describe('recurring series', () => {
  it('generates the horizon, skips a holiday with a reason, enrolls members, extends idempotently', async () => {
    const w = await world()
    await admin()`insert into public.blocks (clinic_id, scope, during, reason)
                  values (${w.clinic}, 'clinic', tstzrange(${at('2027-03-16', '00:00')}::timestamptz,
                          ${at('2027-03-17', '00:00')}::timestamptz, '[)'), 'holiday')`
    const r = await createSeries(w.uow, asStaff, {
      serviceId: w.pilates,
      professionalId: w.pro,
      weekdays: [2], // Tuesdays
      startLocal: '17:00',
      startsOn: '2027-03-02',
      endsOn: '2027-03-30',
      capacity: 2,
    })
    if (!r.ok) throw new Error(r.error.code)
    expect(r.value.report.created).toEqual(['2027-03-02', '2027-03-09', '2027-03-23', '2027-03-30'])
    expect(r.value.report.skipped).toEqual([{ date: '2027-03-16', reason: 'SLOT_TAKEN' }])
    const member = await addSeriesMember(w.uow, asStaff, {
      seriesId: r.value.seriesId,
      patientId: w.p[0]!,
      fromDate: '2027-03-09',
    })
    expect(member.ok && member.value.enrolled).toBe(3)
    const again = await extendSeries(w.uow, asStaff, r.value.seriesId)
    expect(again.ok && again.value.created).toEqual([])
  })

  it('"this and the following" keeps the past, moves the future and the members', async () => {
    const w = await world()
    const r = await createSeries(w.uow, asStaff, {
      serviceId: w.pilates,
      professionalId: w.pro,
      weekdays: [4], // Thursdays
      startLocal: '17:00',
      startsOn: '2027-03-04',
      endsOn: '2027-03-25',
      capacity: 2,
    })
    if (!r.ok) throw new Error(r.error.code)
    await addSeriesMember(w.uow, asStaff, {
      seriesId: r.value.seriesId,
      patientId: w.p[1]!,
      fromDate: '2027-03-04',
    })
    const later: Actor = { kind: 'staff', now: at('2027-03-05', '08:00') }
    const changed = await changeSeriesFrom(w.uow, later, {
      seriesId: r.value.seriesId,
      version: 1,
      fromDate: '2027-03-18',
      changes: { startLocal: '15:00' },
    })
    if (!changed.ok) throw new Error(changed.error.code)
    expect(changed.value.report.created).toEqual(['2027-03-18', '2027-03-25'])
    const rows = await admin()<
      { d: string; t: string; status: string; series: string; n: number }[]
    >`
      select occurrence_date::text as d, to_char(starts_at at time zone ${TZ}, 'HH24:MI') as t,
             status, series_id::text as series, active_enrollments as n
      from public.sessions where series_id in (${r.value.seriesId}, ${changed.value.seriesId})
      order by starts_at`
    expect(rows.map((x) => `${x.d} ${x.t} ${x.status} ${x.n}`)).toEqual([
      '2027-03-04 17:00 scheduled 1',
      '2027-03-11 17:00 scheduled 1',
      '2027-03-18 15:00 scheduled 1',
      '2027-03-18 17:00 cancelled 0',
      '2027-03-25 15:00 scheduled 1',
      '2027-03-25 17:00 cancelled 0',
    ])
  })
})

describe('blocks', () => {
  let w: W
  beforeAll(async () => {
    w = await world()
  })
  const block = (date: string) =>
    blockSchema.parse({
      scope: 'resource',
      resourceId: w.room,
      startDate: date,
      startTime: '',
      endDate: date,
      endTime: '',
      reason: 'maintenance',
      note: '',
    })

  it('refuses a block over a booking and names the session; blocks a free day', async () => {
    const booked = await bookIndividual(w.uow, asStaff, {
      serviceId: w.physio,
      startsAt: at('2027-03-02', '09:00'),
      patientId: w.p[0]!,
    })
    expect(booked.ok).toBe(true)
    const taken = await createBlock(w.scope, block('2027-03-02'), TZ)
    expect(!taken.ok && taken.error.code).toBe('SLOT_TAKEN')
    expect(!taken.ok && (taken.error.details?.affected as unknown[]).length).toBe(1)

    const free = await createBlock(w.scope, block('2027-03-03'), TZ)
    expect(free.ok).toBe(true)
    const slots = await searchSlots(w.uow, asStaff, {
      serviceId: w.physio,
      from: '2027-03-03',
      days: 1,
    })
    expect(slots.ok && slots.value).toEqual([])

    const listed = await listBlocks(w.scope, NOW)
    expect(listed.map((b) => b.reason)).toEqual(['maintenance'])
    expect(listed[0]!.startsAt.getTime()).toBe(at('2027-03-03', '00:00').getTime())

    expect((await removeBlock(w.scope, listed[0]!.id)).ok).toBe(true)
    expect(await listBlocks(w.scope, NOW)).toEqual([])
    const again = await searchSlots(w.uow, asStaff, {
      serviceId: w.physio,
      from: '2027-03-03',
      days: 1,
    })
    expect(again.ok && again.value.length).toBeGreaterThan(0)
  })
})
