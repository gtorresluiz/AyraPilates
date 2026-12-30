/**
 * Security headers for every response (docs/security.md §4). Pure module: it
 * is imported by next.config.ts at build time.
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN ?? ''
/** Turnstile (ADR-0009) only when configured: its script, frame and calls. */
const TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  ? 'https://challenges.cloudflare.com'
  : ''

export function contentSecurityPolicy(dev: boolean, nonce?: string): string {
  const supabase = SUPABASE_URL ? new URL(SUPABASE_URL).origin : ''
  const sentry = SENTRY_DSN ? new URL(SENTRY_DSN).origin : ''
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Nonce + strict-dynamic: only scripts rendered by us run (ADR-0011).
    // React needs eval in development for error overlays.
    'script-src': [
      "'self'",
      ...(nonce ? [`'nonce-${nonce}'`, "'strict-dynamic'"] : []),
      ...(dev ? ["'unsafe-eval'"] : []),
      ...(TURNSTILE ? [TURNSTILE] : []),
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'connect-src': [
      "'self'",
      supabase,
      supabase.replace('https://', 'wss://'),
      sentry,
      TURNSTILE,
    ].filter(Boolean),
    'frame-src': TURNSTILE ? [TURNSTILE] : ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  }
  const policy = Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ')
  return dev ? policy : `${policy}; upgrade-insecure-requests`
}

/** Static headers (CSP is set per request by the proxy, with a nonce). */
export function securityHeaders(dev: boolean): { key: string; value: string }[] {
  const headers = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    },
  ]
  if (!dev) {
    // preload only after the custom domain is in place (docs/security.md).
    headers.push({ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' })
  }
  return headers
}
