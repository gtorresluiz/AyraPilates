import type { ErrorEvent } from '@sentry/nextjs'
import { redact } from '@/shared/logger/redact'

/**
 * One policy for every runtime (docs/security.md §2): errors only, no PII,
 * no tracing, no replay, no console capture. Disabled without a DSN.
 * Events pass through the same redactor as logs before leaving the process.
 */
export function sentryOptions(dsn: string | undefined) {
  return {
    dsn,
    enabled: Boolean(dsn),
    sendDefaultPii: false,
    tracesSampleRate: undefined,
    beforeSend(event: ErrorEvent): ErrorEvent | null {
      // Drop the user block, cookies and query strings entirely.
      delete event.user
      if (event.request) {
        delete event.request.cookies
        delete event.request.data
        delete event.request.query_string
        if (event.request.url) event.request.url = event.request.url.split('?')[0]
        delete event.request.headers
      }
      return redact(event) as ErrorEvent
    },
    beforeBreadcrumb: () => null,
  }
}
