/**
 * Volume check for the agenda indexes (docs/plan.md, Phase 3). Starts its own
 * embedded PostgreSQL (never a remote database), applies the migrations,
 * loads five years of fictitious data (about 2,000 patients and 60,000
 * sessions with allocations and enrollments, through the real triggers and
 * constraints) and prints EXPLAIN (ANALYZE, BUFFERS) of the hot queries, run
 * under RLS as the real roles. Usage: pnpm db:volume
 */
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Sql } from 'postgres'
import { applyMigrations, connect } from '../tests/setup/db'

const YEARS = 5
const PROFESSIONALS = 4
const SLOTS_PER_DAY = 9 // 50 min sessions from 08:00, each pro, Monday to Saturday
const PATIENTS = 2000
const OUT = process.argv[2]

const FIRST = [
  'Ana',
  'Bruno',
  'Carla',
  'Diego',
  'Elisa',
  'Fábio',
  'Gabriela',
  'Heitor',
  'Íris',
  'João',
  'Larissa',
  'Marcos',
  'Natália',
  'Otávio',
  'Paula',
  'Rafael',
  'Sofia',
  'Tiago',
  'Vera',
  'Yuri',
]
const LAST = [
  'Almeida',
  'Barbosa',
  'Cardoso',
  'Dias',
  'Esteves',
  'Ferraz',
  'Gomes',
  'Hora',
  'Lima',
  'Moraes',
  'Nunes',
  'Oliveira',
  'Pires',
  'Queiroz',
  'Rocha',
  'Silva',
  'Teixeira',
  'Vieira',
]

async function seed(sql: Sql) {
  const [c] = await sql<{ id: string }[]>`
    insert into public.clinics (slug, name) values ('volume', 'Volume') returning id`
  const clinic = c!.id
  await sql`insert into public.clinic_settings (clinic_id) values (${clinic})`
  const therapist = randomUUID()
  const reception = randomUUID()
  for (const [id, role] of [
    [therapist, 'therapist'],
    [reception, 'receptionist'],
  ] as const) {
    await sql`insert into auth.users (id, email) values (${id}, ${role + '@volume.test'})`
    await sql`insert into public.memberships (clinic_id, user_id, role) values (${clinic}, ${id}, ${role})`
  }
  const pros = await sql<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name, user_id)
    select ${clinic}, 'professional', 'Profissional ' || g, case when g = 1 then ${therapist}::uuid end
    from generate_series(1, ${PROFESSIONALS}) g returning id`
  const rooms = await sql<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name)
    select ${clinic}, 'room', 'Sala ' || g from generate_series(1, ${PROFESSIONALS}) g returning id`
  const [svc] = await sql<{ id: string }[]>`
    insert into public.services (clinic_id, name, modality, duration_minutes, online_booking)
    values (${clinic}, 'Fisioterapia', 'individual', 50, true) returning id`
  await sql`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind)
            values (${clinic}, ${svc!.id}, 'session', 'room')`
  for (const p of pros) {
    await sql`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
              select ${clinic}, ${p.id}, d, '08:00', '18:00' from generate_series(1, 6) d`
  }
  await sql`
    insert into public.patients (clinic_id, full_name, phone_e164, birth_date, origin)
    select ${clinic},
           (${FIRST}::text[])[1 + g % ${FIRST.length}] || ' ' || (${LAST}::text[])[1 + (g / 7) % ${LAST.length}]
             || ' ' || (${LAST}::text[])[1 + (g / 3) % ${LAST.length}],
           '+55119' || lpad(g::text, 8, '0'), date '1950-01-01' + (g * 7 % 20000), 'outro'
    from generate_series(1, ${PATIENTS}) g`

  // Sessions: pro p, room p, slot k of each Monday–Saturday over five years, ending today + 60 days.
  console.time('sessions')
  await sql.unsafe(`
    insert into public.sessions (clinic_id, service_id, professional_resource_id, starts_at, ends_at, capacity, status)
    select '${clinic}', '${svc!.id}', p.id,
           ((d + time '08:00' + k * interval '1 hour') at time zone 'America/Sao_Paulo'),
           ((d + time '08:50' + k * interval '1 hour') at time zone 'America/Sao_Paulo'),
           1, 'scheduled'
    from generate_series(current_date - interval '${YEARS} years', current_date + interval '60 days', interval '1 day') d,
         generate_series(0, ${SLOTS_PER_DAY - 1}) k,
         (select id, row_number() over (order by name) as n from public.resources
          where clinic_id = '${clinic}' and kind = 'professional') p
    where extract(dow from d) between 1 and 6`)
  console.timeEnd('sessions')
  console.time('allocations')
  await sql.unsafe(`
    insert into public.allocations (clinic_id, resource_id, session_id, during)
    select s.clinic_id, x.resource_id, s.id, s.during
    from public.sessions s
    join lateral (
      select s.professional_resource_id as resource_id
      union all
      select r.id from public.resources r
      where r.clinic_id = s.clinic_id and r.kind = 'room'
        and r.name = replace((select name from public.resources where id = s.professional_resource_id), 'Profissional', 'Sala')
    ) x on true
    where s.clinic_id = '${clinic}'`)
  console.timeEnd('allocations')
  // One patient per session; at the same hour each pro has a different patient.
  console.time('enrollments')
  await sql.unsafe(`
    with numbered as (
      select s.id, s.starts_at, row_number() over (order by s.starts_at, s.professional_resource_id) as n
      from public.sessions s where s.clinic_id = '${clinic}'
    ), pats as (
      select id, row_number() over (order by id) as n from public.patients where clinic_id = '${clinic}'
    )
    insert into public.enrollments (clinic_id, session_id, patient_id, status, source)
    select '${clinic}', nb.id, pa.id,
           case when nb.starts_at < now() then 'confirmed' else 'confirmed' end, 'admin'
    from numbered nb join pats pa on pa.n = 1 + (nb.n % ${PATIENTS})`)
  // Past sessions: completed through the allowed path (checked_in -> completed).
  await sql.unsafe(`
    update public.enrollments e set status = 'checked_in'
    from public.sessions s where s.id = e.session_id and s.ends_at < now() and s.clinic_id = '${clinic}'`)
  await sql.unsafe(`
    update public.enrollments e set status = 'completed'
    from public.sessions s where s.id = e.session_id and s.ends_at < now() and s.clinic_id = '${clinic}'`)
  console.timeEnd('enrollments')
  await sql`analyze`
  const [counts] = await sql<{ s: number; a: number; e: number; p: number; l: number }[]>`
    select (select count(*) from public.sessions)::int as s, (select count(*) from public.allocations)::int as a,
           (select count(*) from public.enrollments)::int as e, (select count(*) from public.patients)::int as p,
           (select count(*) from public.audit_log)::int as l`
  return {
    clinic,
    therapist,
    reception,
    room: rooms[0]!.id,
    pro: pros[0]!.id,
    service: svc!.id,
    counts: counts!,
  }
}

