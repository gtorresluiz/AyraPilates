import { type NextRequest, NextResponse } from 'next/server'
import { safeAdminRedirect } from '@/shared/auth/access'
import { supabaseServer } from '@/shared/auth/supabase-server'

const TYPES = new Set(['recovery', 'invite', 'email', 'email_change'] as const)
type OtpType = typeof TYPES extends Set<infer T> ? T : never

/**
 * Landing for links e-mailed by Supabase Auth (recovery, invite). Exchanges
 * the one-time token hash for a session, then continues to an /admin path.
 * The e-mail templates must point here with token_hash and type.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as OtpType | null
  const fallback = type === 'invite' || type === 'recovery' ? '/admin/nova-senha' : '/admin'
  const next = url.searchParams.has('next')
    ? safeAdminRedirect(url.searchParams.get('next'))
    : fallback

  if (tokenHash && type && TYPES.has(type)) {
    const supabase = await supabaseServer()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    if (!error) return NextResponse.redirect(new URL(next, url.origin))
  }
  return NextResponse.redirect(new URL('/admin/entrar?erro=link', url.origin))
}
