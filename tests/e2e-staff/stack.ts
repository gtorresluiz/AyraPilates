/**
 * Local stack for staff E2E (no Docker): embedded PostgreSQL with every
 * migration, a stand-in for the Supabase Auth JWKS endpoint, fictional seed
 * data, then `next start` on the production build.
 *
 * Supabase verifies asymmetric access tokens locally against
 * `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, so serving a test key there
 * and minting tokens with it exercises the real cookie → getClaims →
 * requireStaff → RLS path. The key pair lives only in this process.
 *
 * Run by Playwright (playwright.staff.config.ts) as its web server.
 */
import { spawn } from 'node:child_process'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { applyMigrations, connect } from '../setup/db'

const PORT = Number(process.env.E2E_STAFF_PORT ?? 3124)
const AUTH_URL = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321')
export const STATE_FILE = path.resolve(import.meta.dirname, '../../test-results/staff-state.json')
const TZ = 'America/Sao_Paulo'

type Role = 'owner' | 'receptionist' | 'therapist'

async function startPostgres() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ayra-e2e-pg-'))
  const port = 56000 + Math.floor(Math.random() * 4000)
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
  await pg.createDatabase('ayra_e2e')
  const superUrl = `postgres://postgres:postgres@127.0.0.1:${port}/ayra_e2e`
  const appPassword = randomUUID()
  const sql = connect(superUrl, 1)
  try {
    await applyMigrations(sql, { shim: true })
    await sql.unsafe(`alter role app_user with login password '${appPassword}'`)
  } finally {
    await sql.end()
  }
  const app = new URL(superUrl)
  app.username = 'app_user'
  app.password = appPassword
  return {
    superUrl,
    appUrl: app.toString(),
    stop: async () => {
      await pg.stop()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

/* Auth stand-in ---------------------------------------------------------------- */

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url')

function authStandIn() {
  const kid = randomUUID()
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }

  function mint(claims: Record<string, unknown>) {
    const header = b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid }))
    const body = b64url(JSON.stringify(claims))
    const sig = sign('sha256', Buffer.from(`${header}.${body}`), {
      key: privateKey,
      dsaEncoding: 'ieee-p1363',
    })
    return `${header}.${body}.${b64url(sig)}`
  }

  const server = createServer((req, res) => {
    const url = req.url ?? ''
    if (req.method === 'GET' && url.startsWith('/auth/v1/.well-known/jwks.json')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ keys: [jwk] }))
      return
    }
    if (url.startsWith('/auth/v1/logout')) {
      res.writeHead(204)
      res.end()
      return
    }
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ code: 401, error_code: 'not_supported_in_e2e', msg: 'e2e stand-in' }))
  })
  return { mint, server }
}

