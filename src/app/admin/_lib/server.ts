import 'server-only'
import { unstable_rethrow } from 'next/navigation'
import { logger } from '@/shared/logger'
import { UNEXPECTED_ERROR_MESSAGE } from '@/shared/errors'
import type { FormState } from './form-state'

/** Text of a FormData entry, or '' (files and missing keys). */
export function text(form: FormData, key: string): string {
  const v = form.get(key)
  return typeof v === 'string' ? v : ''
}

/**
 * Runs an action body; any unexpected failure becomes a generic message plus
 * the correlation id. Next's redirect/notFound signals pass through.
 */
export async function guarded(
  correlationId: string,
  route: string,
  fn: () => Promise<FormState>,
): Promise<FormState> {
  try {
    return await fn()
  } catch (e) {
    unstable_rethrow(e)
    logger.error('action failed', {
      correlationId,
      route,
      errorName: e instanceof Error ? e.name : 'unknown',
    })
    return { status: 'error', message: UNEXPECTED_ERROR_MESSAGE, correlationId }
  }
}
