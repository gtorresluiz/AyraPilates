/**
 * Fills a demo clinic (staging) so the pilot opens with a living agenda.
 * Everything comes from the provisional defaults in docs/content-gaps.md;
 * every person is obviously fictional ("Paciente Teste 0001", @exemplo.test).
 *
 *   pnpm demo:seed --env-file=.env.staging.local   (after owner:create)
 *
 * Refuses to run in production, and refuses a clinic that already has
 * services, so it never mixes with real data or runs twice.
 */
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { z } from 'zod'
import { CLINIC } from '@/content/clinic'
import {
  agendaUnitOfWork,
  bookIndividual,
  createSeries,
  addSeriesMember,
} from '@/modules/scheduling'
import { createUserScopedDb } from '@/shared/db/factory'
import { addDays, localDateOf, weekdayOf, zonedToInstant, type LocalTime } from '@/shared/time'

const env = z
  .object({
    APP_ENV: z.enum(['local', 'test', 'preview']),
    DATABASE_URL: z.url(),
    DATABASE_SERVICE_URL: z.url(),
    DEFAULT_CLINIC_SLUG: z.string().regex(/^[a-z0-9-]{2,60}$/),
  })
  .safeParse(process.env)

if (!env.success) {
  console.error('Recusado: variáveis ausentes, ou APP_ENV de produção (valores não são exibidos).')
  for (const i of env.error.issues) console.error(`  ${i.path.join('.')}: ${i.message}`)
  process.exit(1)
}
const e = env.data
const TZ = 'America/Sao_Paulo'
const sql = postgres(e.DATABASE_SERVICE_URL, { max: 1, prepare: false, onnotice: () => {} })

