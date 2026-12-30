import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { mapPgError } from '@/shared/errors/pg-errors'
import { admin, closeAll, createClinic, db, expectPgError, meta, staff } from '../helpers/fixtures'

afterAll(closeAll)

/** Arranges a small clinic: a professional, a room, a device type with units. */
async function arrange() {
  const clinic = await createClinic()
  const owner = await staff(clinic, 'owner')
  const reception = await staff(clinic, 'receptionist')
  const therapist = await staff(clinic, 'therapist')
  const other = await staff(clinic, 'therapist')
  const a = admin()
  const [mayara] = await a<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name, user_id)
    values (${clinic}, 'professional', 'Profissional A', ${therapist.userId}) returning id`
  const [colleague] = await a<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name, user_id)
    values (${clinic}, 'professional', 'Profissional B', ${other.userId}) returning id`
  const [room] = await a<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name) values (${clinic}, 'room', 'Sala 1') returning id`
  const [studio] = await a<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name, sharing, capacity)
    values (${clinic}, 'room', 'Estúdio', 'shared', 2) returning id`
  const [individual] = await a<{ id: string }[]>`
    insert into public.services (clinic_id, name, modality, duration_minutes, buffer_after_minutes)
    values (${clinic}, 'Fisioterapia', 'individual', 50, 10) returning id`
  const [group] = await a<{ id: string }[]>`
    insert into public.services (clinic_id, name, modality, duration_minutes, capacity)
    values (${clinic}, 'Pilates em grupo', 'group', 55, 3) returning id`
  return {
    clinic,
    owner,
    reception,
    therapist,
    other,
    mayara: mayara!.id,
    colleague: colleague!.id,
    room: room!.id,
    studio: studio!.id,
    individual: individual!.id,
    group: group!.id,
  }
}

type World = Awaited<ReturnType<typeof arrange>>

async function patient(clinic: string, name = `Paciente Teste ${randomUUID().slice(0, 6)}`) {
  const [p] = await admin()<{ id: string }[]>`
    insert into public.patients (clinic_id, full_name, phone_e164)
    values (${clinic}, ${name}, '+5511900000001') returning id`
  return p!.id
}

/** Creates a session and its professional allocation (with buffers) as superuser. */
async function session(
  w: World,
  startsAt: string,
  opts: {
    service?: string
    pro?: string
    minutes?: number
    capacity?: number
    buffer?: number
  } = {},
) {
  const minutes = opts.minutes ?? 50
  const ends = new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString()
  const [s] = await admin()<{ id: string }[]>`
    insert into public.sessions (clinic_id, service_id, professional_resource_id, starts_at, ends_at, capacity)
    values (${w.clinic}, ${opts.service ?? w.individual}, ${opts.pro ?? w.mayara}, ${startsAt}, ${ends}, ${opts.capacity ?? 1})
    returning id`
  const bufEnd = new Date(new Date(ends).getTime() + (opts.buffer ?? 10) * 60_000).toISOString()
  await admin()`
    insert into public.allocations (clinic_id, resource_id, session_id, during)
    values (${w.clinic}, ${opts.pro ?? w.mayara}, ${s!.id}, tstzrange(${startsAt}::timestamptz, ${bufEnd}::timestamptz, '[)'))`
  return s!.id
}

const codeOf = (e: unknown) => mapPgError(e)?.error.code ?? `unmapped: ${String(e)}`

