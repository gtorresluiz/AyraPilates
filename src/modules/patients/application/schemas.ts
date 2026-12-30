import { z } from 'zod'
import { digits, isValidCpf, normalizeEmail, normalizeName, toE164 } from '../domain/documents'

export const PATIENT_ORIGINS = [
  'instagram',
  'indicacao',
  'google',
  'site',
  'passou_em_frente',
  'outro',
] as const
export type PatientOrigin = (typeof PATIENT_ORIGINS)[number]

export const ORIGIN_LABELS: Readonly<Record<PatientOrigin, string>> = {
  instagram: 'Instagram',
  indicacao: 'Indicação',
  google: 'Google',
  site: 'Site',
  passou_em_frente: 'Passou em frente',
  outro: 'Outro',
}

const optionalText = (v: string) => v.trim() || null

/** What the staff form sends. Everything arrives as text. */
export const patientInputSchema = z
  .object({
    fullName: z
      .string()
      .transform(normalizeName)
      .pipe(z.string().min(2, 'Informe o nome completo.').max(200, 'Nome longo demais.')),
    email: z
      .string()
      .transform(normalizeEmail)
      .pipe(z.email('E-mail inválido.').max(254).nullable()),
    phone: z.string().transform((v, ctx) => {
      if (!v.trim()) return null
      const e164 = toE164(v)
      if (!e164) {
        ctx.addIssue({ code: 'custom', message: 'Telefone inválido. Use DDD e número.' })
        return z.NEVER
      }
      return e164
    }),
    birthDate: z
      .string()
      .transform(optionalText)
      .pipe(z.iso.date('Data inválida.').nullable())
      .refine(
        (d) => d === null || (d > '1900-01-01' && d <= new Date().toISOString().slice(0, 10)),
        {
          message: 'Data de nascimento fora do intervalo.',
        },
      ),
    cpf: z
      .string()
      .transform((v) => digits(v) || null)
      .refine((v) => v === null || isValidCpf(v), { message: 'CPF inválido.' }),
    origin: z
      .union([z.enum(PATIENT_ORIGINS), z.literal('')])
      .transform((v) => (v === '' ? null : v)),
  })
  .refine((v) => v.email !== null || v.phone !== null, {
    message: 'Informe telefone ou e-mail para contato.',
    path: ['phone'],
  })

export type PatientInput = z.output<typeof patientInputSchema>

export const patientSearchSchema = z.object({
  q: z.string().trim().max(100).catch(''),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
})
