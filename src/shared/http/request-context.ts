import 'server-only'
import { createHmac, randomUUID } from 'node:crypto'
import { headers } from 'next/headers'
import { serverEnv } from '@/shared/config/env.server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Correlation id set by the proxy (or a fresh one), shown to users on errors. */
export async function correlationId(): Promise<string> {
  const h = (await headers()).get('x-correlation-id')
  return h && UUID.test(h) ? h : randomUUID()
}

/**
 * Client IP hashed with a salt that rotates daily (docs/security.md §2), so
 * rate-limit buckets never hold a raw IP. Vercel sets x-forwarded-for.
 */
export async function hashedClientIp(): Promise<string> {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  const day = new Date().toISOString().slice(0, 10)
  return createHmac('sha256', serverEnv().IP_HASH_SECRET)
    .update(`${day}|${ip}`)
    .digest('base64url')
    .slice(0, 22)
}

/** Stable keyed hash of an identifier (e-mail, phone) for rate-limit buckets. */
export function hashedIdentifier(value: string): string {
  return createHmac('sha256', serverEnv().IP_HASH_SECRET)
    .update(value.trim().toLowerCase())
    .digest('base64url')
    .slice(0, 22)
}