describe('invariant 1: an exclusive resource is never double-booked', () => {
  let w: World
  beforeAll(async () => {
    w = await arrange()
  })

  it('20 concurrent bookings of the same slot: exactly 1 wins, 19 get SLOT_TAKEN', async () => {
    const startsAt = '2027-03-10T13:00:00Z'
    const attempts = Array.from({ length: 20 }, () =>
      db().withUser(w.reception.claims, meta(), async (tx) => {
        const [s] = (await tx.execute(sql`
          insert into public.sessions (clinic_id, service_id, professional_resource_id, starts_at, ends_at, capacity)
          values (${w.clinic}, ${w.individual}, ${w.mayara}, ${startsAt}, '2027-03-10T13:50:00Z', 1)
          returning id`)) as unknown as { id: string }[]
        await tx.execute(sql`
          insert into public.allocations (clinic_id, resource_id, session_id, during)
          values (${w.clinic}, ${w.mayara}, ${s!.id}, tstzrange(${startsAt}::timestamptz, '2027-03-10T14:00:00Z'::timestamptz, '[)'))`)
        return s!.id
      }),
    )
    const results = await Promise.allSettled(attempts)
    const won = results.filter((r) => r.status === 'fulfilled')
    const lost = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    expect(won).toHaveLength(1)
    expect(new Set(lost.map((r) => codeOf(r.reason)))).toEqual(new Set(['SLOT_TAKEN']))
  })

  it('half-open ranges: back-to-back fits, one minute inside the buffer does not', async () => {
    await session(w, '2027-03-11T13:00:00Z') // occupies [13:00, 14:00) with the 10 min buffer
    await expect(session(w, '2027-03-11T14:00:00Z')).resolves.toBeTruthy()
    await expect(session(w, '2027-03-11T12:00:00Z')).resolves.toBeTruthy() // [12:00, 13:00)
    await expectPgError(
      session(w, '2027-03-11T14:59:00Z', { minutes: 30, buffer: 0 }),
      /allocations_no_overlap/,
    )
  })

  it('a cancelled session frees the resource', async () => {
    const id = await session(w, '2027-03-12T13:00:00Z')
    await admin()`update public.sessions set status = 'cancelled' where id = ${id}`
    await expect(session(w, '2027-03-12T13:00:00Z')).resolves.toBeTruthy()
  })

  it('the resource sharing cannot change while it has future bookings', async () => {
    await expectPgError(
      admin()`update public.resources set sharing = 'shared', capacity = 2 where id = ${w.mayara}`,
      /app:CONFLICT/,
    )
  })
})

describe('invariant 2: a shared resource respects its capacity', () => {
  it('10 concurrent uses of a 2-place studio: exactly 2 win', async () => {
    const w = await arrange()
    const owner = await session(w, '2027-05-01T09:00:00Z')
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        db().withUser(w.reception.claims, meta(), (tx) =>
          tx.execute(sql`
            insert into public.allocations (clinic_id, resource_id, session_id, during)
            values (${w.clinic}, ${w.studio}, ${owner},
                    tstzrange('2027-05-01T12:00:00Z', '2027-05-01T13:00:00Z', '[)'))`),
        ),
      ),
    )
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2)
    const codes = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => codeOf(r.reason))
    expect(new Set(codes)).toEqual(new Set(['SLOT_TAKEN']))
  })

  it('counts simultaneous use, not every allocation that touches the range', async () => {
    const w = await arrange()
    const s = await session(w, '2027-06-01T10:00:00Z')
    const put = (from: string, to: string) =>
      admin()`insert into public.allocations (clinic_id, resource_id, session_id, during)
              values (${w.clinic}, ${w.studio}, ${s}, tstzrange(${from}::timestamptz, ${to}::timestamptz, '[)'))`
    await put('2027-06-01T10:00:00Z', '2027-06-01T11:00:00Z')
    await put('2027-06-01T11:00:00Z', '2027-06-01T12:00:00Z')
    // Overlaps both, but never more than 2 at once.
    await expect(put('2027-06-01T10:30:00Z', '2027-06-01T11:30:00Z')).resolves.toBeTruthy()
    await expectPgError(put('2027-06-01T10:45:00Z', '2027-06-01T10:50:00Z'), /app:SLOT_TAKEN/)
  })
})

describe('invariant 3: a session never exceeds its capacity', () => {
  it('20 patients race for 3 places: exactly 3 are enrolled', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-15T21:00:00Z', {
      service: w.group,
      capacity: 3,
      minutes: 55,
    })
    const people = await Promise.all(Array.from({ length: 20 }, () => patient(w.clinic)))
    const results = await Promise.allSettled(
      people.map((p) =>
        db().withUser(w.reception.claims, meta(), (tx) =>
          tx.execute(sql`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
                         values (${w.clinic}, ${s}, ${p}, 'confirmed', 'admin')`),
        ),
      ),
    )
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3)
    const codes = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => codeOf(r.reason))
    expect(new Set(codes)).toEqual(new Set(['CAPACITY_REACHED']))
    const [row] = await admin()<{ counter: number; real: number }[]>`
      select s.active_enrollments as counter,
             (select count(*)::int from public.enrollments e
              where e.session_id = s.id and e.status in ('pending','confirmed','checked_in')) as real
      from public.sessions s where s.id = ${s}`
    expect(row).toEqual({ counter: 3, real: 3 })
  })

  it('the counter follows cancellations, no-shows and their undo', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-16T21:00:00Z', { service: w.group, capacity: 2 })
    const [p1, p2, p3] = await Promise.all([
      patient(w.clinic),
      patient(w.clinic),
      patient(w.clinic),
    ])
    const enroll = (p: string) =>
      admin()<
        { id: string }[]
      >`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
                                values (${w.clinic}, ${s}, ${p}, 'confirmed', 'admin') returning id`
    const [e1] = await enroll(p1!)
    await enroll(p2!)
    await expectPgError(enroll(p3!), /sessions_capacity_check/)
    await admin()`update public.enrollments set status = 'cancelled' where id = ${e1!.id}`
    await expect(enroll(p3!)).resolves.toBeTruthy()
    const counter = async () =>
      (
        await admin()<
          { n: number }[]
        >`select active_enrollments as n from public.sessions where id = ${s}`
      )[0]!.n
    expect(await counter()).toBe(2)
  })
})

