import { randomUUID } from 'node:crypto'
import { inject } from 'vitest'
import type { Sql } from 'postgres'
import { connect } from '../setup/db'
import { createUserScopedDb, type DbClaims, type UserScopedDb } from '@/shared/db'

export type Role = 'owner' | 'receptionist' | 'therapist'

let superSql: Sql | undefined
let appDb: UserScopedDb | undefined

/** Superuser connection for arranging fixtures. Never used by app code. */
export function admin(): Sql {
  superSql ??= connect(inject('superUrl'), 4)
  return superSql
}

/** The real application data access, connected as app_user. */
export function db(): UserScopedDb {
  appDb ??= createUserScopedDb(inject('appUserUrl'), { max: 25 })
  return appDb
}

export async function closeAll(): Promise<void> {
  await appDb?.close()
  await superSql?.end()
  appDb = undefined
  superSql = undefined
}

export const meta = () => ({ correlationId: randomUUID() })

export async function createClinic(slug = `c-${randomUUID().slice(0, 8)}`) {
  const [row] = await admin()<{ id: string }[]>`
    insert into public.clinics (slug, name) values (${slug}, ${'Clínica ' + slug}) returning id`
  await admin()`insert into public.clinic_settings (clinic_id) values (${row!.id})`
  return row!.id
}

export async function createUser(email = `${randomUUID()}@exemplo.test`) {
  const id = randomUUID()
  await admin()`insert into auth.users (id, email) values (${id}, ${email})`
  return id
}

export async function addMember(clinicId: string, userId: string, role: Role) {
  await admin()`insert into public.memberships (clinic_id, user_id, role) values (${clinicId}, ${userId}, ${role})`
  await admin()`
    insert into public.staff_profiles (clinic_id, user_id, full_name)
    values (${clinicId}, ${userId}, ${'Pessoa Teste'})
    on conflict do nothing`
}

export async function staff(clinicId: string, role: Role, aal: 'aal1' | 'aal2' = 'aal2') {
  const userId = await createUser()
  await addMember(clinicId, userId, role)
  const claims: DbClaims = { sub: userId, role: 'authenticated', clinic_id: clinicId, aal }
  return { userId, claims }
}

/** Message of the underlying Postgres error (Drizzle wraps it in `cause`). */
export function pgMessage(e: unknown): string {
  const parts: string[] = []
  let cur: unknown = e
  for (let i = 0; i < 5 && cur instanceof Error; i++) {
    parts.push(cur.message)
    cur = (cur as Error & { cause?: unknown }).cause
  }
  return parts.join(' <- ')
}

/** Asserts the promise rejects with a Postgres error whose message matches. */
export async function expectPgError(p: Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await p
  } catch (e) {
    const msg = pgMessage(e)
    if (!pattern.test(msg)) throw new Error(`Expected ${pattern}, got: ${msg}`)
    return
  }
  throw new Error(`Expected rejection matching ${pattern}, but it resolved`)
}
