import * as Sentry from '@sentry/nextjs'
import { sentryOptions } from '@/shared/observability/sentry-options'

// Errors only: no replay, no tracing, no analytics (also on /admin and /conta).
Sentry.init({ ...sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN), integrations: [] })
