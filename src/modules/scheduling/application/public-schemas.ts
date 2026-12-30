import { z } from 'zod'
import { toE164 } from '@/modules/patients'

/**
 * Inputs of the public booking (site form and api/v1). No health question,
 * ever: name, phone, optional e-mail and the acceptance of the terms.
 */

const isoInstant = z.iso.datetime({ offset: true })

export const publicContactSchema = z.object({
  fullName: z
    .string()
    .transform((v) => v.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(2, 'Informe seu nome.').max(200, 'Nome muito longo.')),
  phone: z
    .string()
    .transform((v) => toE164(v))
    .pipe(z.string({ error: 'Informe um celular com DDD.' })),
  email: z
    .string()
    .optional()
    .transform((v) => v?.trim().toLowerCase() || null)
    .pipe(z.email('E-mail inválido.').max(254).nullable()),
  acceptTerms: z.literal(true, {
    error: 'É preciso aceitar os termos e a política de privacidade.',
  }),
})

export const publicBookingSchema = publicContactSchema.extend({
  serviceId: z.uuid(),
  professionalId: z
    .union([z.literal(''), z.uuid()])
    .optional()
    .transform((v) => v || null),
  startsAt: isoInstant,
  turnstileToken: z.string().max(4096).optional(),
})

export type PublicBookingInput = z.output<typeof publicBookingSchema>

export const availabilityQuerySchema = z.object({
  service: z.uuid(),
  professional: z.uuid().optional(),
  from: z.iso.date(),
  days: z.coerce.number().int().min(1).max(14).default(7),
})

export const rescheduleSchema = z.object({ startsAt: isoInstant })

/** Field errors for the form, keyed by field name. */
export function fieldErrors(e: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of e.issues) {
    const k = String(i.path[0] ?? 'form')
    out[k] ??= i.message
  }
  return out
}
