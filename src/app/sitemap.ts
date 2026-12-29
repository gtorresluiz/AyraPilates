import type { MetadataRoute } from 'next'
import { publicEnv } from '@/shared/config/env.public'

/** Public pages only: never /admin, /conta or /dev. */
const PATHS = [
  '/',
  '/pilates',
  '/fisioterapia',
  '/espaco',
  '/sobre',
  '/duvidas',
  '/agendar',
  '/privacidade',
  '/termos',
]

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((p) => ({
    url: new URL(p, publicEnv.NEXT_PUBLIC_SITE_URL).toString(),
    changeFrequency: 'monthly',
    priority: p === '/' ? 1 : 0.6,
  }))
}
