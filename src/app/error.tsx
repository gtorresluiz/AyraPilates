'use client'
import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'
import { Button, ErrorState } from '@/shared/ui'

export default function RouteError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <ErrorState
        title="Não foi possível carregar esta página."
        {...(error.digest ? { correlationId: error.digest } : {})}
        retry={<Button onClick={() => retry()}>Tentar de novo</Button>}
      />
    </main>
  )
}
