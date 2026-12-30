import type { ReactNode } from 'react'

/** Labeled native control for server-rendered forms. */
export function Field({
  label,
  hint,
  children,
  optional,
}: {
  label: string
  hint?: string
  children: ReactNode
  optional?: boolean
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">
        {label}
        {optional ? <span className="font-normal text-ink-muted"> (opcional)</span> : null}
      </span>
      {hint ? <span className="text-xs text-ink-muted">{hint}</span> : null}
      {children}
    </label>
  )
}

export const inputClass =
  'min-h-11 w-full rounded-xs border border-control-border bg-surface-raised px-3 text-base text-ink focus-visible:border-ink'
