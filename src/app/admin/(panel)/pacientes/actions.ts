'use server'
import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import {
  createPatient,
  cpfVault,
  DUPLICATE_LABELS,
  duplicatesOf,
  patientInputSchema,
  patientRepository,
  updatePatient,
} from '@/modules/patients'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { messageFor } from '@/shared/errors'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

export type PatientFormState = FormState & {
  duplicates?: { id: string; fullName: string; reasons: string }[]
  blocking?: boolean
}

const FIELDS = ['fullName', 'email', 'phone', 'birthDate', 'cpf', 'origin'] as const

function read(form: FormData) {
  return Object.fromEntries(FIELDS.map((k) => [k, text(form, k)])) as Record<
    (typeof FIELDS)[number],
    string
  >
}

/** Values echoed back to the form: never the CPF. */
const echo = (v: Record<string, string>) => ({ ...v, cpf: '' })

function invalid(
  issues: { path: PropertyKey[]; message: string }[],
  values: Record<string, string>,
) {
  const fields: Record<string, string> = {}
  for (const i of issues) {
    const k = String(i.path[0] ?? 'form')
    fields[k] ??= i.message
  }
  return {
    status: 'error' as const,
    message: messageFor('VALIDATION'),
    fields,
    values: echo(values),
  }
}

export async function createPatientAction(
  _prev: PatientFormState,
  form: FormData,
): Promise<PatientFormState> {
  const staff = await requireStaff()
  const values = read(form)
  let createdId: string | null = null
  const state = await guarded(staff.correlationId, 'admin/pacientes/novo', async () => {
    const parsed = patientInputSchema.safeParse(values)
    if (!parsed.success) return invalid(parsed.error.issues, values)
    const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
    const r = await createPatient(
      { repo: patientRepository(scope), vault: cpfVault(), newId: randomUUID },
      { clinicId: staff.clinicId },
      parsed.data,
      { confirmDuplicates: text(form, 'confirmDuplicates') === '1' },
    )
    if (!r.ok) {
      if (r.error.code === 'CONFLICT') {
        const matches = duplicatesOf(r.error)
        const blocking = matches.some((m) => m.blocking)
        const result: PatientFormState = {
          status: 'error',
          message: blocking
            ? 'Já existe um paciente com este CPF. Abra o cadastro existente.'
            : matches.length
              ? 'Encontramos cadastros parecidos. Confira antes de criar outro.'
              : 'Já existe um paciente com este CPF.',
          values: echo(values),
          duplicates: matches.map((m) => ({
            id: m.id,
            fullName: m.fullName,
            reasons: m.reasons.map((x) => DUPLICATE_LABELS[x]).join(', '),
          })),
          blocking,
        }
        return result
      }
      if (r.error.code === 'VALIDATION' && r.error.details?.reason === 'no_keys') {
        return {
          status: 'error',
          message: 'O CPF ainda não pode ser guardado: a chave de proteção não está configurada.',
          fields: { cpf: 'Deixe em branco por enquanto.' },
          values: echo(values),
        }
      }
      return { status: 'error', message: messageFor(r.error.code), values: echo(values) }
    }
    createdId = r.value.id
    return { status: 'success' }
  })
  if (createdId) redirect(`/admin/pacientes/${createdId}?criado=1`)
  return state
}

export async function updatePatientAction(
  id: string,
  version: number,
  _prev: PatientFormState,
  form: FormData,
): Promise<PatientFormState> {
  const staff = await requireStaff()
  const values = read(form)
  return guarded(staff.correlationId, 'admin/pacientes/editar', async () => {
    const parsed = patientInputSchema.safeParse(values)
    if (!parsed.success) return invalid(parsed.error.issues, values)
    const removeCpf = text(form, 'removeCpf') === '1'
    const scope = { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId }
    const r = await updatePatient(
      { repo: patientRepository(scope), vault: cpfVault(), newId: randomUUID },
      { clinicId: staff.clinicId },
      id,
      version,
      parsed.data,
      { keepCpf: !parsed.data.cpf && !removeCpf },
    )
    if (!r.ok) {
      const message =
        r.error.code === 'STALE_VERSION'
          ? 'Alguém alterou este cadastro enquanto você editava. Recarregue a página para ver a versão atual.'
          : r.error.code === 'CONFLICT'
            ? 'Já existe outro paciente com este CPF.'
            : messageFor(r.error.code)
      return { status: 'error', message, values: echo(values) }
    }
    refresh()
    return { status: 'success', message: 'Cadastro atualizado.' }
  })
}
