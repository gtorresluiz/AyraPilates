import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'
import { Bodoni_Moda, Hanken_Grotesk } from 'next/font/google'
import { publicEnv } from '@/shared/config/env.public'
import './globals.css'

// Self-hosted at build time by next/font (no request to Google at runtime).
// display 'optional': the files are preloaded, so they almost always arrive
// within the ~100 ms window; when they do not, the calibrated fallback stays
// for that visit instead of swapping. Swapping shifted the layout (CLS 0.04)
// on Linux, and on Android, where the Arial/Times metrics the fallback is
// tuned to do not exist.
const bodoni = Bodoni_Moda({
  subsets: ['latin'],
  axes: ['opsz'],
  variable: '--font-bodoni',
  display: 'optional',
})

const hanken = Hanken_Grotesk({
  subsets: ['latin'],
  variable: '--font-hanken',
  display: 'optional',
})

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
  title: { default: 'Ayra Pilates & Fisioterapia', template: '%s · Ayra Pilates & Fisioterapia' },
  description: 'Pilates e fisioterapia em Rudge Ramos, São Bernardo do Campo.',
  applicationName: 'Ayra Pilates & Fisioterapia',
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    siteName: 'Ayra Pilates & Fisioterapia',
  },
  // Only production is indexable (robots.ts says the same).
  robots: process.env.APP_ENV === 'production' ? undefined : { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#f1f1e8',
  width: 'device-width',
  initialScale: 1,
}

/**
 * Every route renders per request so the CSP nonce from the proxy applies to
 * all scripts, including the inline RSC payload (ADR-0011). Data can still be
 * cached with `use cache`.
 */
export const instant = false

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  await connection()
  return (
    <html lang="pt-BR" className={`${bodoni.variable} ${hanken.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  )
}
