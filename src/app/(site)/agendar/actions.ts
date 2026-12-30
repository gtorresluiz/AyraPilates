'use server'
import { redirect, unstable_rethrow } from 'next/navigation'
import {
  bookingTokenHash,
  fieldErrors,
  publicBookingSchema,
  publicCancel,
  publicReschedule,
  rescheduleSchema,
} from '@/modules/scheduling'
import { messageFor, UNEXPECTED_ERROR_MESSAGE, type AppError } from '@/shared/errors'
import { correlationId } from '@/shared/http/request-context'
import { logger } from '@/shared/logger'
import { allow, bookOnline, gateway, managePath } from '../../_lib/public-booking'

/** Serializable answer of the public forms. The values echo only what was typed. */
export type PublicFormState = {
  status: 'idle' | 'error' | 'success'
  message?: string
  fields?: Record<string, string>
  values?: Record<string, string>
  suggestions?: { iso: string; label: string }[]
  correlationId?: string
}

const text = (form: FormData, key: string) => {
  const v = form.get(key)
  return typeof v === 'string' ? v : ''
}

function explain(e: AppError, timeZone = 'America/Sao_Paulo'): PublicFormState {
  const reason = e.details?.reason
  let message = messageFor(e.code)
  if (e.code === 'SLOT_TAKEN') message = 'Esse horário acabou de ser reservado por outra pessoa.'
  if (reason === 'too_many_pending') {
    message =
      'Já existem dois pedidos aguardando confirmação para este contato. Aguarde a resposta da clínica ou fale pelo WhatsApp.'
  }
  if (reason === 'antibot')
    message = 'Não conseguimos confirmar que o pedido veio de uma pessoa. Tente de novo.'
  if (reason === 'min_lead' || reason === 'max_lead' || reason === 'outside') {
    message = 'Esse horário está fora do prazo para agendar pelo site.'
  }
  const raw = e.details?.suggestions
  const fmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
  const suggestions = Array.isArray(raw)
    ? (raw as string[]).map((iso) => ({ iso, label: fmt.format(new Date(iso)) }))
    : undefined
  return { status: 'error', message, ...(suggestions?.length ? { suggestions } : {}) }
}

async function guarded(
  route: string,
  fn: () => Promise<PublicFormState>,
): Promise<PublicFormState> {
  try {
    return await fn()
  } catch (e) {
    unstable_rethrow(e)
    const cid = await correlationId()
    logger.error('public action failed', {
      correlationId: cid,
      route,
      errorName: e instanceof Error ? e.name : 'unknown',
    })
    return { status: 'error', message: UNEXPECTED_ERROR_MESSAGE, correlationId: cid }
  }
}

export async function bookPublicAction(
  _prev: PublicFormState,
  form: FormData,
): Promise<PublicFormState> {
  let target: string | null = null
  const values = {
    fullName: text(form, 'fullName'),
    phone: text(form, 'phone'),
    email: text(form, 'email'),
  }
  const state = await guarded('agendar', async () => {
    const parsed = publicBookingSchema.safeParse({
      ...values,
      acceptTerms: form.get('acceptTerms') === 'on',
      serviceId: text(form, 'serviceId'),
      professionalId: text(form, 'professionalId'),
      startsAt: text(form, 'startsAt'),
      turnstileToken: text(form, 'cf-turnstile-response') || undefined,
    })
    if (!parsed.success) {
      return {
        status: 'error',
        message: 'Confira os campos destacados.',
        fields: fieldErrors(parsed.error),
        values,
      }
    }
    const key = text(form, 'idempotencyKey')
    if (key.length < 8) return { status: 'error', message: messageFor('VALIDATION'), values }
    const r = await bookOnline(parsed.data, key)
    if (!r.ok) return { ...explain(r.error), values }
    if (!r.value.token) {
      return { status: 'success', message: 'Seu pedido já foi registrado.' }
    }
    target = `${managePath(r.value.token)}?novo=1`
    return { status: 'success' }
  })
  if (target) redirect(target)
  return state
}

export async function cancelPublicAction(token: string): Promise<PublicFormState> {
  return guarded('agendar/cancelar', async () => {
    const hash = bookingTokenHash(token)
    if (!hash || !(await allow('manage')))
      return explain({ code: hash ? 'RATE_LIMITED' : 'NOT_FOUND' })
    const { gw } = await gateway()
    const r = await publicCancel(gw, hash)
    if (!r.ok) {
      if (r.error.code === 'TOO_LATE_TO_CANCEL') {
        return {
          status: 'error',
          message: 'O prazo para cancelar pelo site já passou. Fale com a clínica pelo WhatsApp.',
        }
      }
      return explain(r.error)
    }
    return { status: 'success', message: 'Horário cancelado. Se quiser, agende outro.' }
  })
}

export async function reschedulePublicAction(
  token: string,
  timeZone: string,
  _prev: PublicFormState,
  form: FormData,
): Promise<PublicFormState> {
  let moved = false
  const state = await guarded('agendar/remarcar', async () => {
    const hash = bookingTokenHash(token)
    if (!hash) return explain({ code: 'NOT_FOUND' })
    if (!(await allow('manage'))) return explain({ code: 'RATE_LIMITED' })
    const parsed = rescheduleSchema.safeParse({ startsAt: text(form, 'startsAt') })
    if (!parsed.success) return { status: 'error', message: 'Escolha um novo horário.' }
    const { gw } = await gateway()
    const r = await publicReschedule(gw, new Date(), hash, new Date(parsed.data.startsAt))
    if (!r.ok) {
      if (r.error.code === 'TOO_LATE_TO_CANCEL') {
        return {
          status: 'error',
          message: 'O prazo para remarcar pelo site já passou. Fale com a clínica pelo WhatsApp.',
        }
      }
      return explain(r.error, timeZone)
    }
    moved = true
    return { status: 'success' }
  })
  if (moved) redirect(`${managePath(token)}?remarcado=1`)
  return state
}
