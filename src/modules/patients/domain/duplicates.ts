/**
 * Possible duplicates when registering a patient (docs/database.md §9):
 * same CPF, same phone, same e-mail, or a similar name with the same birth
 * date. The database finds candidates (trigram similarity); this decides
 * which reasons to show, strongest first.
 */
export type DuplicateReason = 'cpf' | 'phone' | 'email' | 'name_and_birth' | 'similar_name'

export type DuplicateCandidate = {
  readonly id: string
  readonly fullName: string
  readonly sameCpf: boolean
  readonly samePhone: boolean
  readonly sameEmail: boolean
  readonly sameBirthDate: boolean
  /** Trigram similarity of the accent-free names, 0–1. */
  readonly nameSimilarity: number
}

export type DuplicateMatch = {
  readonly id: string
  readonly fullName: string
  readonly reasons: readonly DuplicateReason[]
  /** A CPF match blocks the registration; the others ask for confirmation. */
  readonly blocking: boolean
}

export const SIMILAR_NAME = 0.6
export const SIMILAR_NAME_WITH_BIRTH = 0.35

export function classifyDuplicates(candidates: readonly DuplicateCandidate[]): DuplicateMatch[] {
  const out: DuplicateMatch[] = []
  for (const c of candidates) {
    const reasons: DuplicateReason[] = []
    if (c.sameCpf) reasons.push('cpf')
    if (c.samePhone) reasons.push('phone')
    if (c.sameEmail) reasons.push('email')
    if (c.sameBirthDate && c.nameSimilarity >= SIMILAR_NAME_WITH_BIRTH) {
      reasons.push('name_and_birth')
    } else if (c.nameSimilarity >= SIMILAR_NAME) {
      reasons.push('similar_name')
    }
    if (reasons.length > 0) {
      out.push({ id: c.id, fullName: c.fullName, reasons, blocking: c.sameCpf })
    }
  }
  const weight = (m: DuplicateMatch) => (m.blocking ? 100 : 0) + m.reasons.length
  return out.sort((a, b) => weight(b) - weight(a))
}

export const DUPLICATE_LABELS: Readonly<Record<DuplicateReason, string>> = {
  cpf: 'mesmo CPF',
  phone: 'mesmo telefone',
  email: 'mesmo e-mail',
  name_and_birth: 'nome parecido e mesma data de nascimento',
  similar_name: 'nome parecido',
}
