import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  bookingTokenHash,
  newBookingToken,
  publicBook,
  publicCancel,
  publicGateway,
  publicManage,
  publicReschedule,
  publicRescheduleSlots,
  publicServices,
  publicSlots,
} from '@/modules/scheduling'
import { requestHash } from '@/shared/db/unit-of-work'
import { addDays, localDateOf, zonedToInstant } from '@/shared/time'
import { admin, closeAll, createClinic, db, pgMessage } from '../helpers/fixtures'

afterAll(closeAll)

const TZ = 'America/Sao_Paulo'
// Real clock: the database functions use now(). Three days ahead keeps clear of the lead time.
const DAY = addDays(localDateOf(new Date(), TZ), 3)
const at = (time: string, date = DAY) => zonedToInstant(date, time, TZ)

async function world() {
  const slug = `pub-${randomUUID().slice(0, 8)}`
  const clinic = await createClinic(slug)
  const a = admin()
  const one = async <T>(q: Promise<T[]>) => (await q)[0]!
  const pro = await one(
    a<{ id: string }[]>`insert into public.resources (clinic_id, kind, name)
                        values (${clinic}, 'professional', 'Profissional A') returning id`,
  )
  for (let d = 0; d <= 6; d++) {
    await a`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
            values (${clinic}, ${pro.id}, ${d}, '08:00', '12:00')`
  }
  const room = await one(
    a<{ id: string }[]>`insert into public.resources (clinic_id, kind, name)
                        values (${clinic}, 'room', 'Sala 1') returning id`,
  )
  const otherRoom = await one(
    a<{ id: string }[]>`insert into public.resources (clinic_id, kind, name)
                        values (${clinic}, 'room', 'Sala 2') returning id`,
  )
  const physio = await one(
    a<{ id: string }[]>`insert into public.services
      (clinic_id, name, modality, duration_minutes, online_booking, confirmation, hold_minutes)
      values (${clinic}, 'Avaliação', 'individual', 50, true, 'manual', 720) returning id`,
  )
  await a`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, resource_id)
          values (${clinic}, ${physio.id}, 'session', 'room', ${room.id})`
  const offline = await one(
    a<{ id: string }[]>`insert into public.services (clinic_id, name, modality, duration_minutes)
                        values (${clinic}, 'Só na recepção', 'individual', 50) returning id`,
  )
  const gw = publicGateway(db(), slug, randomUUID())
  return {
    clinic,
    slug,
    gw,
    pro: pro.id,
    room: room.id,
    otherRoom: otherRoom.id,
    physio: physio.id,
    offline: offline.id,
  }
}

type W = Awaited<ReturnType<typeof world>>
let phoneSeq = 0
const contact = () => {
  phoneSeq++
  return {
    fullName: `Visitante ${phoneSeq}`,
    phoneE164: `+5511987${String(phoneSeq).padStart(6, '0')}`,
    email: null,
  }
}
const keys = (body: unknown = randomUUID()) => {
  const t = newBookingToken()
  return {
    idempotencyKey: randomUUID(),
    requestHash: requestHash(body),
    tokenHash: t.hash,
    token: t.token,
  }
}

