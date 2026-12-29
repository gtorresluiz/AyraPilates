/**
 * Vectorizes the circular AYRA logo from the bitmap reference (docs/references.md,
 * file 15.01.51 (1)). The ring is fitted geometrically and emitted as a perfect
 * <circle>; only the lettering is traced with potrace on a 4x upscale.
 *
 * Outputs (committed, reviewed side by side before use):
 *   public/brand/ayra-logo-circle.svg   emblem: ring + AYRA + tagline
 *   public/brand/ayra-wordmark.svg      AYRA only (for the header lockup)
 *   docs/brand/logo-comparison.png      original | SVG | difference overlay
 *
 * Usage: pnpm tsx scripts/vectorize-logo.ts
 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
// potrace ships no types.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const potrace = require('potrace') as {
  trace: (
    input: Buffer,
    opts: Record<string, unknown>,
    cb: (err: Error | null, svg: string) => void,
  ) => void
}

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'referencias', 'WhatsApp Image 2026-12-21 at 15.01.51 (1).jpeg')
const SCALE = 4
const TRACE_THRESHOLD = Number(process.env.TRACE_THRESHOLD ?? 128)
const INK = '#11100E'

type Gray = { data: Uint8Array; width: number; height: number }

async function loadGray(): Promise<Gray> {
  const { data, info } = await sharp(SRC).greyscale().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8Array(data), width: info.width, height: info.height }
}

const dark = (g: Gray, x: number, y: number) => (g.data[y * g.width + x] ?? 255) < 128

/** Fits the ring by casting rays from the image centre and averaging the dark run. */
function fitRing(g: Gray) {
  let cx = g.width / 2
  let cy = g.height / 2
  const runs: { inner: number; outer: number; a: number }[] = []
  for (let iter = 0; iter < 3; iter++) {
    runs.length = 0
    for (let k = 0; k < 360; k += 2) {
      const a = (k * Math.PI) / 180
      let inner = -1
      let outer = -1
      for (let r = Math.min(g.width, g.height) / 2 - 1; r > g.width * 0.3; r -= 0.25) {
        const x = Math.round(cx + r * Math.cos(a))
        const y = Math.round(cy + r * Math.sin(a))
        if (dark(g, x, y)) {
          if (outer < 0) outer = r
          inner = r
        } else if (outer >= 0) break
      }
      if (outer > 0) runs.push({ inner, outer, a })
    }
    // Re-centre from opposite rays.
    let dx = 0
    let dy = 0
    for (const r of runs) {
      const mid = (r.inner + r.outer) / 2
      dx += mid * Math.cos(r.a)
      dy += mid * Math.sin(r.a)
    }
    cx += dx / runs.length
    cy += dy / runs.length
  }
  const mid = runs.reduce((s, r) => s + (r.inner + r.outer) / 2, 0) / runs.length
  const stroke = runs.reduce((s, r) => s + (r.outer - r.inner + 0.5), 0) / runs.length
  return { cx, cy, r: mid, stroke, rays: runs.length }
}

function trace(png: Buffer): Promise<string> {
  return new Promise((resolve, reject) =>
    potrace.trace(
      png,
      {
        threshold: 128,
        turdSize: 8,
        optCurve: true,
        optTolerance: 0.2,
        alphaMax: 1,
        color: INK,
        background: 'transparent',
      },
      (err, svg) => (err ? reject(err) : resolve(svg)),
    ),
  )
}

function pathsOf(svg: string): string {
  const d = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]).join(' ')
  if (!d) throw new Error('potrace produced no path')
  return d
}

