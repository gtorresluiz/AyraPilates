import type { MetadataRoute } from 'next'
import { publicEnv } from '@/shared/config/env.public'

export default function robots(): MetadataRoute.Robots {
  // Previews and local builds are never indexed.
  const indexable = process.env.APP_ENV === 'production'
  return {
    rules: indexable
      ? { userAgent: '*', allow: '/', disallow: ['/admin', '/conta', '/dev', '/api'] }
      : { userAgent: '*', disallow: '/' },
    sitemap: new URL('/sitemap.xml', publicEnv.NEXT_PUBLIC_SITE_URL).toString(),
  }
}