describe('public booking', () => {
  let w: W
  beforeAll(async () => {
    w = await world()
  })

  it('lists only active, individual, online services with their professionals', async () => {
    const list = await publicServices(w.gw)
    expect(list.map((s) => s.name)).toEqual(['Avaliação'])
    expect(list[0]!.professionals).toEqual([{ id: w.pro, name: 'Profissional A' }])
  })

  it('books a free slot as a pending request, creating the patient once', async () => {
    const slots = await publicSlots(w.gw, new Date(), { serviceId: w.physio, from: DAY, days: 1 })
    expect(slots.ok && slots.value.slots.length).toBeGreaterThan(0)
    expect(slots.ok && slots.value.timeZone).toBe(TZ)
    const who = contact()
    const k = keys()
    const r = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('08:00'),
      ...who,
      ...k,
    })
    expect(r.ok && r.value.status).toBe('pending')
    expect(r.ok && r.value.holdExpiresAt).toBeTruthy()

    const after = await publicSlots(w.gw, new Date(), { serviceId: w.physio, from: DAY, days: 1 })
    expect(
      after.ok && after.value.slots.some((s) => s.startsAt.getTime() === at('08:00').getTime()),
    ).toBe(false)
    const [p] = await admin()<{ n: number; origin: string }[]>`
      select count(*)::int as n, min(origin) as origin from public.patients
      where clinic_id = ${w.clinic} and phone_e164 = ${who.phoneE164}`
    expect(p).toEqual({ n: 1, origin: 'site' })

    // Same contact again: matched, not duplicated; the answer has the same shape.
    const again = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('10:00'),
      ...who,
      fullName: 'Outro Nome',
      ...keys(),
    })
    expect(again.ok && Object.keys(again.value).sort()).toEqual(r.ok && Object.keys(r.value).sort())
    const [n] = await admin()<{ n: number; name: string }[]>`
      select count(*)::int as n, min(full_name) as name from public.patients
      where clinic_id = ${w.clinic} and phone_e164 = ${who.phoneE164}`
    expect(n).toEqual({ n: 1, name: who.fullName })

    // A third pending request from the same contact is refused.
    const third = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('11:00'),
      ...who,
      ...keys(),
    })
    expect(!third.ok && third.error).toEqual({
      code: 'VALIDATION',
      details: { reason: 'too_many_pending' },
    })
  })

  it('replays the same key and body; refuses the same key with another body', async () => {
    const who = contact()
    const k = keys('body-a')
    const first = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('09:00', addDays(DAY, 1)),
      ...who,
      ...k,
    })
    expect(first.ok).toBe(true)
    const replay = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('09:00', addDays(DAY, 1)),
      ...who,
      ...k,
    })
    expect(replay.ok && replay.value.replayed).toBe(true)
    const other = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('09:00', addDays(DAY, 1)),
      ...who,
      ...k,
      requestHash: requestHash('body-b'),
    })
    expect(!other.ok && other.error.code).toBe('IDEMPOTENCY_CONFLICT')
  })

  it('20 visitors on one slot: exactly one booking', async () => {
    const date = addDays(DAY, 2)
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        publicBook(w.gw, new Date(), {
          serviceId: w.physio,
          startsAt: at('08:00', date),
          ...contact(),
          ...keys(),
        }),
      ),
    )
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(new Set(results.filter((r) => !r.ok).map((r) => !r.ok && r.error.code))).toEqual(
      new Set(['SLOT_TAKEN']),
    )
  })

  it('the secret link reschedules with the same resources and then cancels', async () => {
    const date = addDays(DAY, 3)
    const k = keys()
    const booked = await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('08:00', date),
      ...contact(),
      ...k,
    })
    expect(booked.ok).toBe(true)
    const hash = bookingTokenHash(k.token)!
    const view = await publicManage(w.gw, new Date(), hash)
    expect(view && { canCancel: view.canCancel, canReschedule: view.canReschedule }).toEqual({
      canCancel: true,
      canReschedule: true,
    })

    const free = await publicRescheduleSlots(w.gw, new Date(), view!, date, 1)
    expect(
      free.ok && free.value.some((s) => s.startsAt.getTime() === at('08:00', date).getTime()),
    ).toBe(false)

    // Someone else takes 10:00; moving there is refused with nearby times.
    await publicBook(w.gw, new Date(), {
      serviceId: w.physio,
      startsAt: at('10:00', date),
      ...contact(),
      ...keys(),
    })
    const taken = await publicReschedule(w.gw, new Date(), hash, at('10:00', date))
    expect(!taken.ok && taken.error.code).toBe('SLOT_TAKEN')
    expect(!taken.ok && (taken.error.details?.suggestions as string[]).length).toBeGreaterThan(0)

    const moved = await publicReschedule(w.gw, new Date(), hash, at('09:00', date))
    expect(moved.ok && new Date(moved.value.startsAt).getTime()).toBe(at('09:00', date).getTime())
    const [alloc] = await admin()<{ lo: Date; room: boolean }[]>`
      select lower(a.during) as lo, bool_or(a.resource_id = ${w.room}) as room
      from public.allocations a
      join public.enrollments e on e.session_id = a.session_id
      where e.reschedule_token_hash = ${hash} and a.active
      group by lower(a.during)`
    expect(alloc).toEqual({ lo: at('09:00', date), room: true })

    expect((await publicCancel(w.gw, hash)).ok).toBe(true)
    // The link stops working after cancelling.
    expect(await publicManage(w.gw, new Date(), hash)).toBeNull()
    expect(await publicManage(w.gw, new Date(), bookingTokenHash('x'.repeat(43))!)).toBeNull()
  })

  it('forged calls cannot leave the rules: hours, resources, window, service', async () => {
    const date = addDays(DAY, 4)
    const call = (startsAt: Date, resources: string[], service = w.physio) =>
      db().withAnon({ correlationId: randomUUID() }, (tx) =>
        tx.execute(sql`select app.public_book_slot(${w.slug}, ${service}::uuid,
          ${startsAt.toISOString()}::timestamptz,
          array[${sql.join(
            resources.map((r) => sql`${r}::uuid`),
            sql`, `,
          )}]::uuid[],
          'Forjado', '+5511900000099', null, ${randomUUID()},
          ${'\\x' + 'ab'.repeat(32)}::bytea, ${'\\x' + newBookingToken().hash.toString('hex')}::bytea)`),
      )
    const reject = async (p: Promise<unknown>, pattern: RegExp) => {
      try {
        await p
      } catch (e) {
        expect(pgMessage(e)).toMatch(pattern)
        return
      }
      throw new Error('expected a refusal')
    }
    await reject(call(at('14:00', date), [w.pro, w.room]), /app:OUTSIDE_WORKING_HOURS/)
    await reject(
      call(at('08:00', date), [w.pro, w.otherRoom]),
      /app:VALIDATION requirement not met/,
    )
    await reject(
      call(at('08:00', date), [w.pro, w.room, w.otherRoom]),
      /app:VALIDATION resource not required/,
    )
    await reject(call(at('08:00', date), [w.room]), /app:VALIDATION exactly one professional/)
    await reject(
      call(new Date(Date.now() + 60_000), [w.pro, w.room]),
      /app:VALIDATION outside booking window/,
    )
    await reject(call(at('08:00', date), [w.pro, w.room], w.offline), /app:NOT_FOUND/)
  })

  it('anon reaches only the public functions, not the helpers or the tables', async () => {
    const tryAnon = (q: ReturnType<typeof sql>) =>
      db().withAnon({ correlationId: randomUUID() }, (tx) => tx.execute(q))
    for (const q of [
      sql`select app.resource_open(gen_random_uuid(), now(), now() + interval '1 hour', 'UTC')`,
      sql`select app.public_check_resources(gen_random_uuid(), gen_random_uuid(), '{}')`,
      sql`select app.expire_stale_holds(null, null, now())`,
      sql`select * from public.patients limit 1`,
    ]) {
      await expect(tryAnon(q)).rejects.toSatisfy((e: unknown) =>
        /permission denied/.test(pgMessage(e)),
      )
    }
  })
})
