import { cn } from './cn'

/**
 * Vectorized brand marks (scripts/vectorize-logo.ts). Rendered as <img> so the
 * large path data is cached once; color comes from the file (ink).
 * Approved as the official mark on 2026-12-29 (side-by-side, IoU 96%).
 * Do not redraw: regenerate with the script if the source changes.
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
