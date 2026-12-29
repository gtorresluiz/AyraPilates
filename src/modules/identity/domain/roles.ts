import { err, ok, type Result } from '@/shared/errors'

export type StaffRole = 'owner' | 'receptionist' | 'therapist'

export const ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  owner: 'Responsável',
  receptionist: 'Recepção',
  therapist: 'Fisioterapeuta',
}

/** Only the owner manages the team (docs/security.md §1). */
export function canManageTeam(actorRoles: readonly StaffRole[]): boolean {
  return actorRoles.includes('owner')
}

/** A therapist signs clinical records, so a CREFITO is mandatory. */
export function validateNewMember(input: {
  role: StaffRole
  crefito?: string | undefined
}): Result<true> {
  if (input.role === 'therapist' && !input.crefito) {
    return err('VALIDATION', { field: 'crefito', reason: 'required_for_therapist' })
  }
  return ok(true)
}
