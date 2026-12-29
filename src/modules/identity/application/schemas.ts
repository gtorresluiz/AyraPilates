import { z } from 'zod'

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Informe um e-mail válido, por exemplo nome@exemplo.com.' }))

export const signInSchema = z.object({
  email,
  password: z.string().min(1, { error: 'Informe a senha.' }).max(200),
  next: z.string().max(500).optional(),
})

export const passwordResetSchema = z.object({ email })

/** NIST-style: length over composition rules; leaked-password check is done by Supabase Auth. */
export const newPasswordSchema = z
  .object({
    password: z.string().min(12, { error: 'Use pelo menos 12 caracteres.' }).max(200),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    error: 'As senhas não são iguais.',
    path: ['confirm'],
  })

export const totpCodeSchema = z.object({
  factorId: z.string().min(1),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: 'O código tem 6 números.' }),
})

export const inviteSchema = z.object({
  email,
  fullName: z.string().trim().min(2, { error: 'Informe o nome completo.' }).max(200),
  role: z.enum(['owner', 'receptionist', 'therapist']),
  crefito: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9]{1,7}-?[A-Z]?$/, { error: 'CREFITO no formato 123456-F.' })
    .optional()
    .or(z.literal('').transform(() => undefined)),
})

export type SignInInput = z.infer<typeof signInSchema>
export type InviteInput = z.infer<typeof inviteSchema>

/** Field errors as { field: message } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form'
    out[key] ??= issue.message
  }
  return out
}
