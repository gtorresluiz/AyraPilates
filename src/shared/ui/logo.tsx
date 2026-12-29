import { cn } from './cn'

/**
 * Vectorized brand marks (scripts/vectorize-logo.ts). Rendered as <img> so the
 * large path data is cached once; color comes from the file (ink).
 * PENDING APPROVAL: not used on public pages until the owner approves the
 * side-by-side comparison in docs/brand/logo-comparison.png.
 */
export function LogoEmblem({ className, size = 160 }: { className?: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG, no optimization needed
    <img
      src="/brand/ayra-logo-circle.svg"
      alt="Ayra Pilates & Fisioterapia"
      width={size}
      height={size}
      className={cn('select-none', className)}
    />
  )
}

export function Wordmark({ className, height = 28 }: { className?: string; height?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG, no optimization needed
    <img
      src="/brand/ayra-wordmark.svg"
      alt="Ayra"
      height={height}
      width={Math.round(height * (857 / 235))}
      className={cn('select-none', className)}
    />
  )
}
