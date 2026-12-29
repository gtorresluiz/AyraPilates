import { afterAll, describe, expect, it } from 'vitest'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import * as schema from '@/shared/db/schema'
import { admin, closeAll } from '../helpers/fixtures'

afterAll(closeAll)

/**
 * SQL migrations are the source of truth (ADR-0010); the Drizzle schema is a
 * typed mirror. This fails when a table or column exists on one side only, or
 * when nullability differs.
 */
describe('Drizzle schema mirrors the migrated database', () => {
  const tables = (Object.values(schema) as unknown[]).filter(
    (v): v is PgTable => v instanceof PgTable,
  )

  it('has a mirror for every public table and no extra mirrors', async () => {
    const rows = await admin()<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`
    const db = rows.map((r) => r.table_name).sort()
    const mirrored = tables.map((t) => getTableConfig(t).name).sort()
    expect(mirrored).toEqual(db)
  })

  it.each(tables.map((t) => [getTableConfig(t).name, t] as const))(
    '%s: columns and nullability match',
    async (name, table) => {
      const rows = await admin()<{ column_name: string; is_nullable: 'YES' | 'NO' }[]>`
      select column_name, is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = ${name} order by column_name`
      const db = rows.map((r) => `${r.column_name}:${r.is_nullable === 'NO' ? 'not null' : 'null'}`)
      const mirror = getTableConfig(table)
        .columns.map((c) => `${c.name}:${c.notNull ? 'not null' : 'null'}`)
        .sort()
      expect(mirror).toEqual(db)
    },
  )
})
