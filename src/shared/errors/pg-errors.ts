import { err, type Err } from './result'
import type { AppErrorCode } from './codes'

/**
 * Maps database constraint violations to domain codes. The constraint is the
 * guarantee; the application check before it only gives a better message.
 * Unknown violations return `undefined` and surface as unexpected errors.
 */
const BY_CONSTRAINT: Readonly<Record<string, AppErrorCode>> = {
  allocations_no_overlap: 'SLOT_TAKEN',
  sessions_capacity_check: 'CAPACITY_REACHED',
  enrollments_patient_no_overlap: 'PATIENT_OVERLAP',
  enrollments_one_per_session: 'PATIENT_OVERLAP',
  working_hours_no_overlap: 'CONFLICT',
  idempotency_keys_pkey: 'IDEMPOTENCY_CONFLICT',
}

/** Codes our triggers may raise as `app:<CODE> ...` with errcode P0001. */
const RAISABLE: ReadonlySet<AppErrorCode> = new Set<AppErrorCode>([
  'VALIDATION',
  'FORBIDDEN',
  'INVALID_TRANSITION',
  'SLOT_TAKEN',
  'CAPACITY_REACHED',
  'INSUFFICIENT_CREDIT',
  'NOT_FOUND',
  'CONFLICT',
  'OUTSIDE_WORKING_HOURS',
  'TOO_LATE_TO_CANCEL',
  'IDEMPOTENCY_CONFLICT',
])

type PgFields = { code?: unknown; constraint_name?: unknown; message?: unknown }

/** Drizzle wraps driver errors in `cause`; walk the chain to the Postgres error. */
function findPgError(e: unknown): PgFields | undefined {
  let cur: unknown = e
  for (let i = 0; i < 5 && typeof cur === 'object' && cur !== null; i++) {
    const c = cur as PgFields & { cause?: unknown }
    if (typeof c.code === 'string' && /^[0-9A-Z]{5}$/.test(c.code)) return c
    cur = c.cause
  }
  return undefined
}

export function mapPgError(e: unknown): Err | undefined {
  const pg = findPgError(e)
  if (!pg) return undefined
  if (typeof pg.constraint_name === 'string') {
    const mapped = BY_CONSTRAINT[pg.constraint_name]
    if (mapped) return err(mapped)
  }
  if (pg.code === 'P0001' && typeof pg.message === 'string') {
    // `app:CODE` or `app:CODE reason_word`: a single snake_case word is a reason.
    const m = /^app:([A-Z_]+)(?: ([a-z_]+)$)?/.exec(pg.message)
    const code = m?.[1] as AppErrorCode | undefined
    if (code && RAISABLE.has(code)) return err(code, m?.[2] ? { reason: m[2] } : undefined)
  }
  if (pg.code === '23505') return err('CONFLICT')
  if (pg.code === '42501') return err('FORBIDDEN')
  return undefined
}