type Ctx = Awaited<ReturnType<typeof seed>>

async function explain(
  sql: Sql,
  ctx: Ctx,
  title: string,
  role: 'reception' | 'therapist' | 'anon',
  query: string,
) {
  const claims =
    role === 'anon'
      ? null
      : JSON.stringify({
          sub: ctx[role],
          role: 'authenticated',
          clinic_id: ctx.clinic,
          aal: 'aal2',
        })
  const plan = await sql.begin(async (tx) => {
    if (claims) {
      await tx`select set_config('request.jwt.claims', ${claims}, true)`
      await tx.unsafe('set local role authenticated')
    } else {
      await tx.unsafe('set local role anon')
    }
    return tx.unsafe<{ 'QUERY PLAN': string }[]>(`explain (analyze, buffers, format text) ${query}`)
  })
  const lines = plan.map((r) => r['QUERY PLAN'])
  const time = lines.find((l) => l.startsWith('Execution Time'))
  return { title, role, time, lines }
}

async function main() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ayra-volume-'))
  const port = 57000 + Math.floor(Math.random() * 2000)
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  })
  await pg.initialise()
  await pg.start()
  await pg.createDatabase('volume')
  const sql = connect(`postgres://postgres:postgres@127.0.0.1:${port}/volume`, 2)
  try {
    await applyMigrations(sql, { shim: true })
    const ctx = await seed(sql)
    const week = `now() + interval '7 days'`
    const queries: [string, 'reception' | 'therapist' | 'anon', string][] = [
      [
        'Agenda da semana (recepção, todas as profissionais)',
        'reception',
        `select s.id, s.starts_at, sv.name, pr.name,
                (select json_agg(p.full_name) from public.enrollments e join public.patients p on p.id = e.patient_id where e.session_id = s.id)
         from public.sessions s join public.services sv on sv.id = s.service_id join public.resources pr on pr.id = s.professional_resource_id
         where s.starts_at < ${week} and s.starts_at > now() - interval '12 hours' and s.ends_at > now() and s.status <> 'cancelled' order by s.starts_at`,
      ],
      [
        'Agenda da semana (fisioterapeuta, só a própria, via RLS)',
        'therapist',
        `select s.id, s.starts_at from public.sessions s
         where s.starts_at < ${week} and s.starts_at > now() - interval '12 hours' and s.ends_at > now() and s.status <> 'cancelled' order by s.starts_at`,
      ],
      [
        'Ocupação de 4 recursos em 5 dias (cálculo de horários livres)',
        'reception',
        `select a.resource_id, lower(a.during), upper(a.during) from public.allocations a
         where a.active and a.resource_id = any (array(select id from public.resources where kind = 'professional'))
           and a.during && tstzrange(now(), now() + interval '5 days', '[)')`,
      ],
      [
        'Busca de paciente por nome (trigrama)',
        'reception',
        `select id, full_name from public.patients
         where deleted_at is null and search_name like '%' || app.f_unaccent(lower('silva oli')) || '%'
         order by full_name limit 25`,
      ],
      [
        'Histórico de um paciente',
        'reception',
        `select e.id, s.starts_at, e.status from public.enrollments e join public.sessions s on s.id = e.session_id
         where e.patient_id = (select id from public.patients order by id limit 1) order by s.starts_at desc limit 50`,
      ],
      [
        'Pedidos aguardando confirmação',
        'reception',
        `select e.id from public.enrollments e where e.status = 'pending' and e.hold_expires_at > now() order by e.hold_expires_at`,
      ],
      [
        'Snapshot público de 16 dias (visitante, função security definer)',
        'anon',
        `select app.public_booking_snapshot('volume', '${ctx.service}', now(), now() + interval '16 days')`,
      ],
    ]
    const results = []
    for (const [t, r, q] of queries) results.push(await explain(sql, ctx, t, r, q))
    const md = [
      `Volume: ${ctx.counts.s} sessões, ${ctx.counts.a} alocações, ${ctx.counts.e} inscrições, ${ctx.counts.p} pacientes, ${ctx.counts.l} linhas de auditoria.`,
      '',
      ...results.flatMap((r) => [
        `### ${r.title} (${r.role}): ${r.time}`,
        '',
        '```',
        ...r.lines,
        '```',
        '',
      ]),
    ].join('\n')
    if (OUT) await writeFile(OUT, md)
    console.log(md)
  } finally {
    await sql.end()
    await pg.stop()
    await rm(dir, { recursive: true, force: true })
  }
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
