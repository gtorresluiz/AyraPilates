import { describe, expect, it, vi } from 'vitest'
import { ok } from '@/shared/errors'
import type { DuplicateCandidate } from '../domain/duplicates'
import type { CpfVault, PatientRepository } from './ports'
import { createPatient, duplicatesOf, updatePatient } from './use-cases'
import { patientInputSchema } from './schemas'

const input = (over: Record<string, string> = {}) =>
  patientInputSchema.parse({
    fullName: 'Paciente Teste',
    email: '',
    phone: '(11) 90000-0001',
    birthDate: '',
    cpf: '',
    origin: '',
    ...over,
  })

function repo(candidates: DuplicateCandidate[] = []): PatientRepository {
  return {
    duplicates: vi.fn(async () => candidates),
    insert: vi.fn(async (id: string) => ok({ id })),
    update: vi.fn(async () => ok({ version: 2 })),
  }
}

const vault: CpfVault = {
  seal: (cpf, clinicId, rowId) => ({
    enc: Buffer.from(`${clinicId}:${rowId}`),
    keyVersion: 1,
    hmac: Buffer.from(cpf),
  }),
  open: () => '52998224725',
  index: (cpf) => Buffer.from(cpf),
}

const candidate: DuplicateCandidate = {
  id: 'old',
  fullName: 'Paciente Teste',
  sameCpf: false,
  samePhone: true,
  sameEmail: false,
  sameBirthDate: false,
  nameSimilarity: 1,
}

describe('createPatient', () => {
  it('registers when there is no duplicate, sealing the CPF with the new row id', async () => {
    const r = repo()
    const out = await createPatient(
      { repo: r, vault, newId: () => 'new-id' },
      { clinicId: 'c1' },
      input({ cpf: '529.982.247-25' }),
      { confirmDuplicates: false },
    )
    expect(out).toEqual({ ok: true, value: { id: 'new-id' } })
    expect(r.insert).toHaveBeenCalledWith(
      'new-id',
      expect.objectContaining({ phoneE164: '+5511900000001' }),
      expect.objectContaining({ enc: Buffer.from('c1:new-id') }),
    )
  })

  it('asks for confirmation on a probable duplicate, then registers', async () => {
    const r = repo([candidate])
    const deps = { repo: r, vault, newId: () => 'n' }
    const first = await createPatient(deps, { clinicId: 'c1' }, input(), {
      confirmDuplicates: false,
    })
    expect(first.ok).toBe(false)
    if (!first.ok) expect(duplicatesOf(first.error)[0]?.reasons).toContain('phone')
    expect(r.insert).not.toHaveBeenCalled()
    const second = await createPatient(deps, { clinicId: 'c1' }, input(), {
      confirmDuplicates: true,
    })
    expect(second.ok).toBe(true)
  })

  it('never registers the same CPF twice, even when confirmed', async () => {
    const r = repo([{ ...candidate, sameCpf: true }])
    const out = await createPatient(
      { repo: r, vault, newId: () => 'n' },
      { clinicId: 'c1' },
      input({ cpf: '52998224725' }),
      { confirmDuplicates: true },
    )
    expect(out.ok || out.error.code).toBe('CONFLICT')
  })

  it('refuses a CPF when the encryption keys are missing (never stores it in clear)', async () => {
    const out = await createPatient(
      { repo: repo(), vault: null, newId: () => 'n' },
      { clinicId: 'c1' },
      input({ cpf: '52998224725' }),
      { confirmDuplicates: false },
    )
    expect(out.ok || out.error.code).toBe('VALIDATION')
  })
})

describe('updatePatient', () => {
  it('keeps, replaces or clears the CPF', async () => {
    const r = repo()
    const deps = { repo: r, vault, newId: () => 'x' }
    await updatePatient(deps, { clinicId: 'c1' }, 'p1', 3, input(), { keepCpf: true })
    expect(vi.mocked(r.update).mock.calls[0]?.[3]).toBeUndefined()
    await updatePatient(deps, { clinicId: 'c1' }, 'p1', 3, input(), { keepCpf: false })
    expect(vi.mocked(r.update).mock.calls[1]?.[3]).toBeNull()
    await updatePatient(deps, { clinicId: 'c1' }, 'p1', 3, input({ cpf: '52998224725' }), {
      keepCpf: false,
    })
    expect(vi.mocked(r.update).mock.calls[2]?.[3]).toMatchObject({ keyVersion: 1 })
  })
})

describe('patient input', () => {
  it('needs a phone or an e-mail', () => {
    const r = patientInputSchema.safeParse({
      fullName: 'Paciente Teste',
      email: '',
      phone: '',
      birthDate: '',
      cpf: '',
      origin: '',
    })
    expect(r.success).toBe(false)
  })

  it('rejects an invalid CPF and a future birth date', () => {
    expect(
      patientInputSchema.safeParse({ ...input(), phone: '11900000001', cpf: '123' }).success,
    ).toBe(false)
    const future = patientInputSchema.safeParse({
      fullName: 'Paciente Teste',
      email: 'a@exemplo.test',
      phone: '',
      birthDate: '2999-01-01',
      cpf: '',
      origin: '',
    })
    expect(future.success).toBe(false)
  })
})
