import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { extendAllSeries } from '@/modules/scheduling'
import { serverEnv } from '@/shared/config/env.server'
import { logger } from '@/shared/logger'

/** Called daily by pg_cron through pg_net (ADR-0007), with the job secret. */
export async function POST(req: Request) {
  const given = createHash('sha256')
    .update(req.headers.get('authorization') ?? '')
    .digest()
  const expected = createHash('sha256').update(`Bearer ${serverEnv().JOB_SECRET}`).digest()
  if (!timingSafeEqual(given, expected)) return new Response(null, { status: 401 })
  const correlationId = randomUUID()
  const report = await extendAllSeries(correlationId, new Date())
  logger.info('extend-series done', { correlationId, ...report })
  return Response.json(report, { headers: { 'cache-control': 'no-store' } })
}
