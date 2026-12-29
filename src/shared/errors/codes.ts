/**
 * Stable, expected error codes. Adding a code requires a pt-BR message in
 * `messages.ts` (enforced by the `satisfies` there).
 */
export const APP_ERROR_CODES = [
  'VALIDATION',
  'UNAUTHENTICATED',
  'MFA_REQUIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'IDEMPOTENCY_CONFLICT',
  'STALE_VERSION',
  'INVALID_TRANSITION',
  'SLOT_TAKEN',
  'CAPACITY_REACHED',
  'PATIENT_OVERLAP',
  'OUTSIDE_WORKING_HOURS',
  'TOO_LATE_TO_CANCEL',
  'INSUFFICIENT_CREDIT',
  'CONFLICT',
] as const

export type AppErrorCode = (typeof APP_ERROR_CODES)[number]
