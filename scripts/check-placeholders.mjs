// Fails a production build if any "[PREENCHER" placeholder remains in
// user-facing sources (docs/content-gaps.md). Other environments only warn.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOTS = ['src', 'content']
const EXT = /\.(tsx?|mdx?|json)$/
const MARK = '[PREENCHER'

async function* walk(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'dev' || e.name === 'node_modules') continue // /dev/ui is never built for production
      yield* walk(p)
    } else if (EXT.test(e.name) && !/\.test\.tsx?$/.test(e.name)) yield p
  }
}

const hits = []
for (const root of ROOTS) {
  for await (const file of walk(root)) {
    const lines = (await readFile(file, 'utf8')).split('\n')
    lines.forEach((line, i) => {
      if (line.includes(MARK)) hits.push(`${file}:${i + 1}: ${line.trim().slice(0, 120)}`)
    })
  }
}

const production = process.env.APP_ENV === 'production'
if (hits.length > 0) {
  const msg = `${hits.length} placeholder(s) [PREENCHER ...] encontrados:\n  ${hits.join('\n  ')}`
  if (production) {
    console.error(`\nBuild de produção bloqueado. ${msg}\n`)
    process.exit(1)
  }
  console.warn(`Aviso: ${msg}`)
}
