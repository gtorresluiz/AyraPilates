import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from './cn'

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string
  hint?: ReactNode
  error?: string
  id?: string
}

/**
 * Label above, hint and error tied to the input with aria-describedby,
 * aria-invalid on error. The error text starts with "Erro:" for screen readers
 * and is never conveyed by color alone (icon + text).
 */
export function TextField({
  label,
  hint,
  error,
  id,
  className,
  required,
  ...rest
}: TextFieldProps) {
  const auto = useId()
  const inputId = id ?? auto
  const hintId = hint ? `${inputId}-hint` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
        {required ? null : <span className="font-normal text-ink-muted"> (opcional)</span>}
      </label>
      {hint ? (
        <p id={hintId} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      <input
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        className={cn(
          'min-h-11 w-full rounded-xs border bg-surface-raised px-3 text-base text-ink',
          'placeholder:text-ink-muted/70',
          error ? 'border-erro border-2' : 'border-control-border',
          'focus-visible:border-ink',
        )}
        {...rest}
      />
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-erro">
          <ErrorGlyph />
          <span>
            <span className="sr-only">Erro: </span>
            {error}
          </span>
        </p>
      ) : null}
    </div>
  )
}

function ErrorGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-0.5 size-4 shrink-0">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M8 4.5v4.2M8 10.8v.7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}
