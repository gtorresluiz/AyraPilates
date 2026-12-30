import 'server-only'
import { NextResponse } from 'next/server'
import { publicEnv } from '@/shared/config/env.public'
import { messageFor, type AppError, type AppErrorCode } from '@/shared/errors'

/**
 * HTTP side of api/v1. Errors are RFC 9457 problem documents with the stable
 * code and a pt-BR message. This API carries no cookies and no session: the
 * authority to change a booking is the secret token in the path, so ambient
 * CSRF does not apply; mutations still refuse foreign origins and non-JSON
 * bodies (docs/security.md §4).
 */

const STATUS: Partial<Record<AppErrorCode, number>> = {
  VALIDATION: 422,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  IDEMPOTENCY_CONFLICT: 409,
  SLOT_TAKEN: 409,
  PATIENT_OVERLAP: 409,
  OUTSIDE_WORKING_HOURS: 409,
  TOO_LATE_TO_CANCEL: 409,
  INVALID_TRANSITION: 409,
  FORBIDDEN: 403,
}

const NO_STORE = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE })

export function problem(e: AppError, extra: Record<string, unknown> = {}) {
  const status = STATUS[e.code] ?? 500
  const suggestions = Array.isArray(e.details?.suggestions) ? e.details.suggestions : undefined
  const reason = typeof e.details?.reason === 'string' ? e.details.reason : undefined
  return NextResponse.json(
    {
      type: `https://ayra.invalid/problems/${e.code.toLowerCase()}`,
      title: e.code,
      status,
      code: e.code,
      detail: messageFor(e.code),
      ...(reason ? { reason } : {}),
      ...(suggestions ? { suggestions } : {}),
      ...extra,
    },
    { status, headers: { ...NO_STORE, 'content-type': 'application/problem+json' } },
  )
}

/** Refuses cross-site mutations: a present Origin must be ours; bodies must be JSON. */
export function checkMutation(req: Request, withBody: boolean): Response | null {
  const origin = req.headers.get('origin')
  if (origin) {
    const allowed = new Set([
      new URL(publicEnv.NEXT_PUBLIC_SITE_URL).origin,
      new URL(req.url).origin,
    ])
    if (!allowed.has(origin)) return problem({ code: 'FORBIDDEN' }, { reason: 'origin' })
  }
  if (withBody && !req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return problem({ code: 'VALIDATION' }, { reason: 'content_type' })
  }
  return null
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    return undefined
  }
}
