import Link from 'next/link'
import { whatsappUrl } from '@/content/clinic'
import { MobileNav } from './mobile-nav'
import { NAV } from './nav-links'

/**
 * The wordmark carries data-intro-target: the intro animation lands on it.
 * The bottom rule continues the hairlines of the "A" (design-direction).
 */
export function SiteHeader() {
  return (
    <header className="relative z-30 border-b border-ink bg-surface">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-surface-raised focus:px-3 focus:py-2"
      >
        Pular para o conteúdo
      </a>
      <div className="gutter mx-auto flex h-18 max-w-[1440px] items-center justify-between gap-6">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center"
          aria-label="Ayra Pilates & Fisioterapia, início"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- approved SVG mark */}
          <img
            src="/brand/ayra-wordmark.svg"
            alt=""
            width={102}
            height={28}
            data-intro-target=""
            className="h-7 w-auto"
          />
        </Link>
        <nav aria-label="Principal" className="hidden md:block">
          <ul className="flex items-center gap-x-7 text-sm">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center underline-offset-[6px] hover:underline"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <a
          href={whatsappUrl()}
          className="hidden min-h-11 items-center rounded-xs bg-ink px-5 text-sm font-medium text-surface transition-colors hover:bg-grafite md:inline-flex"
        >
          Agendar avaliação
        </a>
        <MobileNav />
      </div>
    </header>
  )
}
