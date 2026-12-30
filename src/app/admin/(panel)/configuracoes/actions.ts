'use server'
import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import {
  addException,
  archiveResource,
  archiveService,
  createEquipmentType,
  equipmentTypeSchema,
  exceptionSchema,
  replaceWeeklyHours,
  resourceSchema,
  saveResource,
  saveService,
  saveSettings,
  removeException,
  serviceSchema,
  settingsSchema,
  weeklyHoursSchema,
  type CatalogScope,
} from '@/modules/catalog'
import { requireStaff, type StaffContext } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { messageFor, type Result } from '@/shared/errors'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

const scopeOf = (s: StaffContext): CatalogScope => ({
  db: userDb(),
  claims: s.dbClaims,
  correlationId: s.correlationId,
})

function fieldsFrom(issues: { path: PropertyKey[]; message: string }[]) {
  const fields: Record<string, string> = {}
  for (const i of issues) fields[i.path.map(String).join('.') || 'form'] ??= i.message
  return fields
}

const invalid = (issues: { path: PropertyKey[]; message: string }[]): FormState => ({
  status: 'error',
  message: messageFor('VALIDATION'),
  fields: fieldsFrom(issues),
})

function outcome<T>(
  r: Result<T>,
  success: string,
  messages: Partial<Record<string, string>> = {},
): FormState {
  if (r.ok) {
    refresh()
    return { status: 'success', message: success }
  }
  const message =
    messages[r.error.code] ??
    (r.error.code === 'STALE_VERSION'
      ? 'Alguém alterou este item enquanto você editava. Recarregue a página.'
      : messageFor(r.error.code))
  return { status: 'error', message }
}

const entries = (form: FormData, keys: readonly string[]) =>
  Object.fromEntries(keys.map((k) => [k, text(form, k)]))

/* Services (owner) ---------------------------------------------------------- */

const SERVICE_FIELDS = [
  'name',
  'description',
  'modality',
  'durationMinutes',
  'bufferBeforeMinutes',
  'bufferAfterMinutes',
  'capacity',
  'price',
  'onlineBooking',
  'confirmation',
  'holdMinutes',
  'color',
  'active',
  'professional',
  'room',
  'equipmentType',
  'version',
] as const

export async function saveServiceAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  let created: string | null = null
  const state = await guarded(staff.correlationId, 'admin/configuracoes/servicos', async () => {
    const parsed = serviceSchema.safeParse(entries(form, SERVICE_FIELDS))
    if (!parsed.success) return invalid(parsed.error.issues)
    const r = await saveService(scopeOf(staff), id, parsed.data)
    if (r.ok && !id) created = r.value.id
    return outcome(r, 'Serviço salvo.', { CONFLICT: 'Já existe um serviço com esses dados.' })
  })
  if (created) redirect(`/admin/configuracoes/servicos/${created}`)
  return state
}

export async function archiveServiceAction(
  id: string,
  version: number,
  _prev: FormState,
): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  const state = await guarded(
    staff.correlationId,
    'admin/configuracoes/servicos/arquivar',
    async () => outcome(await archiveService(scopeOf(staff), id, version), 'Serviço arquivado.'),
  )
  if (state.status === 'success') redirect('/admin/configuracoes/servicos')
  return state
}

/* Resources (owner) --------------------------------------------------------- */

export async function saveResourceAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  let created: string | null = null
  const state = await guarded(staff.correlationId, 'admin/configuracoes/recursos', async () => {
    const parsed = resourceSchema.safeParse(
      entries(form, ['kind', 'name', 'userId', 'equipmentTypeId', 'capacity', 'version']),
    )
    if (!parsed.success) return invalid(parsed.error.issues)
    const r = await saveResource(scopeOf(staff), id, parsed.data)
    if (r.ok && !id) created = r.value.id
    return outcome(r, 'Recurso salvo.', {
      CONFLICT: 'Esta pessoa já tem uma agenda, ou o recurso tem horários marcados no futuro.',
    })
  })
  if (created) redirect(`/admin/configuracoes/recursos/${created}`)
  return state
}

export async function archiveResourceAction(
  id: string,
  version: number,
  _prev: FormState,
): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  const state = await guarded(
    staff.correlationId,
    'admin/configuracoes/recursos/arquivar',
    async () =>
      outcome(await archiveResource(scopeOf(staff), id, version), 'Recurso arquivado.', {
        CONFLICT:
          'Este recurso tem horários marcados no futuro. Cancele ou mova antes de arquivar.',
      }),
  )
  if (state.status === 'success') redirect('/admin/configuracoes/recursos')
  return state
}

export async function createEquipmentTypeAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  return guarded(staff.correlationId, 'admin/configuracoes/tipos', async () => {
    const parsed = equipmentTypeSchema.safeParse({ name: text(form, 'name') })
    if (!parsed.success) return invalid(parsed.error.issues)
    return outcome(await createEquipmentType(scopeOf(staff), parsed.data.name), 'Tipo criado.', {
      CONFLICT: 'Esse tipo já existe.',
    })
  })
}

/* Working hours and exceptions (front desk, or a therapist for their own) --- */

export async function saveHoursAction(
  resourceId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/configuracoes/expediente', async () => {
    const rows = []
    for (let d = 0; d < 7; d++) {
      for (const slot of [0, 1]) {
        const start = text(form, `h-${d}-${slot}-start`)
        const end = text(form, `h-${d}-${slot}-end`)
        if (start || end) rows.push({ weekday: d, start, end })
      }
    }
    const parsed = weeklyHoursSchema.safeParse(rows)
    if (!parsed.success) return invalid(parsed.error.issues)
    return outcome(
      await replaceWeeklyHours(scopeOf(staff), resourceId, parsed.data),
      'Expediente salvo.',
      { CONFLICT: 'Há faixas sobrepostas no mesmo dia.' },
    )
  })
}

export async function addExceptionAction(
  resourceId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/configuracoes/excecoes', async () => {
    const parsed = exceptionSchema.safeParse(
      entries(form, ['date', 'closed', 'start', 'end', 'note']),
    )
    if (!parsed.success) return invalid(parsed.error.issues)
    return outcome(await addException(scopeOf(staff), resourceId, parsed.data), 'Exceção salva.')
  })
}

export async function removeExceptionAction(id: string, _prev: FormState): Promise<FormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/configuracoes/excecoes/remover', async () =>
    outcome(await removeException(scopeOf(staff), id), 'Exceção removida.'),
  )
}

/* Booking rules (owner) ----------------------------------------------------- */

export async function saveSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  return guarded(staff.correlationId, 'admin/configuracoes/regras', async () => {
    const parsed = settingsSchema.safeParse(
      entries(form, [
        'minLeadMinutes',
        'maxLeadDays',
        'cancelDeadlineHours',
        'lateCancelEffect',
        'noShowEffect',
        'slotGranularityMinutes',
        'version',
      ]),
    )
    if (!parsed.success) return invalid(parsed.error.issues)
    return outcome(await saveSettings(scopeOf(staff), parsed.data), 'Regras salvas.')
  })
}
