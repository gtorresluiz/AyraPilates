import { sentryOptions } from '@/shared/observability/sentry-options'

// Errors only: no replay, no tracing, no analytics (also on /admin and /conta).
// The SDK is downloaded only when a DSN is configured (inlined at build time).
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
if (dsn) {
  void import('@sentry/nextjs').then((Sentry) =>
    Sentry.init({ ...sentryOptions(dsn), integrations: [] }),
  )
}
