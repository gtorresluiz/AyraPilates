import * as Sentry from '@sentry/nextjs'
import { sentryOptions } from '@/shared/observability/sentry-options'

export function register() {
  // Same options on the Node.js and edge runtimes.
  Sentry.init(sentryOptions(process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN))
}

/** Errors in Server Components, route handlers and Server Actions. */
export const onRequestError = Sentry.captureRequestError
