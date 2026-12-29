import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestProject } from 'vitest/node'
import { applyMigrations, connect } from './db'

declare module 'vitest' {
  export interface ProvidedContext {
    superUrl: string
    appUserUrl: string
  }
}

const APP_USER_PASSWORD = 'app_user_test_only'

/**
 * Integration database. With TEST_DATABASE_URL set (CI with `supabase start`),
 * migrations are applied there. Otherwise an embedded PostgreSQL 17 is started
 * on a random port with the Supabase shim.
 */
export default async function setup(project: TestProject) {
  const external = process.env.TEST_DATABASE_URL
  let stop: () => Promise<void> = async () => {}
  let superUrl: string

  if (external) {
    superUrl = external
  } else {
    const { default: EmbeddedPostgres } = await import('embedded-postgres')
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ayra-pg-'))
    const port = 55000 + Math.floor(Math.random() * 5000)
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
    await pg.createDatabase('ayra_test')
    superUrl = `postgres://postgres:postgres@localhost:${port}/ayra_test`
    stop = async () => {
      await pg.stop()
      await rm(dir, { recursive: true, force: true })
    }
  }

  const sql = connect(superUrl, 1)
  try {
    // `supabase start` already applied the migrations to an external database.
    if (!external) await applyMigrations(sql, { shim: true })
    await sql.unsafe(`alter role app_user with login password '${APP_USER_PASSWORD}'`)
  } finally {
    await sql.end()
  }

  const u = new URL(superUrl)
  u.username = 'app_user'
  u.password = APP_USER_PASSWORD
  project.provide('superUrl', superUrl)
  project.provide('appUserUrl', u.toString())

  return stop
}