async function lettering(
  ring: ReturnType<typeof fitRing>,
  region?: { top: number; bottom: number },
) {
  const size = 1080 * SCALE
  // Erase everything outside an inner disc (removes the ring), optionally crop rows.
  const innerR = (ring.r - ring.stroke * 2) * SCALE
  const top = region ? region.top * SCALE : 0
  const bottom = region ? region.bottom * SCALE : size
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
       <rect width="100%" height="100%" fill="white"/>
       <circle cx="${ring.cx * SCALE}" cy="${ring.cy * SCALE}" r="${innerR}" fill="black"/>
       <rect x="0" y="0" width="${size}" height="${top}" fill="white"/>
       <rect x="0" y="${bottom}" width="${size}" height="${size - bottom}" fill="white"/>
     </svg>`,
  )
  const up = await sharp(SRC)
    .greyscale()
    .resize(size, size, { kernel: 'lanczos3' })
    .composite([{ input: mask, blend: 'lighten' }])
    .threshold(TRACE_THRESHOLD)
    .png()
    .toBuffer()
  return pathsOf(await trace(up))
}

/** Bounding box of dark pixels in a row band, in source pixels. */
function bbox(g: Gray, top: number, bottom: number, ring: ReturnType<typeof fitRing>) {
  let x0 = g.width
  let y0 = g.height
  let x1 = 0
  let y1 = 0
  const lim = ring.r - ring.stroke * 2
  for (let y = top; y < bottom; y++)
    for (let x = 0; x < g.width; x++) {
      if (Math.hypot(x - ring.cx, y - ring.cy) > lim) continue
      if (dark(g, x, y)) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
    }
  return { x0, y0, x1, y1 }
}

/**
 * Rounds coordinates to integers in the 4x trace space (0.25 px at 1x) and
 * drops redundant separators: about half the bytes, invisible difference.
 */
function compactPath(d: string): string {
  return d
    .replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n))))
    .replace(/,\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ?([MCLZ]) ?/g, '$1')
    .trim()
}

async function main() {
  const g = await loadGray()
  const ring = fitRing(g)
  console.log('ring', ring)

  const all = compactPath(await lettering(ring))
  // AYRA sits above y≈650 in the source; the tagline below it.
  const word = compactPath(await lettering(ring, { top: 300, bottom: 650 }))
  const wb = bbox(g, 300, 650, ring)

  const S = SCALE
  const emblem = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" role="img" aria-labelledby="t">
  <title id="t">Ayra Pilates &amp; Fisioterapia</title>
  <circle cx="${ring.cx.toFixed(2)}" cy="${ring.cy.toFixed(2)}" r="${ring.r.toFixed(2)}" fill="none" stroke="currentColor" stroke-width="${ring.stroke.toFixed(2)}"/>
  <path transform="scale(${1 / S})" fill="currentColor" fill-rule="evenodd" d="${all}"/>
</svg>
`
  const pad = 2
  const ww = wb.x1 - wb.x0 + pad * 2
  const wh = wb.y1 - wb.y0 + pad * 2
  const wordmark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${wb.x0 - pad} ${wb.y0 - pad} ${ww} ${wh}" role="img" aria-labelledby="t">
  <title id="t">Ayra</title>
  <path transform="scale(${1 / S})" fill="currentColor" fill-rule="evenodd" d="${word}"/>
</svg>
`
  const brandDir = path.join(ROOT, 'public', 'brand')
  await mkdir(brandDir, { recursive: true })
  await writeFile(path.join(brandDir, 'ayra-logo-circle.svg'), emblem)
  await writeFile(path.join(brandDir, 'ayra-wordmark.svg'), wordmark)

  // Comparison: original | SVG on the same cream | difference (red = only in
  // original, blue = only in SVG).
  const W = 1080
  const svgPng = await sharp(Buffer.from(emblem.replaceAll('currentColor', '#000')), {
    density: 72,
  })
    .resize(W, W)
    .flatten({ background: '#F1F1E8' })
    .greyscale()
    .raw()
    .toBuffer()
  const diff = Buffer.alloc(W * W * 3)
  let mismatched = 0
  let inked = 0
  for (let i = 0; i < W * W; i++) {
    const o = (g.data[i] ?? 255) < 128
    const v = (svgPng[i] ?? 255) < 128
    if (o || v) inked++
    const [r, gg, b] =
      o && v ? [40, 40, 40] : o ? [220, 40, 40] : v ? [40, 80, 220] : [241, 241, 232]
    if (o !== v) mismatched++
    diff[i * 3] = r
    diff[i * 3 + 1] = gg
    diff[i * 3 + 2] = b
  }
  const iou = 1 - mismatched / inked
  // Crossbar of the first A: count dark pixels down column x=200, rows 480-540.
  const bar = (px: (i: number) => number) => {
    let n = 0
    for (let y = 480; y < 540; y++) if (px(y * W + 200) < 128) n++
    return n
  }
  console.log(
    `A crossbar thickness px: original ${bar((i) => g.data[i] ?? 255)}, svg ${bar((i) => svgPng[i] ?? 255)}`,
  )
  console.log(`IoU between original and SVG ink: ${(iou * 100).toFixed(2)}%`)

  const label = (text: string) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="70"><rect width="100%" height="100%" fill="#ffffff"/><text x="24" y="46" font-family="Arial" font-size="30" fill="#11100E">${text}</text></svg>`,
    )
  const original = await sharp(SRC).resize(W, W).png().toBuffer()
  const vector = await sharp(Buffer.from(emblem.replaceAll('currentColor', INK)), { density: 72 })
    .resize(W, W)
    .flatten({ background: '#F1F1E8' })
    .png()
    .toBuffer()
  const diffPng = await sharp(diff, { raw: { width: W, height: W, channels: 3 } })
    .png()
    .toBuffer()
  const docsDir = path.join(ROOT, 'docs', 'brand')
  await mkdir(docsDir, { recursive: true })
  await sharp({ create: { width: W * 3 + 80, height: W + 70, channels: 3, background: '#ffffff' } })
    .composite([
      { input: label('Original (bitmap)'), left: 0, top: 0 },
      { input: label('SVG vetorizado'), left: W + 40, top: 0 },
      { input: label(`Diferenca (IoU ${(iou * 100).toFixed(1)}%)`), left: 2 * W + 80, top: 0 },
      { input: original, left: 0, top: 70 },
      { input: vector, left: W + 40, top: 70 },
      { input: diffPng, left: 2 * W + 80, top: 70 },
    ])
    .png()
    .toFile(path.join(docsDir, 'logo-comparison.png'))

  // Close-up of the hairlines (top-left of AYRA), where fidelity matters most.
  const crop = { left: 100, top: 360, width: 400, height: 260 }
  const zoom = (buf: Buffer) =>
    sharp(buf)
      .extract(crop)
      .resize(crop.width * 2, crop.height * 2, { kernel: 'nearest' })
      .png()
      .toBuffer()
  await sharp({
    create: {
      width: crop.width * 4 + 40,
      height: crop.height * 2,
      channels: 3,
      background: '#ffffff',
    },
  })
    .composite([
      { input: await zoom(original), left: 0, top: 0 },
      { input: await zoom(vector), left: crop.width * 2 + 40, top: 0 },
    ])
    .png()
    .toFile(path.join(docsDir, 'logo-comparison-detail.png'))
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