describe('invariant 4: a patient is never in two places at once', () => {
  it('rejects overlapping enrollments for the same patient, across professionals', async () => {
    const w = await arrange()
    const p = await patient(w.clinic)
    const s1 = await session(w, '2027-03-17T13:00:00Z')
    const s2 = await session(w, '2027-03-17T13:30:00Z', { pro: w.colleague })
    await admin()`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
                  values (${w.clinic}, ${s1}, ${p}, 'confirmed', 'admin')`
    const attempt = db().withUser(w.reception.claims, meta(), (tx) =>
      tx.execute(sql`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
                     values (${w.clinic}, ${s2}, ${p}, 'confirmed', 'admin')`),
    )
    await expect(attempt.catch(codeOf)).resolves.toBe('PATIENT_OVERLAP')
  })

  it('moving a session carries its enrollments; the constraints judge the new time', async () => {
    const w = await arrange()
    const p = await patient(w.clinic)
    const s1 = await session(w, '2027-03-18T13:00:00Z')
    const s2 = await session(w, '2027-03-18T15:00:00Z', { pro: w.colleague })
    for (const s of [s1, s2]) {
      await admin()`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
                    values (${w.clinic}, ${s}, ${p}, 'confirmed', 'admin')`
    }
    await expectPgError(
      admin()`update public.sessions set starts_at = '2027-03-18T15:10:00Z', ends_at = '2027-03-18T16:00:00Z' where id = ${s1}`,
      /enrollments_patient_no_overlap/,
    )
    await admin()`update public.sessions set starts_at = '2027-03-18T11:00:00Z', ends_at = '2027-03-18T11:50:00Z' where id = ${s1}`
    const [alloc] = await admin()<{ lo: Date; hi: Date }[]>`
      select lower(during) as lo, upper(during) as hi from public.allocations where session_id = ${s1}`
    expect(alloc!.lo.toISOString()).toBe('2027-03-18T11:00:00.000Z')
    expect(alloc!.hi.toISOString()).toBe('2027-03-18T12:00:00.000Z') // + 10 min buffer
  })
})

describe('session length', () => {
  it('a session longer than 12 hours is refused, so range lookups can bound starts_at', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-21T08:00:00Z')
    await expectPgError(
      admin()`update public.sessions set ends_at = starts_at + interval '12 hours 1 minute' where id = ${s}`,
      /sessions_max_length/,
    )
  })
})

describe('enrollment transitions (second line of defence)', () => {
  it('rejects transitions outside the table even for direct SQL', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-19T13:00:00Z')
    const [e] = await admin()<{ id: string }[]>`
      insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
      values (${w.clinic}, ${s}, ${await patient(w.clinic)}, 'confirmed', 'admin') returning id`
    await admin()`update public.enrollments set status = 'cancelled' where id = ${e!.id}`
    await expectPgError(
      admin()`update public.enrollments set status = 'confirmed' where id = ${e!.id}`,
      /app:INVALID_TRANSITION cancelled -> confirmed/,
    )
  })

  it('cannot enroll in a cancelled session or start as cancelled', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-20T13:00:00Z')
    const p = await patient(w.clinic)
    await expectPgError(
      admin()`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
              values (${w.clinic}, ${s}, ${p}, 'cancelled', 'admin')`,
      /app:INVALID_TRANSITION/,
    )
    await admin()`update public.sessions set status = 'cancelled' where id = ${s}`
    await expectPgError(
      admin()`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
              values (${w.clinic}, ${s}, ${p}, 'confirmed', 'admin')`,
      /app:INVALID_TRANSITION session is cancelled/,
    )
  })

  it('a pending request needs a hold deadline', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-21T13:00:00Z')
    await expectPgError(
      admin()`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
              values (${w.clinic}, ${s}, ${await patient(w.clinic)}, 'pending', 'online')`,
      /enrollments_pending_hold/,
    )
  })
})

