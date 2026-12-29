'use client'
import { reportClientError } from '@/shared/observability/report-client'
import { useEffect } from 'react'
import './globals.css'

/** Last-resort boundary (replaces the root layout). Shows a support code. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    reportClientError(error)
  }, [error])
  return (
    <html lang="pt-BR">
      <body className="bg-surface text-ink">
        <main className="mx-auto flex max-w-prose flex-col gap-4 px-6 py-20">
          <h1 className="text-3xl">Algo deu errado do nosso lado.</h1>
          <p className="text-ink-muted">Recarregue a página. Se continuar, avise a clínica.</p>
          {error.digest ? (
            <p className="text-xs text-ink-muted">
              Código para suporte: <code className="select-all">{error.digest}</code>
            </p>
          ) : null}
        </main>
      </body>
    </html>
  )
}
