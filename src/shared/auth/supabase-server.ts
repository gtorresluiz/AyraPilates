import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { io } from 'next/cache'
import { cookies } from 'next/headers'
import { publicEnv } from '@/shared/config/env.public'

/**
 * Supabase client bound to the request cookies (publishable key, user session).
 * In Server Components cookies are read-only: refreshes happen in the proxy and
 * in Server Actions/route handlers, where setAll can write.
 */
export async function supabaseServer() {
  const store = await cookies()
  // The client reads the clock as it loads the session (token expiry), so it
  // is built per request, never in a prerendered shell.
  await io()
  return createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) store.set(name, value, options)
          } catch {
            // Called from a Server Component: the proxy already refreshed the session.
          }
        },
      },
    },
  )
}
