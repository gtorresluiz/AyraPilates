/** Reports a client-side error to Sentry when configured; loads nothing otherwise. */
export function reportClientError(error: unknown): void {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return
  void import('@sentry/nextjs').then((Sentry) => Sentry.captureException(error))
}