async function main() {
  const [clinic] = await sql<{ id: string; owner: string | null; services: number }[]>`
    select c.id,
           (select m.user_id from public.memberships m
             where m.clinic_id = c.id and m.role = 'owner' and m.revoked_at is null limit 1) as owner,
           (select count(*)::int from public.services s where s.clinic_id = c.id) as services
    from public.clinics c where c.slug = ${e.DEFAULT_CLINIC_SLUG}`
  if (!clinic?.owner)
    throw new Error('Clínica ou responsável não encontrados: rode pnpm owner:create antes.')
  if (clinic.services > 0)
    throw new Error('A clínica já tem serviços: o seed de demonstração não roda de novo.')
  const cid = clinic.id

  // Catalog (G-O1 to G-O4, G-P1 to G-P4): one professional, one room, one of each device.
  const ids = await sql.begin(async (tx) => {
    const one = async <T extends Record<string, unknown>>(q: Promise<T[]>) => (await q)[0]!
    const pro = await one(tx<{ id: string }[]>`
      insert into public.resources (clinic_id, kind, name, user_id)
      values (${cid}, 'professional', ${CLINIC.professional.name}, ${clinic.owner}) returning id`)
    const room = await one(tx<{ id: string }[]>`
      insert into public.resources (clinic_id, kind, name) values (${cid}, 'room', 'Estúdio') returning id`)
    for (const name of ['Cadillac', 'Reformer', 'Chair', 'Ladder Barrel', 'Espaldar']) {
      const type = await one(tx<{ id: string }[]>`
        insert into public.equipment_types (clinic_id, name) values (${cid}, ${name}) returning id`)
      await tx`insert into public.resources (clinic_id, kind, name, equipment_type_id)
               values (${cid}, 'equipment', ${name}, ${type.id})`
    }
    // G-O2: Monday to Friday 07-20, Saturday 08-12 (0 = Sunday).
    const all = await tx<{ id: string }[]>`select id from public.resources where clinic_id = ${cid}`
    for (const r of all) {
      for (const d of [1, 2, 3, 4, 5]) {
        await tx`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
                 values (${cid}, ${r.id}, ${d}, '07:00', '20:00')`
      }
      await tx`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
               values (${cid}, ${r.id}, 6, '08:00', '12:00')`
    }
    const service = async (
      name: string,
      modality: 'individual' | 'group',
      minutes: number,
      extra: { capacity?: number; online?: boolean; color: string; bufferAfter?: number },
    ) => {
      const s = await one(tx<{ id: string }[]>`
        insert into public.services
          (clinic_id, name, modality, duration_minutes, buffer_after_minutes, capacity,
           online_booking, confirmation, hold_minutes, color)
        values (${cid}, ${name}, ${modality}, ${minutes}, ${extra.bufferAfter ?? 0},
                ${extra.capacity ?? 1}, ${extra.online ?? false}, 'manual', 720, ${extra.color})
        returning id`)
      // The room for the whole session. Devices per student wait for G-O4.
      await tx`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, resource_id)
               values (${cid}, ${s.id}, 'session', 'room', ${room.id})`
      return s.id
    }
    return {
      pro: pro.id,
      evaluation: await service('Avaliação', 'individual', 60, { online: true, color: '#7a4a2c' }),
      physio: await service('Fisioterapia', 'individual', 50, {
        color: '#95623f',
        bufferAfter: 10,
      }),
      pilates: await service('Pilates', 'group', 50, {
        capacity: 3,
        color: '#3b5468',
        bufferAfter: 10,
      }),
    }
  })

  const patients: string[] = []
  for (let i = 1; i <= 12; i++) {
    const n = String(i).padStart(4, '0')
    const [p] = await sql<{ id: string }[]>`
      insert into public.patients (clinic_id, full_name, phone_e164, email)
      values (${cid}, ${'Paciente Teste ' + n}, ${'+5511900000' + n.slice(1)},
              ${'paciente' + n + '@exemplo.test'})
      returning id`
    patients.push(p!.id)
  }

  // Bookings through the real use cases, so every invariant applies.
  const db = createUserScopedDb(e.DATABASE_URL, { max: 2 })
  const uow = agendaUnitOfWork({
    db,
    claims: { sub: clinic.owner, role: 'authenticated', clinic_id: cid, aal: 'aal2' },
    correlationId: randomUUID(),
  })
  const now = new Date()
  const actor = { kind: 'staff' as const, now }
  const today = localDateOf(now, TZ)

  // Two fixed classes; members fill most places.
  const classes: [number[], LocalTime, number[]][] = [
    [[1, 3, 5], '08:00', [0, 1, 2]],
    [[2, 4], '18:00', [3, 4]],
  ]
  for (const [weekdays, start, members] of classes) {
    const s = await createSeries(uow, actor, {
      serviceId: ids.pilates,
      professionalId: ids.pro,
      weekdays,
      startLocal: start,
      startsOn: today,
      endsOn: null,
      capacity: 3,
    })
    if (!s.ok) throw new Error(`turma: ${s.error.code}`)
    for (const m of members) {
      const r = await addSeriesMember(uow, actor, {
        seriesId: s.value.seriesId,
        patientId: patients[m]!,
        fromDate: today,
      })
      if (!r.ok) throw new Error(`aluno fixo: ${r.error.code}`)
    }
  }

  // Physiotherapy over the next two weeks; a time already taken is skipped.
  const times: LocalTime[] = ['09:00', '10:00', '14:00', '15:00', '16:00']
  let booked = 0
  for (let d = 0; d < 14; d++) {
    const date = addDays(today, d)
    const wd = weekdayOf(date)
    if (wd === 0 || wd === 6) continue
    for (const [k, t] of times.entries()) {
      if ((d + k) % 2) continue
      const startsAt = zonedToInstant(date, t, TZ)
      if (startsAt.getTime() < now.getTime() + 3600_000) continue
      const r = await bookIndividual(uow, actor, {
        serviceId: ids.physio,
        professionalId: ids.pro,
        startsAt,
        patientId: patients[5 + ((d + k) % 7)]!,
      })
      if (r.ok) booked++
    }
  }
  await db.close()
  console.log(
    `Demonstração pronta: 3 serviços, 12 pacientes fictícios, 2 turmas fixas, ${booked} atendimentos.`,
  )
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'Falhou.')
    process.exitCode = 1
  })
  .finally(() => sql.end())
