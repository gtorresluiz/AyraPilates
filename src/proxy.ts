import { NextResponse, type NextRequest } from 'next/server'
import { contentSecurityPolicy } from '@/shared/security/headers'
import { refreshSupabaseSession } from '@/shared/auth/proxy-session'

/**
 * Runs before every page request:
 *  1. Generates a per-request nonce and the CSP that allows only our scripts.
 *  2. Refreshes the Supabase session cookie for /admin and /conta.
 * It never authorizes: pages, actions and RLS do (docs/architecture.md §6).
 */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64')
  const csp = contentSecurityPolicy(process.env.NODE_ENV !== 'production', nonce)

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('content-security-policy', csp)
  if (!requestHeaders.get('x-correlation-id'))
    requestHeaders.set('x-correlation-id', crypto.randomUUID())

  let response = NextResponse.next({ request: { headers: requestHeaders } })

  const path = request.nextUrl.pathname
  if (path.startsWith('/admin') || path.startsWith('/conta')) {
    response = await refreshSupabaseSession(request, requestHeaders, response)
  }

  response.headers.set('Content-Security-Policy', csp)
  response.headers.set('x-correlation-id', requestHeaders.get('x-correlation-id')!)
  return response
}

export const config = {
  matcher: [
    {
      source:
        '/((?!api|_next/static|_next/image|brand/|media/|favicon.ico|robots.txt|sitemap.xml).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
