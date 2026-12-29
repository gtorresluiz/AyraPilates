import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { ESLint } from 'eslint'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * Proves the architecture rules actually fire: builds two throwaway modules
 * under src/modules, lints them with the real config and checks verdicts.
 */
const ROOT = path.resolve(import.meta.dirname, '../..')
const A = path.join(ROOT, 'src/modules/zzlinta')
const B = path.join(ROOT, 'src/modules/zzlintb')
const APP = path.join(ROOT, 'src/app/zzlint')

const files: Record<string, string> = {
  [`${A}/domain/rule.ts`]: `export const rule = 1\n`,
  [`${A}/domain/ok.ts`]: `import { rule } from './rule'\nimport { ok } from '@/shared/errors'\nexport const v = [rule, ok]\n`,
  [`${A}/domain/bad-framework.ts`]: `import { z } from 'zod'\nexport const s = z.string()\n`,
  [`${A}/domain/bad-infra.ts`]: `import { thing } from '../infrastructure/repo'\nexport const t = thing\n`,
  [`${A}/domain/bad-db.ts`]: `import { createUserScopedDb } from '@/shared/db'\nexport const d = createUserScopedDb\n`,
  [`${A}/application/use-case.ts`]: `import { rule } from '../domain/rule'\nexport const run = () => rule\n`,
  [`${A}/application/bad-cross.ts`]: `import { other } from '../../zzlintb/domain/other'\nexport const x = other\n`,
  [`${A}/application/ok-cross.ts`]: `import { other } from '../../zzlintb'\nexport const x = other\n`,
  [`${A}/infrastructure/repo.ts`]: `import { run } from '../application/use-case'\nexport const thing = run\n`,
  [`${A}/infrastructure/bad-service.ts`]: `import { withSystem } from '@/shared/db/service'\nexport const w = withSystem\n`,
  [`${A}/infrastructure/jobs/ok-service.ts`]: `import { withSystem } from '@/shared/db/service'\nexport const w = withSystem\n`,
  [`${A}/infrastructure/bad-admin.ts`]: `import { supabaseAdmin } from '@/shared/auth/admin-client'\nexport const a = supabaseAdmin\n`,
  [`${APP}/bad-admin.ts`]: `import { supabaseAdmin } from '@/shared/auth/admin-client'\nexport const a = supabaseAdmin\n`,
  [`${A}/index.ts`]: `export { run } from './application/use-case'\n`,
  [`${B}/domain/other.ts`]: `export const other = 2\n`,
  [`${B}/index.ts`]: `export { other } from './domain/other'\n`,
  [`${APP}/bad.ts`]: `import { rule } from '@/modules/zzlinta/domain/rule'\nexport const r = rule\n`,
  [`${APP}/ok.ts`]: `import { run } from '@/modules/zzlinta'\nimport { logger } from '@/shared/logger'\nexport const r = [run, logger]\n`,
}

let results: Map<string, string[]>

beforeAll(async () => {
  for (const [file, code] of Object.entries(files)) {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, code)
  }
  const eslint = new ESLint({ cwd: ROOT })
  const out = await eslint.lintFiles([`${A}/**/*.ts`, `${B}/**/*.ts`, `${APP}/**/*.ts`])
  results = new Map(
    out.map((r) => [
      path.relative(ROOT, r.filePath).replaceAll('\\', '/'),
      r.messages.filter((m) => m.severity === 2).map((m) => m.ruleId ?? 'parse'),
    ]),
  )
}, 120_000)

afterAll(async () => {
  await rm(A, { recursive: true, force: true })
  await rm(B, { recursive: true, force: true })
  await rm(APP, { recursive: true, force: true })
})

const errorsOf = (rel: string) =>
  results.get(rel.startsWith('app/') ? `src/${rel}` : `src/modules/${rel}`) ?? ['<not linted>']

describe('architecture lint', () => {
  it('allows legitimate imports', () => {
    for (const f of [
      'zzlinta/domain/ok.ts',
      'zzlinta/application/use-case.ts',
      'zzlinta/application/ok-cross.ts',
      'zzlinta/infrastructure/repo.ts',
      'zzlinta/infrastructure/jobs/ok-service.ts',
      'zzlinta/index.ts',
    ]) {
      expect({ f, errors: errorsOf(f) }).toEqual({ f, errors: [] })
    }
  })

  it('bans framework and validation libraries in domain', () => {
    expect(errorsOf('zzlinta/domain/bad-framework.ts')).toContain('no-restricted-imports')
  })

  it('bans domain → infrastructure and domain → database', () => {
    expect(errorsOf('zzlinta/domain/bad-infra.ts')).toContain('boundaries/dependencies')
    expect(errorsOf('zzlinta/domain/bad-db.ts').length).toBeGreaterThan(0)
  })

  it('bans reaching into another module except through its index', () => {
    expect(errorsOf('zzlinta/application/bad-cross.ts')).toContain('boundaries/dependencies')
  })

  it('lets app/ use module indexes and shared, but not module internals', () => {
    expect(errorsOf('app/zzlint/ok.ts')).toEqual([])
    expect(errorsOf('app/zzlint/bad.ts')).toContain('boundaries/dependencies')
  })

  it('bans the privileged connection outside jobs', () => {
    expect(errorsOf('zzlinta/infrastructure/bad-service.ts')).toContain('no-restricted-imports')
  })

  it('bans the Auth admin client (secret key) outside the invite adapter', () => {
    expect(errorsOf('zzlinta/infrastructure/bad-admin.ts')).toContain('no-restricted-imports')
    expect(errorsOf('app/zzlint/bad-admin.ts')).toContain('no-restricted-imports')
  })
})
