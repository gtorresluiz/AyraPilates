import 'server-only'
import {
  bookingTokenHash,
  icsFile,
  newBookingToken,
  publicBook,
  publicManage,
  publicGateway,
  type ManageView,
  type PublicBookingInput,
} from '@/modules/scheduling'
import { fullAddress, CLINIC } from '@/content/clinic'
import { serverEnv } from '@/shared/config/env.server'
import { publicEnv } from '@/shared/config/env.public'
import { userDb } from '@/shared/db/client'
import { requestHash } from '@/shared/db/unit-of-work'
import { err, type Result } from '@/shared/errors'
import { correlationId, hashedClientIp, hashedIdentifier } from '@/shared/http/request-context'
import { logger } from '@/shared/logger'
import { allowRequest, type RateRule } from '@/shared/security/rate-limit'

/**
 * Adapter shared by the /agendar pages and api/v1: rate limits, antibot, the
 * use cases and the translation of their results. The visitor reaches the
 * database only through `publicGateway` (anon role, narrow functions).
 */

export async function gateway() {
  const cid = await correlationId()
  return { gw: publicGateway(userDb(), serverEnv().DEFAULT_CLINIC_SLUG, cid), cid }
}

const RULES = {
  /** Slot lists: generous, they only read. */
  slots: { limit: 120, windowSeconds: 600 },
  /** Bookings per IP and per contact (docs/security.md §3). */
  bookIp: { limit: 10, windowSeconds: 3600 },
  bookContact: { limit: 5, windowSeconds: 86_400 },
  /** Opening, moving or cancelling with a link: also slows token guessing. */
  manage: { limit: 30, windowSeconds: 600 },
} satisfies Record<string, RateRule>

export async function allow(kind: 'slots' | 'manage' | 'book', contact?: string): Promise<boolean> {
  const ip = await hashedClientIp()
  const cid = await correlationId()
  const buckets =
    kind === 'book'
      ? [
          { key: `pb:ip:${ip}`, rule: RULES.bookIp },
          ...(contact
            ? [{ key: `pb:c:${hashedIdentifier(contact)}`, rule: RULES.bookContact }]
            : []),
        ]
      : [{ key: `p${kind[0]}:ip:${ip}`, rule: RULES[kind] }]
  return allowRequest(userDb(), cid, buckets)
}

/**
 * Cloudflare Turnstile (ADR-0009). Required in production (env check);
 * without a secret (local, tests) the check is skipped.
 */
export async function humanEnough(token: string | undefined): Promise<boolean> {
  const secret = serverEnv().TURNSTILE_SECRET_KEY
  if (!secret) return true
  if (!token) return false
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    })
    const data = (await res.json()) as { success?: boolean }
    return data.success === true
  } catch {
    logger.warn('turnstile unreachable', {})
    return false
  }
}

export type OnlineBooking = {
  status: 'pending' | 'confirmed'
  startsAt: string
  endsAt: string
  holdExpiresAt: string | null
  serviceName: string
  token: string | null
}

/**
 * Books for a visitor. `idempotencyKey` comes from the form (one per screen)
 * or the Idempotency-Key header. A replay returns the first answer without a
 * new link (the token is never stored in clear).
 */
export async function bookOnline(
  input: PublicBookingInput,
  idempotencyKey: string,
): Promise<Result<OnlineBooking>> {
  if (!(await allow('book', input.phone))) return err('RATE_LIMITED')
  if (!(await humanEnough(input.turnstileToken))) return err('VALIDATION', { reason: 'antibot' })
  const { gw } = await gateway()
  const { token, hash } = newBookingToken()
  const body = {
    serviceId: input.serviceId,
    professionalId: input.professionalId,
    startsAt: new Date(input.startsAt).toISOString(),
    phone: input.phone,
    email: input.email,
    fullName: input.fullName,
  }
  const r = await publicBook(gw, new Date(), {
    serviceId: input.serviceId,
    professionalId: input.professionalId,
    startsAt: new Date(input.startsAt),
    fullName: input.fullName,
    phoneE164: input.phone,
    email: input.email,
    idempotencyKey,
    requestHash: requestHash(body),
    tokenHash: hash,
  })
  if (!r.ok) return r
  return {
    ok: true,
    value: {
      status: r.value.status,
      startsAt: r.value.startsAt,
      endsAt: r.value.endsAt,
      holdExpiresAt: r.value.holdExpiresAt,
      serviceName: r.value.serviceName,
      token: r.value.replayed ? null : token,
    },
  }
}

export const managePath = (token: string) => `/agendar/gerenciar/${token}`
export const manageUrl = (token: string) =>
  new URL(managePath(token), publicEnv.NEXT_PUBLIC_SITE_URL).toString()

/** What a visitor or an API client may see of a booking: no internal ids. */
export function publicView(v: ManageView) {
  return {
    serviceName: v.serviceName,
    professionalName: v.professionalName,
    status: v.status,
    startsAt: v.startsAt,
    endsAt: v.endsAt,
    holdExpiresAt: v.holdExpiresAt,
    cancelDeadline: v.cancelDeadline,
    canCancel: v.canCancel,
    canReschedule: v.canReschedule,
  }
}

export function bookingIcs(v: ManageView, token: string): string {
  return icsFile({
    uid: `${v.sessionId}@ayra`,
    start: new Date(v.startsAt),
    end: new Date(v.endsAt),
    stamp: new Date(),
    summary: `${v.serviceName}, ${CLINIC.shortName}`,
    location: fullAddress(),
    description:
      v.status === 'pending'
        ? 'Aguardando confirmação da clínica. Para remarcar ou cancelar, use o link.'
        : 'Para remarcar ou cancelar, use o link.',
    url: manageUrl(token),
    cancelled: v.status === 'cancelled',
  })
}

/** The `.ics` download for a token, or the right HTTP refusal. */
export async function icsResponse(token: string): Promise<Response> {
  const hash = bookingTokenHash(token)
  if (!hash) return new Response('Not found', { status: 404 })
  if (!(await allow('manage'))) return new Response('Too many requests', { status: 429 })
  const { gw } = await gateway()
  const b = await publicManage(gw, new Date(), hash)
  if (!b) return new Response('Not found', { status: 404 })
  return new Response(bookingIcs(b, token), {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename="ayra-horario.ics"',
      'cache-control': 'private, no-store',
      'referrer-policy': 'no-referrer',
    },
  })
}
