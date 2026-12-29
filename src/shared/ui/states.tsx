import type { ReactNode } from 'react'
import { Spinner } from './spinner'

/** Every screen has these five states (docs/design-direction.md). */

export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-10 text-ink-muted">
      <Spinner />
      <span>{label}</span>
    </div>
  )
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="flex max-w-prose flex-col gap-3 border-t border-rule py-10">
      <h2 className="text-lg font-medium">{title}</h2>
      {children ? <div className="text-ink-muted">{children}</div> : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </section>
  )
}

export function ErrorState({
  title = 'Não foi possível carregar.',
  correlationId,
  retry,
}: {
  title?: string
  correlationId?: string
  retry?: ReactNode
}) {
  return (
    <section role="alert" className="flex max-w-prose flex-col gap-3 border-t-2 border-erro py-10">
      <h2 className="text-lg font-medium">{title}</h2>
      <p className="text-ink-muted">
        Tente de novo. Se continuar, avise a responsável pela clínica.
      </p>
      {correlationId ? (
        <p className="text-xs text-ink-muted">
          Código para suporte: <code className="tabular select-all">{correlationId}</code>
        </p>
      ) : null}
      {retry ? <div className="pt-2">{retry}</div> : null}
    </section>
  )
}

export function ForbiddenState({ children }: { children?: ReactNode }) {
  return (
    <section className="flex max-w-prose flex-col gap-3 border-t border-rule py-10">
      <h2 className="text-lg font-medium">Esta área não está disponível para o seu acesso.</h2>
      <p className="text-ink-muted">
        {children ??
          'Se você precisa dela, peça à responsável pela clínica para ajustar suas permissões.'}
      </p>
    </section>
  )
}