/** The cookie @supabase/ssr reads: `sb-<first host label>-auth-token`, base64url JSON. */
function sessionCookie(token: string, user: { id: string; email: string }, exp: number) {
  const session = {
    access_token: token,
    token_type: 'bearer',
    expires_in: exp - Math.floor(Date.now() / 1000),
    expires_at: exp,
    refresh_token: randomUUID(),
    user: {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  }
  return {
    name: `sb-${AUTH_URL.hostname.split('.')[0]}-auth-token`,
    value: `base64-${b64url(JSON.stringify(session))}`,
  }
}

/* Seed (fictional people only) ----------------------------------------------------- */

async function seed(
  superUrl: string,
  appUrl: string,
  mint: (c: Record<string, unknown>) => string,
) {
  const sql = connect(superUrl, 2)
  const [clinic] = await sql<{ id: string }[]>`
    insert into public.clinics (slug, name, timezone)
    values (${process.env.DEFAULT_CLINIC_SLUG ?? 'ayra'}, 'Clínica E2E', ${TZ}) returning id`
  const clinicId = clinic!.id
  await sql`insert into public.clinic_settings (clinic_id) values (${clinicId})`

  const people: Record<Role, { id: string; email: string; name: string }> = {
    owner: { id: randomUUID(), email: 'dona@e2e.test', name: 'Responsável Teste' },
    receptionist: { id: randomUUID(), email: 'recepcao@e2e.test', name: 'Recepção Teste' },
    therapist: { id: randomUUID(), email: 'fisio@e2e.test', name: 'Fisio Teste' },
  }
  for (const [role, p] of Object.entries(people) as [Role, (typeof people)[Role]][]) {
    await sql`insert into auth.users (id, email) values (${p.id}, ${p.email})`
    await sql`insert into public.memberships (clinic_id, user_id, role) values (${clinicId}, ${p.id}, ${role})`
    await sql`insert into public.staff_profiles (clinic_id, user_id, full_name)
              values (${clinicId}, ${p.id}, ${p.name})`
  }

  const [ana] = await sql<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name, user_id)
    values (${clinicId}, 'professional', 'Fisio Teste', ${people.therapist.id}) returning id`
  const [bia] = await sql<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name)
    values (${clinicId}, 'professional', 'Instrutora Teste') returning id`
  const [room] = await sql<{ id: string }[]>`
    insert into public.resources (clinic_id, kind, name) values (${clinicId}, 'room', 'Sala 1') returning id`
  const [reformer] = await sql<{ id: string }[]>`
    insert into public.equipment_types (clinic_id, name) values (${clinicId}, 'Reformer') returning id`
  for (const n of [1, 2, 3]) {
    await sql`insert into public.resources (clinic_id, kind, name, equipment_type_id)
              values (${clinicId}, 'equipment', ${'Reformer ' + n}, ${reformer!.id})`
  }
  const all = await sql<
    { id: string }[]
  >`select id from public.resources where clinic_id = ${clinicId}`
  for (const r of all) {
    for (let d = 0; d <= 6; d++) {
      await sql`insert into public.working_hours (clinic_id, resource_id, weekday, start_local, end_local)
                values (${clinicId}, ${r.id}, ${d}, '07:00', '21:00')`
    }
  }

  const [physio] = await sql<{ id: string }[]>`
    insert into public.services (clinic_id, name, modality, duration_minutes, color)
    values (${clinicId}, 'Fisioterapia', 'individual', 50, '#95623f') returning id`
  await sql`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, resource_id)
            values (${clinicId}, ${physio!.id}, 'session', 'room', ${room!.id})`
  const [pilates] = await sql<{ id: string }[]>`
    insert into public.services (clinic_id, name, modality, duration_minutes, capacity, color)
    values (${clinicId}, 'Pilates em grupo', 'group', 55, 3, '#3b5468') returning id`
  await sql`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, resource_id)
            values (${clinicId}, ${pilates!.id}, 'session', 'room', ${room!.id})`
  await sql`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, equipment_type_id)
            values (${clinicId}, ${pilates!.id}, 'per_enrollment', 'equipment', ${reformer!.id})`

  // Online: an evaluation visitors can request on the site (manual confirmation).
  const [evaluation] = await sql<{ id: string }[]>`
    insert into public.services
      (clinic_id, name, modality, duration_minutes, online_booking, confirmation, hold_minutes)
    values (${clinicId}, 'Avaliação', 'individual', 50, true, 'manual', 720) returning id`
  await sql`insert into public.service_requirements (clinic_id, service_id, scope, resource_kind, resource_id)
            values (${clinicId}, ${evaluation!.id}, 'session', 'room', ${room!.id})`

  const names = [
    'Paciente Exemplo Um',
    'Paciente Exemplo Dois',
    'Paciente Exemplo Três',
    'Paciente Exemplo Quatro',
    'Paciente Exemplo Cinco',
  ]
  const patients: string[] = []
  for (const [i, n] of names.entries()) {
    const [p] = await sql<{ id: string }[]>`
      insert into public.patients (clinic_id, full_name, phone_e164)
      values (${clinicId}, ${n}, ${'+551199990000' + i}) returning id`
    patients.push(p!.id)
  }
  await sql.end()

  // Bookings through the real use cases, as the owner.
  const exp = Math.floor(Date.now() / 1000) + 8 * 3600
  const claimsOf = (role: Role) => ({
    sub: people[role].id,
    role: 'authenticated' as const,
    clinic_id: clinicId,
    aal: 'aal2' as const,
  })
  const { createUserScopedDb } = await import('@/shared/db/factory')
  const { agendaUnitOfWork, bookIndividual, createSeries } = await import('@/modules/scheduling')
  const { addDays, localDateOf, zonedToInstant } = await import('@/shared/time')
  const db = createUserScopedDb(appUrl, { max: 2 })
  const uow = agendaUnitOfWork({ db, claims: claimsOf('owner'), correlationId: randomUUID() })
  const now = new Date()
  const tomorrow = addDays(localDateOf(now, TZ), 1)
  const actor = { kind: 'staff' as const, now }
  for (const [i, t] of (['09:00', '10:00', '14:00'] as const).entries()) {
    const r = await bookIndividual(uow, actor, {
      serviceId: physio!.id,
      professionalId: ana!.id,
      startsAt: zonedToInstant(tomorrow, t, TZ),
      patientId: patients[i]!,
    })
    if (!r.ok) throw new Error(`seed booking failed: ${r.error.code}`)
  }
  const series = await createSeries(uow, actor, {
    serviceId: pilates!.id,
    professionalId: bia!.id,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startLocal: '18:00',
    startsOn: tomorrow,
    endsOn: addDays(tomorrow, 13),
    capacity: 3,
  })
  if (!series.ok) throw new Error(`seed series failed: ${series.error.code}`)
  await db.close()

  const cookies = Object.fromEntries(
    (Object.keys(people) as Role[]).map((role) => {
      const p = people[role]
      const token = mint({
        ...claimsOf(role),
        aud: 'authenticated',
        email: p.email,
        session_id: randomUUID(),
        iat: Math.floor(Date.now() / 1000),
        exp,
        iss: `${AUTH_URL.origin}/auth/v1`,
        app_metadata: {},
      })
      return [role, sessionCookie(token, p, exp)]
    }),
  )
  return {
    clinicId,
    cookies,
    tomorrow,
    patients: names,
    services: { physio: physio!.id },
    // Local-only secret from .env.local, for the internal job test; the file is deleted on exit.
    jobSecret: process.env.JOB_SECRET ?? '',
  }
}

/* Main --------------------------------------------------------------------------------- */

async function main() {
  const pg = await startPostgres()
  const auth = authStandIn()
  await new Promise<void>((ok, fail) => {
    auth.server.once('error', fail)
    auth.server.listen(Number(AUTH_URL.port || 80), AUTH_URL.hostname, ok)
  })
  const state = await seed(pg.superUrl, pg.appUrl, auth.mint)
  await mkdir(path.dirname(STATE_FILE), { recursive: true })
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2))

  const next = spawn('pnpm', ['exec', 'next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      DATABASE_URL: pg.appUrl,
      DATABASE_SERVICE_URL: pg.superUrl,
    },
  })
  let stopping = false
  const stop = async () => {
    if (stopping) return
    stopping = true
    next.kill()
    auth.server.close()
    await pg.stop().catch(() => {})
    await rm(STATE_FILE, { force: true })
    process.exit(0)
  }
  next.on('exit', () => void stop())
  process.on('SIGINT', () => void stop())
  process.on('SIGTERM', () => void stop())
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
