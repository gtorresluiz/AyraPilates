/**
 * Removes personal data before anything leaves the process (logs, Sentry).
 * Two layers: known sensitive keys are dropped whatever their value, and string
 * values that look like e-mail, CPF or phone numbers are masked anywhere.
 */
const SENSITIVE_KEYS = new Set([
  'email',
  'phone',
  'phone_e164',
  'cpf',
  'name',
  'full_name',
  'fullname',
  'birth_date',
  'birthdate',
  'address',
  'notes',
  'note',
  'body',
  'content',
  'password',
  'token',
  'access_token',
  'refresh_token',
  'authorization',
  'cookie',
  'set-cookie',
  'otp',
  'code',
  'diagnosis',
  'history',
  'evolution',
])

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const CPF = /(?<![\w-])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\w-])/g
const PHONE = /(?<![\w-])(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?9?\d{4}[-\s]?\d{4}(?![\w-])/g
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g

export const REDACTED = '[redacted]'

export function redactString(value: string): string {
  return value
    .replace(JWT, REDACTED)
    .replace(EMAIL, REDACTED)
    .replace(CPF, REDACTED)
    .replace(PHONE, REDACTED)
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED
  if (typeof value === 'string') return redactString(value)
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1))
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) }
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? REDACTED : redact(v, depth + 1)
    }
    return out
  }
  return value
}
