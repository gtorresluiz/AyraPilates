import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Refreshes the auth cookies once per navigation (avoids racing refreshes of
 * single-use refresh tokens across parallel server requests). Validation of
 * the token for authorization happens again in the server, close to the data.
 */
export async function refreshSupabaseSession(
  request: NextRequest,
  requestHeaders: Headers,
  response: NextResponse,
): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return response

  let out = response
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        out = NextResponse.next({ request: { headers: requestHeaders } })
        for (const { name, value, options } of cookiesToSet) out.cookies.set(name, value, options)
        for (const [k, v] of Object.entries(headers ?? {})) out.headers.set(k, v)
      },
    },
  })
  try {
    await supabase.auth.getClaims()
  } catch {
    // Auth unreachable: let the page decide (it will redirect to login).
  }
  return out
}
