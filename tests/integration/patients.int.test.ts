import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createPatient,
  duplicatesOf,
  exportPatients,
  getPatient,
  patientInputSchema,
  patientRepository,
  searchPatients,
  updatePatient,
  type PatientScope,
} from '@/modules/patients'
import type { CpfVault } from '@/modules/patients/application/ports'
import { createFieldCrypto } from '@/shared/crypto'
import { admin, closeAll, createClinic, db, staff } from '../helpers/fixtures'

afterAll(closeAll)

const crypto = createFieldCrypto({
  keys: { 1: randomBytes(32) },
  activeVersion: 1,
  hmacKey: randomBytes(32),
})
const aad = (clinicId: string, rowId: string) => ({
  clinicId,
  table: 'patients',
  column: 'cpf_enc',
  rowId,
})
const vault: CpfVault = {
  seal: (cpf, c, r) => ({
    enc: crypto.encrypt(cpf, aad(c, r)),
    keyVersion: 1,
    hmac: crypto.blindIndex(cpf),
  }),
  open: (enc, c, r) => crypto.decrypt(enc, aad(c, r)),
  index: (cpf) => crypto.blindIndex(cpf),
}

const input = (over: Partial<Record<string, string>> = {}) =>
  patientInputSchema.parse({
    fullName: 'Paciente Teste',
    email: '',
    phone: '',
    birthDate: '',
    cpf: '',
    origin: '',
    ...over,
  })

describe('patients repository (as staff, under RLS)', () => {
  let clinic: string
  let scope: PatientScope
  let deps: Parameters<typeof createPatient>[0]

  beforeAll(async () => {
    clinic = await createClinic()
    const reception = await staff(clinic, 'receptionist')
    scope = { db: db(), claims: reception.claims, correlationId: randomUUID() }
    deps = { repo: patientRepository(scope), vault, newId: randomUUID }
  })

  it('creates with the CPF encrypted and bound to the row', async () => {
    const r = await createPatient(
      deps,
      { clinicId: clinic },
      input({ fullName: 'Conceição Araújo', phone: '11 90000-0101', cpf: '529.982.247-25' }),
      { confirmDuplicates: false },
    )
    if (!r.ok) throw new Error(r.error.code)
    const [row] = await admin()<{ cpf_enc: Buffer; cpf_key_version: number }[]>`
      select cpf_enc, cpf_key_version from public.patients where id = ${r.value.id}`
    expect(row!.cpf_key_version).toBe(1)
    expect(row!.cpf_enc.includes(Buffer.from('52998224725'))).toBe(false)
    expect(vault.open(row!.cpf_enc, clinic, r.value.id)).toBe('52998224725')
  })

  it('finds duplicates by CPF (blocking), phone and similar name', async () => {
    const sameCpf = await createPatient(
      deps,
      { clinicId: clinic },
      input({ fullName: 'Outra Pessoa', email: 'x@exemplo.test', cpf: '52998224725' }),
      { confirmDuplicates: true },
    )
    expect(sameCpf.ok).toBe(false)
    if (!sameCpf.ok) expect(duplicatesOf(sameCpf.error)[0]?.blocking).toBe(true)

    const similar = await createPatient(
      deps,
      { clinicId: clinic },
      input({ fullName: 'Conceicao Araujo', phone: '11 90000-0101' }),
      { confirmDuplicates: false },
    )
    expect(similar.ok).toBe(false)
    if (!similar.ok) {
      expect(duplicatesOf(similar.error)[0]?.reasons).toEqual(
        expect.arrayContaining(['phone', 'similar_name']),
      )
    }
  })

  it('searches without accents, by phone digits and by CPF', async () => {
    const byName = await searchPatients(scope, 'conceicao', 1, null)
    expect(byName.rows.map((r) => r.fullName)).toEqual(['Conceição Araújo'])
    const byPhone = await searchPatients(scope, '90000-0101', 1, null)
    expect(byPhone.total).toBe(1)
    const byCpf = await searchPatients(scope, '', 1, vault.index('52998224725'))
    expect(byCpf.total).toBeGreaterThanOrEqual(1)
  })

  it('a stale version updates nothing (STALE_VERSION)', async () => {
    const created = await createPatient(
      deps,
      { clinicId: clinic },
      input({ fullName: 'Paciente Versão', email: 'v@exemplo.test' }),
      { confirmDuplicates: true },
    )
    if (!created.ok) throw new Error(created.error.code)
    const id = created.value.id
    const first = await updatePatient(
      deps,
      { clinicId: clinic },
      id,
      1,
      input({ fullName: 'Paciente Versão', email: 'v2@exemplo.test' }),
      { keepCpf: true },
    )
    expect(first).toEqual({ ok: true, value: { version: 2 } })
    const second = await updatePatient(
      deps,
      { clinicId: clinic },
      id,
      1,
      input({ fullName: 'Paciente Versão', email: 'v3@exemplo.test' }),
      { keepCpf: true },
    )
    expect(second.ok || second.error.code).toBe('STALE_VERSION')
    const missing = await updatePatient(
      deps,
      { clinicId: clinic },
      randomUUID(),
      1,
      input({ email: 'z@exemplo.test' }),
      { keepCpf: true },
    )
    expect(missing.ok || missing.error.code).toBe('NOT_FOUND')
  })

  it('the export is audited in the same transaction', async () => {
    const owner = await staff(clinic, 'owner')
    const correlationId = randomUUID()
    const rows = await exportPatients({ db: db(), claims: owner.claims, correlationId })
    expect(rows.length).toBeGreaterThanOrEqual(2)
    expect(rows.every((r) => r.cpfEnc === null)).toBe(true)
    const [audit] = await admin()<{ action: string; actor_user_id: string }[]>`
      select action, actor_user_id from public.audit_log where correlation_id = ${correlationId}`
    expect(audit).toEqual({ action: 'export', actor_user_id: owner.userId })
  })

  it('a therapist outside the care team cannot read the record', async () => {
    const therapist = await staff(clinic, 'therapist')
    const [any] = await admin()<{ id: string }[]>`
      select id from public.patients where clinic_id = ${clinic} limit 1`
    const seen = await getPatient(
      { db: db(), claims: therapist.claims, correlationId: randomUUID() },
      any!.id,
    )
    expect(seen).toBeNull()
  })
})
