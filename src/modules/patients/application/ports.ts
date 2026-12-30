import type { Result } from '@/shared/errors'
import type { DuplicateCandidate } from '../domain/duplicates'
import type { PatientInput, PatientOrigin } from './schemas'

export type PatientFields = {
  readonly fullName: string
  readonly email: string | null
  readonly phoneE164: string | null
  readonly birthDate: string | null
  readonly origin: PatientOrigin | null
}

/** CPF after encryption (ADR-0006): ciphertext, key version and blind index. */
export type SealedCpf = { readonly enc: Buffer; readonly keyVersion: number; readonly hmac: Buffer }

export type CpfVault = {
  seal(cpf: string, clinicId: string, rowId: string): SealedCpf
  open(enc: Buffer, clinicId: string, rowId: string): string
  index(cpf: string): Buffer
}

export type PatientRepository = {
  duplicates(f: PatientFields & { cpfHmac: Buffer | null }): Promise<DuplicateCandidate[]>
  insert(id: string, f: PatientFields, cpf: SealedCpf | null): Promise<Result<{ id: string }>>
  /** `cpf` undefined keeps the stored value; null clears it. */
  update(
    id: string,
    expectedVersion: number,
    f: PatientFields,
    cpf: SealedCpf | null | undefined,
  ): Promise<Result<{ version: number }>>
}

export const toFields = (i: PatientInput): PatientFields => ({
  fullName: i.fullName,
  email: i.email,
  phoneE164: i.phone,
  birthDate: i.birthDate,
  origin: i.origin,
})
