/**
 * Icons and the share image, from the approved logo and a studio photo.
 *   pnpm brand:build
 */
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const CREAM = '#f1f1e8'
const emblem = path.resolve('public/brand/ayra-logo-circle.svg')
const photo = path.resolve('public/media/estudio-vista-ampla-960.webp')

async function icon(size: number, out: string, pad = 0.06): Promise<void> {
  const inner = Math.round(size * (1 - pad * 2))
  const mark = await sharp(emblem, { density: 600 }).resize(inner, inner).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: CREAM } })
    .composite([{ input: mark, gravity: 'center' }])
    .png()
    .toFile(out)
}

async function og(): Promise<void> {
  const W = 1200
  const H = 630
  const mark = await sharp(emblem, { density: 600 }).resize(440, 440).png().toBuffer()
  const archW = 380
  const archH = 540
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${archW}" height="${archH}"><path d="M0 ${archH} V${archW / 2} A${archW / 2} ${archW / 2} 0 0 1 ${archW} ${archW / 2} V${archH} Z" fill="#fff"/></svg>`,
  )
  const arch = await sharp(await readFile(photo))
    .resize(archW, archH, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer()
  await sharp({ create: { width: W, height: H, channels: 4, background: CREAM } })
    .composite([
      { input: mark, left: 110, top: Math.round((H - 440) / 2) },
      { input: arch, left: W - archW - 110, top: H - archH },
    ])
    .flatten({ background: CREAM })
    .jpeg({ quality: 84, mozjpeg: true })
    .toFile(path.resolve('src/app/opengraph-image.jpg'))
}

async function main(): Promise<void> {
  await icon(512, path.resolve('src/app/icon.png'))
  await icon(180, path.resolve('src/app/apple-icon.png'), 0.1)
  await og()
  await rm(path.resolve('src/app/favicon.ico'), { force: true }) // the scaffold's Next.js icon
  console.log('icon.png, apple-icon.png, opengraph-image.jpg')
}

main().catch((e: unknown) => {
  console.error(e)
  process.exitCode = 1
})
