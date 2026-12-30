import 'server-only'
import { z } from 'zod'
import { publicEnvSchema } from './env.public'

const base64Key32 = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'deve ser base64 de 32 bytes')

/**
 * Server-side environment. Validated once, on first import. A missing or
 * malformed variable fails fast at boot with the variable name (never the value).
 */
const serverEnvSchema = publicEnvSchema.extend({
  APP_ENV: z.enum(['local', 'test', 'preview', 'production']),
  /** Login role `app_user`: can only assume `authenticated`; subject to RLS. */
  DATABASE_URL: z.url(),
  /** Privileged role. Jobs, scripts and api/internal only (lint-enforced). */
  DATABASE_SERVICE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().min(20),
  DEFAULT_CLINIC_SLUG: z.string().regex(/^[a-z0-9-]+$/),
  JOB_SECRET: z.string().min(32),
  /** Secret used to derive the daily salt for hashing IPs in rate limiting. */
  IP_HASH_SECRET: z.string().min(32),
  FIELD_ENCRYPTION_KEYS: z
    .string()
    .transform((raw, ctx) => {
      try {
        return z.record(z.string().regex(/^\d+$/), base64Key32).parse(JSON.parse(raw))
      } catch {
        ctx.addIssue({ code: 'custom', message: 'JSON {"1":"<base64 32 bytes>"} inválido' })
        return z.NEVER
      }
    })
    .optional(),
  FIELD_ENCRYPTION_ACTIVE_VERSION: z.coerce.number().int().positive().optional(),
  CPF_HMAC_KEY: base64Key32.optional(),
  SENTRY_DSN: z.url().optional(),
  RESEND_API_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
})

export type ServerEnv = z.infer<typeof serverEnvSchema>

function load(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env)
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Variáveis de ambiente inválidas:\n  ${names.join('\n  ')}`)
  }
  const env = parsed.data
  if (env.APP_ENV === 'production' && (!env.FIELD_ENCRYPTION_KEYS || !env.CPF_HMAC_KEY)) {
    throw new Error('Produção exige FIELD_ENCRYPTION_KEYS e CPF_HMAC_KEY')
  }
  // ADR-0009: the public booking is open to anyone; production needs the antibot.
  if (
    env.APP_ENV === 'production' &&
    (!env.TURNSTILE_SECRET_KEY || !env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)
  ) {
    throw new Error('Produção exige TURNSTILE_SECRET_KEY e NEXT_PUBLIC_TURNSTILE_SITE_KEY')
  }
  return env
}

let cached: ServerEnv | undefined

export function serverEnv(): ServerEnv {
  cached ??= load()
  return cached
}
