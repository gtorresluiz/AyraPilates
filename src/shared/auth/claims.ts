import { z } from 'zod'

/** The subset of verified JWT claims the app relies on. */
export const sessionClaimsSchema = z.object({
  sub: z.uuid(),
  role: z.literal('authenticated'),
  aal: z.enum(['aal1', 'aal2']).default('aal1'),
  session_id: z.uuid().optional(),
  clinic_id: z.uuid().optional(),
  email: z.string().optional(),
  /** Server-controlled (users cannot edit app_metadata). */
  app_metadata: z.object({ must_change_password: z.boolean().optional() }).optional(),
  exp: z.number(),
})

export type SessionClaims = z.infer<typeof sessionClaimsSchema>

export function parseClaims(raw: unknown): SessionClaims | null {
  const r = sessionClaimsSchema.safeParse(raw)
  return r.success ? r.data : null
}
