import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from './cn'
import { Spinner } from './spinner'

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger'
type Size = 'md' | 'lg'

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  /** Shows a spinner, keeps the width and blocks repeat clicks. */
  pending?: boolean
  pendingLabel?: string
  children: ReactNode
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-surface hover:bg-grafite active:translate-y-px',
  secondary:
    'bg-transparent text-ink border border-ink hover:bg-surface-muted active:translate-y-px',
  quiet:
    'bg-transparent text-accent underline underline-offset-4 decoration-1 hover:decoration-2 min-h-11 px-0',
  danger: 'bg-erro text-branco hover:brightness-110 active:translate-y-px',
}

const SIZES: Record<Size, string> = {
  md: 'min-h-11 px-5 text-sm',
  lg: 'min-h-13 px-7 text-base',
}

export function Button({
  variant = 'primary',
  size = 'md',
  pending = false,
  pendingLabel = 'Aguarde…',
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xs font-medium',
        'transition-[background-color,transform,filter] duration-(--duration-quick) ease-(--ease-carriage)',
        'disabled:cursor-not-allowed disabled:opacity-55',
        variant !== 'quiet' && SIZES[size],
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {pending ? (
        <>
          <Spinner />
          <span>{pendingLabel}</span>
        </>
      ) : (
        children
      )}
    </button>
  )
}
