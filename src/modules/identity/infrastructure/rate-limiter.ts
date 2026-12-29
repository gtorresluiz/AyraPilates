import 'server-only'
import type { UserScopedDb } from '@/shared/db'
import { allowRequest } from '@/shared/security/rate-limit'
import type { RateLimiter } from '../application/ports'

export function postgresRateLimiter(db: UserScopedDb, correlationId: string): RateLimiter {
  return {
    allow: (buckets) =>
      allowRequest(
        db,
        correlationId,
        buckets.map(({ key, limit, windowSeconds }) => ({ key, rule: { limit, windowSeconds } })),
      ),
  }
}
