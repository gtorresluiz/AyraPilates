'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/shared/ui'

export type NavIcon = 'today' | 'agenda' | 'patients' | 'team' | 'settings'
export type NavItem = { href: string; label: string; short?: string; icon: NavIcon }

const isActive = (pathname: string, href: string) =>
  href === '/admin' ? pathname === '/admin' : pathname === href || pathname.startsWith(`${href}/`)

/** Top links on wide screens: text only, the current one underlined. */
export function TopNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Principal" className="hidden items-center gap-6 text-sm md:flex">
      {items.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'py-2 underline-offset-8 hover:underline',
              active && 'font-medium underline decoration-accent decoration-2',
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}

/**
 * Bottom tab bar on phones: within thumb reach, always visible, with the
 * current section marked by shape and colour, not colour alone.
 */
export function TabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname()
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex max-w-md">
        {items.map((item) => {
          const active = isActive(pathname, item.href)
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] leading-none',
                  active ? 'font-semibold text-ink' : 'text-ink-muted',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                    active && 'bg-surface-muted text-accent',
                  )}
                >
                  <Icon name={item.icon} />
                </span>
                {item.short ?? item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function Icon({ name }: { name: NavIcon }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  switch (name) {
    case 'today':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </svg>
      )
    case 'agenda':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M3.5 9.5h17M8 3v4M16 3v4M8 13.5h2M14 13.5h2M8 17h2" />
        </svg>
      )
    case 'patients':
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20.5c.6-3.6 3.4-6 7-6s6.4 2.4 7 6" />
        </svg>
      )
    case 'team':
      return (
        <svg {...common}>
          <circle cx="9" cy="8.5" r="3" />
          <circle cx="17" cy="9.5" r="2.4" />
          <path d="M3 20c.5-3.2 2.9-5.4 6-5.4s5.5 2.2 6 5.4M15.5 14.8c2.6.1 4.6 2 5 4.7" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...common}>
          <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="10" cy="17" r="2" />
        </svg>
      )
  }
}