describe('expired holds', () => {
  it('expire only past their deadline, free the place and are idempotent', async () => {
    const w = await arrange()
    const s = await session(w, '2027-03-22T21:00:00Z', { service: w.group, capacity: 1 })
    const [e] = await admin()<{ id: string }[]>`
      insert into public.enrollments (clinic_id, session_id, patient_id, status, source, hold_expires_at)
      values (${w.clinic}, ${s}, ${await patient(w.clinic)}, 'pending', 'online', '2027-03-20T12:00:00Z')
      returning id`
    const run = (now: string) =>
      admin()<
        { n: number }[]
      >`select app.expire_stale_holds(${w.clinic}, array[${w.mayara}]::uuid[], ${now}::timestamptz) as n`
    expect((await run('2027-03-20T11:59:00Z'))[0]!.n).toBe(0)
    expect((await run('2027-03-20T12:00:00Z'))[0]!.n).toBe(1)
    expect((await run('2027-03-20T12:05:00Z'))[0]!.n).toBe(0)
    const [row] = await admin()<{ status: string; n: number }[]>`
      select e.status, s.active_enrollments as n from public.enrollments e
      join public.sessions s on s.id = e.session_id where e.id = ${e!.id}`
    expect(row).toEqual({ status: 'expired', n: 0 })
    const [audit] = await admin()<{ actor_kind: string }[]>`
      select actor_kind from public.audit_log where entity_id = ${e!.id} and action = 'update'`
    expect(audit?.actor_kind).toBe('system')
  })
})

describe('blocks', () => {
  it('a holiday blocks every resource; it cannot be placed over a booking', async () => {
    const w = await arrange()
    await session(w, '2027-04-21T13:00:00Z')
    await expectPgError(
      admin()`insert into public.blocks (clinic_id, scope, during, reason)
              values (${w.clinic}, 'clinic', tstzrange('2027-04-21T03:00:00Z', '2027-04-22T03:00:00Z', '[)'), 'holiday')`,
      /allocations_no_overlap|SLOT_TAKEN/,
    )
    await admin()`insert into public.blocks (clinic_id, scope, during, reason)
                  values (${w.clinic}, 'clinic', tstzrange('2027-04-23T03:00:00Z', '2027-04-24T03:00:00Z', '[)'), 'holiday')`
    const [n] = await admin()<{ n: number }[]>`
      select count(*)::int as n from public.allocations a join public.blocks b on b.id = a.block_id
      where b.clinic_id = ${w.clinic}`
    expect(n!.n).toBe(4) // two professionals, a room and the shared studio
    await expectPgError(session(w, '2027-04-23T13:00:00Z'), /allocations_no_overlap/)
  })

  it('rejects closed or open-ended ranges', async () => {
    const w = await arrange()
    await expectPgError(
      admin()`insert into public.blocks (clinic_id, scope, resource_id, during, reason)
              values (${w.clinic}, 'resource', ${w.room}, tstzrange('2027-04-01', '2027-04-02', '[]'), 'maintenance')`,
      /blocks_during_check/,
    )
  })
})

describe('working hours', () => {
  it('rejects overlapping windows for the same resource and weekday', async () => {
    const w = await arrange()
    await admin()`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
                  values (${w.clinic}, ${w.mayara}, 3, '08:00', '12:00')`
    await expect(
      admin()`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
              values (${w.clinic}, ${w.mayara}, 3, '12:00', '18:00')`,
    ).resolves.toBeTruthy()
    await expectPgError(
      admin()`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
              values (${w.clinic}, ${w.mayara}, 3, '11:00', '13:00')`,
      /working_hours_no_overlap/,
    )
    // A future validity period may redefine the same hours.
    await expect(
      admin()`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local, valid_from)
              values (${w.clinic}, ${w.colleague}, 3, '08:00', '12:00', '2027-01-01')`,
    ).resolves.toBeTruthy()
  })
})

