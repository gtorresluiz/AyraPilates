import type { ReactNode } from 'react'
import { cn } from './cn'

type Tone = 'info' | 'success' | 'warning' | 'error'

const TONES: Record<Tone, { bar: string; label: string }> = {
  info: { bar: 'bg-info', label: 'Informação' },
  success: { bar: 'bg-sucesso', label: 'Pronto' },
  warning: { bar: 'bg-alerta', label: 'Atenção' },
  error: { bar: 'bg-erro', label: 'Erro' },
}

/**
 * Inline message. A vertical bar plus a written label carry the tone, so color
 * is never the only cue. Errors are announced (role=alert); others politely.
 */
export function Notice({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: Tone
  title?: string
  children?: ReactNode
  className?: string
}) {
  const t = TONES[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex gap-3 bg-surface-muted py-3 pr-4', className)}
    >
      <span aria-hidden="true" className={cn('w-1 shrink-0', t.bar)} />
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-medium">
          <span className="sr-only">{t.label}: </span>
          {title ?? t.label}
        </p>
        {children ? <div className="text-ink-muted">{children}</div> : null}
      </div>
    </div>
  )
}
