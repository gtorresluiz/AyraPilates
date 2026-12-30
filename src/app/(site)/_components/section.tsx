import type { ReactNode } from 'react'
import { cn } from '@/shared/ui'

/** Page-width band with the site gutter. Rules (hairlines) structure the page, not boxes. */
export function Band({
  children,
  className,
  tone = 'surface',
  rule = true,
  ...rest
}: {
  children: ReactNode
  className?: string
  tone?: 'surface' | 'sand'
  rule?: boolean
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(tone === 'sand' && 'bg-surface-muted', rule && 'border-t border-ink')}
      {...rest}
    >
      <div className={cn('gutter mx-auto max-w-[1440px] py-[clamp(56px,9vw,128px)]', className)}>
        {children}
      </div>
    </section>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs tracking-[0.2em] text-ink-muted uppercase">{children}</p>
}

/** Text link styled for the site: wood-700, underline, 44 px target. */
export function TextLink({
  href,
  children,
  external,
}: {
  href: string
  children: ReactNode
  external?: boolean
}) {
  return (
    <a
      href={href}
      className="inline-flex min-h-11 items-center gap-2 text-accent underline decoration-1 underline-offset-[6px] hover:decoration-2"
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
      {external ? <span className="sr-only"> (abre em outra aba)</span> : null}
    </a>
  )
}

export function PrimaryCta({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex min-h-13 items-center justify-center rounded-xs bg-ink px-7 text-base font-medium text-surface transition-colors hover:bg-grafite"
    >
      {children}
    </a>
  )
}

/** Visible marker for missing facts: never shipped (production build fails). */
export function isPlaceholder(v: string): boolean {
  return v.startsWith('[PREENCHER')
}

/**
 * Renders a value that may still be a [PREENCHER: ...] marker. Outside
 * production (where the build refuses markers) it shows as a quiet dashed
 * note, "A confirmar · ...", so a demo reads as unfinished, not broken.
 * Colours come from the surrounding text, so it works on light and dark bands.
 */
export function Fill({ children }: { children: string }) {
  if (!isPlaceholder(children)) return <>{children}</>
  const text = children
    .replace(/^\[PREENCHER:\s*/, '')
    .replace(/\]$/, '')
    .replace(/\s*\(G-[^)]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
  return (
    <span className="rounded-xs border border-dashed border-current/50 px-1.5 py-0.5 [box-decoration-break:clone]">
      <span className="font-medium">A confirmar</span> · {text}
    </span>
  )
}
