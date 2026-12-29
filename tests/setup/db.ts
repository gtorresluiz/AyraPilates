import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import postgres, { type Sql } from 'postgres'

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../supabase/migrations')
export const SHIM_FILE = path.resolve(import.meta.dirname, 'supabase-shim.sql')

/** Applies the Supabase shim and every migration, in file-name order. */
export async function applyMigrations(sql: Sql, { shim }: { shim: boolean }): Promise<string[]> {
  if (shim) await sql.unsafe(await readFile(SHIM_FILE, 'utf8'))
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    try {
      await sql.unsafe(await readFile(path.join(MIGRATIONS_DIR, f), 'utf8'))
    } catch (e) {
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`)
    }
  }
  return files
}

export function connect(url: string, max = 10): Sql {
  return postgres(url, { max, onnotice: () => {}, prepare: false })
}
