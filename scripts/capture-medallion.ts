/**
 * Saves the static fallback of the 3D medallion (shown before WebGL loads and
 * where 3D is off). Needs a running dev or prod server:
 *   BASE_URL=http://127.0.0.1:3000 pnpm medallion:capture
 */
import path from 'node:path'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000'
const OUT = path.resolve('public/media')

async function main(): Promise<void> {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({
    viewport: { width: 1200, height: 1200 },
    reducedMotion: 'reduce',
  })
  await page.goto(`${BASE}/dev/medalhao`)
  const el = page.getByTestId('medallion')
  await page.locator('[data-testid="medallion"][data-ready]').waitFor({ timeout: 60_000 })
  const png = await el.screenshot()
  await browser.close()

  for (const w of [640, 1080]) {
    const img = sharp(png).resize(w, w)
    await img
      .clone()
      .avif({ quality: 60 })
      .toFile(path.join(OUT, `medalhao-${w}.avif`))
    await img
      .clone()
      .webp({ quality: 80 })
      .toFile(path.join(OUT, `medalhao-${w}.webp`))
  }
  await sharp(png).toFile(path.resolve(process.env.PREVIEW_PNG ?? 'test-results/medalhao.png'))
  console.log('medalhao-{640,1080}.{avif,webp}')
}

main().catch((e: unknown) => {
  console.error(e)
  process.exitCode = 1
})
