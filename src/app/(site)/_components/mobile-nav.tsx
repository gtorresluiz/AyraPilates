'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { whatsappUrl } from '@/content/clinic'
import { NAV } from './nav-links'

/** Disclosure menu for small screens: button with aria-expanded, Escape closes, focus returns. */
export function MobileNav() {
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const pathname = usePathname()

  // Close on navigation (state reset during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setOpen(false)
  }
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="md:hidden">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium"
      >
        <span aria-hidden="true" className="flex w-5 flex-col gap-[5px]">
          <span
            className={`h-px bg-ink transition-transform duration-200 ${open ? 'translate-y-[3px] rotate-45' : ''}`}
          />
          <span
            className={`h-px bg-ink transition-transform duration-200 ${open ? '-translate-y-[3px] -rotate-45' : ''}`}
          />
        </span>
        Menu
      </button>
      <nav
        id={id}
        aria-label="Principal"
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-b border-ink bg-surface gutter pb-8 shadow-layer"
      >
        <ul className="flex flex-col divide-y divide-rule border-t border-rule">
          {NAV.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={pathname === item.href ? 'page' : undefined}
                className="flex min-h-13 items-center font-display text-xl aria-[current=page]:text-accent"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <a
          href={whatsappUrl()}
          className="mt-6 inline-flex min-h-13 w-full items-center justify-center rounded-xs bg-ink px-6 text-base font-medium text-surface"
        >
          Agendar avaliação pelo WhatsApp
        </a>
      </nav>
    </div>
  )
}