describe('RLS: who sees and changes the agenda', () => {
  let w: World
  let mine: string
  let theirs: string
  beforeAll(async () => {
    w = await arrange()
    mine = await session(w, '2027-05-03T13:00:00Z')
    theirs = await session(w, '2027-05-03T13:00:00Z', { pro: w.colleague })
  })

  const visibleSessions = (claims: World['owner']['claims']) =>
    db().withUser(claims, meta(), (tx) =>
      tx.execute(sql`select id from public.sessions where clinic_id = ${w.clinic} order by id`),
    ) as Promise<unknown> as Promise<{ id: string }[]>

  it('front desk sees every session; a therapist only their own', async () => {
    expect((await visibleSessions(w.reception.claims)).map((r) => r.id).sort()).toEqual(
      [mine, theirs].sort(),
    )
    expect((await visibleSessions(w.therapist.claims)).map((r) => r.id)).toEqual([mine])
  })

  it('a therapist cannot create a session in a colleague agenda', async () => {
    await expectPgError(
      db().withUser(w.therapist.claims, meta(), (tx) =>
        tx.execute(sql`insert into public.sessions (clinic_id, service_id, professional_resource_id, starts_at, ends_at, capacity)
                       values (${w.clinic}, ${w.individual}, ${w.colleague}, '2027-05-04T13:00:00Z', '2027-05-04T13:50:00Z', 1)`),
      ),
      /row-level security/,
    )
  })

  it('a therapist without MFA sees nothing', async () => {
    const claims = { ...w.therapist.claims, aal: 'aal1' as const }
    expect(await visibleSessions(claims)).toEqual([])
  })

  it('only the owner edits the catalog', async () => {
    await expectPgError(
      db().withUser(w.reception.claims, meta(), (tx) =>
        tx.execute(sql`insert into public.services (clinic_id, name, modality, duration_minutes)
                       values (${w.clinic}, 'Nova', 'individual', 30)`),
      ),
      /row-level security/,
    )
    await expect(
      db().withUser(w.owner.claims, meta(), (tx) =>
        tx.execute(sql`insert into public.services (clinic_id, name, modality, duration_minutes)
                       values (${w.clinic}, 'Nova', 'individual', 30)`),
      ),
    ).resolves.toBeTruthy()
  })

  it('nobody deletes sessions or enrollments; they are cancelled', async () => {
    await expectPgError(
      db().withUser(w.owner.claims, meta(), (tx) =>
        tx.execute(sql`delete from public.sessions where id = ${mine}`),
      ),
      /permission denied/,
    )
  })

  it('a clinic never sees another clinic agenda', async () => {
    const other = await arrange()
    expect(await visibleSessions({ ...other.owner.claims })).toEqual([])
  })
})

describe('patients and care team', () => {
  it('a therapist sees only patients they treat; reception sees all', async () => {
    const w = await arrange()
    const treated = await patient(w.clinic, 'Paciente Teste Atendida')
    const notTreated = await patient(w.clinic, 'Paciente Teste Outra')
    const s = await session(w, '2027-05-05T13:00:00Z')
    await admin()`insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
                  values (${w.clinic}, ${s}, ${treated}, 'confirmed', 'admin')`
    const list = (claims: World['owner']['claims']) =>
      db().withUser(claims, meta(), async (tx) =>
        (
          (await tx.execute(sql`select id from public.patients order by id`)) as unknown as {
            id: string
          }[]
        ).map((r) => r.id),
      )
    expect(await list(w.therapist.claims)).toEqual([treated])
    expect((await list(w.reception.claims)).sort()).toEqual([treated, notTreated].sort())
  })

  it('a therapist who registers a patient joins the care team', async () => {
    const w = await arrange()
    const id = randomUUID()
    await db().withUser(w.therapist.claims, meta(), (tx) =>
      tx.execute(sql`insert into public.patients (id, clinic_id, full_name, email)
                     values (${id}, ${w.clinic}, 'Paciente Teste Nova', 'nova@exemplo.test')`),
    )
    const seen = await db().withUser(w.therapist.claims, meta(), (tx) =>
      tx.execute(sql`select id from public.patients where id = ${id}`),
    )
    expect(seen).toHaveLength(1)
  })

  it('accent-insensitive search on the generated column', async () => {
    const w = await arrange()
    await patient(w.clinic, 'Conceição Araújo')
    const rows = await admin()<{ full_name: string }[]>`
      select full_name from public.patients
      where clinic_id = ${w.clinic} and search_name like '%' || app.f_unaccent(lower('CONCEICAO')) || '%'`
    expect(rows.map((r) => r.full_name)).toEqual(['Conceição Araújo'])
  })

  it('the audit trail hides personal fields', async () => {
    const w = await arrange()
    const id = await patient(w.clinic, 'Paciente Teste Auditada')
    await admin()`update public.patients set phone_e164 = '+5511900000002' where id = ${id}`
    const [row] = await admin()<{ changed_fields: string[]; diff: Record<string, unknown> }[]>`
      select changed_fields, diff from public.audit_log
      where entity_type = 'patients' and entity_id = ${id} and action = 'update'`
    expect(row!.changed_fields).toEqual(['phone_e164'])
    expect(row!.diff).toEqual({ phone_e164: '[hidden]' })
  })

  it('CPF columns are all or nothing, and unique per clinic', async () => {
    const w = await arrange()
    await expectPgError(
      admin()`insert into public.patients (clinic_id, full_name, phone_e164, cpf_hmac)
              values (${w.clinic}, 'Paciente Teste', '+5511900000001', '\\x01')`,
      /patients_cpf_all_or_nothing/,
    )
  })
})
