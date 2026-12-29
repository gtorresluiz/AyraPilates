import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { publicEnv } from '@/shared/config/env.public'
import { serverEnv } from '@/shared/config/env.server'

/**
 * PRIVILEGED Supabase Auth admin client (secret key). Used only by identity
 * infrastructure (invites, revocation of sessions) and scripts; lint-enforced.
 * Never import from components or anything that may reach the browser.
 */
export function supabaseAdmin() {
  return createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
