import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'
import { Bodoni_Moda, Hanken_Grotesk } from 'next/font/google'
import './globals.css'

// Self-hosted at build time by next/font (no request to Google at runtime).
const bodoni = Bodoni_Moda({
  subsets: ['latin', 'latin-ext'],
  axes: ['opsz'],
  variable: '--font-bodoni',
  display: 'swap',
})

const hanken = Hanken_Grotesk({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-hanken',
  display: 'swap',
})

export const metadata: Metadata = {
  title: { default: 'Ayra Pilates & Fisioterapia', template: '%s · Ayra' },
  description: 'Pilates e fisioterapia em Rudge Ramos, São Bernardo do Campo.',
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
