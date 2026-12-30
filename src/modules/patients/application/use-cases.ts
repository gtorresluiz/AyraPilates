import { err, type Result } from '@/shared/errors'
import { classifyDuplicates, type DuplicateMatch } from '../domain/duplicates'
import { toFields, type CpfVault, type PatientRepository } from './ports'
import type { PatientInput } from './schemas'

type Deps = {
  repo: PatientRepository
  /** Absent when the encryption keys are not configured: CPF is then refused. */
  vault: CpfVault | null
  newId: () => string
}
type Actor = { clinicId: string }

/**
 * Registers a patient. Possible duplicates are shown first and need an
 * explicit "register anyway"; the same CPF is never accepted twice (the
 * database also enforces it). The matches go in `error.details.duplicates`.
 */
export async function createPatient(
  deps: Deps,
  actor: Actor,
  input: PatientInput,
  opts: { confirmDuplicates: boolean },
): Promise<Result<{ id: string }>> {
  if (input.cpf && !deps.vault) return err('VALIDATION', { field: 'cpf', reason: 'no_keys' })
  const fields = toFields(input)
  const cpfHmac = input.cpf && deps.vault ? deps.vault.index(input.cpf) : null
  const matches = classifyDuplicates(await deps.repo.duplicates({ ...fields, cpfHmac }))
  if (matches.some((m) => m.blocking) || (matches.length > 0 && !opts.confirmDuplicates)) {
    return err('CONFLICT', { reason: 'duplicates', duplicates: matches })
  }
  const id = deps.newId()
  const sealed = input.cpf && deps.vault ? deps.vault.seal(input.cpf, actor.clinicId, id) : null
  return deps.repo.insert(id, fields, sealed)
}

/** Edits with optimistic concurrency: a stale version is `STALE_VERSION`. */
export async function updatePatient(
  deps: Deps,
  actor: Actor,
  id: string,
  expectedVersion: number,
  input: PatientInput,
  opts: { keepCpf: boolean },
): Promise<Result<{ version: number }>> {
  if (input.cpf && !deps.vault) return err('VALIDATION', { field: 'cpf', reason: 'no_keys' })
  const cpf = opts.keepCpf
    ? undefined
    : input.cpf && deps.vault
      ? deps.vault.seal(input.cpf, actor.clinicId, id)
      : null
  return deps.repo.update(id, expectedVersion, toFields(input), cpf)
}

export function duplicatesOf(e: { details?: Readonly<Record<string, unknown>> }): DuplicateMatch[] {
  const d = e.details?.duplicates
  return Array.isArray(d) ? (d as DuplicateMatch[]) : []
}
