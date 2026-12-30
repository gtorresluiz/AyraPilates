'use server'
import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import {
  BLOCK_REASON_LABELS,
  blockSchema,
  createBlock,
  removeBlock,
  type AffectedSession,
} from '@/modules/catalog'
import {
  addSeriesMember,
  agendaContext,
  agendaUnitOfWork,
  bookIndividual,
  cancelSession,
  changeEnrollment,
  changeSeriesFrom,
  createGroupSession,
  createSeries,
  ENROLLMENT_EVENTS,
  enrollInSession,
  moveSession,
} from '@/modules/scheduling'
import { requireStaff, type StaffContext } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { requestHash } from '@/shared/db/unit-of-work'
import { messageFor, type AppError } from '@/shared/errors'
import { zonedToInstant, type LocalDate, type LocalTime } from '@/shared/time'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

export type AgendaFormState = FormState & { suggestions?: { iso: string; label: string }[] }

const scopeOf = (s: StaffContext) => ({
  db: userDb(),
  claims: s.dbClaims,
  correlationId: s.correlationId,
})
const uowOf = (s: StaffContext) => agendaUnitOfWork(scopeOf(s))
const actor = () => ({ kind: 'staff' as const, now: new Date() })

const uuid = z.uuid()
const date = z.iso.date().transform((v) => v as LocalDate)
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .transform((v) => v as LocalTime)

async function clinicZone(s: StaffContext) {
  return (await agendaContext(scopeOf(s))).timeZone
}

function label(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

/**
 * Domain error → message in pt-BR, with the nearest free times when there are
 * any. `race`: the time was offered as free, so someone else just took it.
 */
function failure(e: AppError, timeZone: string, race = false): AgendaFormState {
  const raw = e.details?.suggestions
  const suggestions = Array.isArray(raw)
    ? (raw as string[]).map((iso) => ({ iso, label: label(iso, timeZone) }))
    : undefined
  let message = messageFor(e.code)
  if (e.code === 'SLOT_TAKEN' && !race) message = 'Esse horário não está livre.'
  if (e.details?.reason === 'no_equipment')
    message = 'Não há aparelho livre para mais um aluno nesse horário.'
  if (e.details?.reason === 'already_enrolled') message = 'Este paciente já está nesta turma.'
  if (e.details?.reason === 'min_lead' || e.details?.reason === 'max_lead') {
    message = 'Fora da antecedência permitida para agendamento.'
  }
  if (e.code === 'STALE_VERSION') {
    message = 'Alguém alterou este agendamento enquanto você editava. Recarregue a página.'
  }
  if (suggestions?.length) {
    message += ` Horários livres próximos: ${suggestions.map((s) => s.label).join(', ')}.`
  }
  return { status: 'error', message, ...(suggestions ? { suggestions } : {}) }
}

const invalid = (message = messageFor('VALIDATION')): AgendaFormState => ({
  status: 'error',
  message,
})

/* Booking ------------------------------------------------------------------- */

export async function bookAction(_prev: AgendaFormState, form: FormData): Promise<AgendaFormState> {
  const staff = await requireStaff()
  let sessionId: string | null = null
  const state = await guarded(staff.correlationId, 'admin/agenda/agendar', async () => {
    const serviceId = uuid.safeParse(text(form, 'serviceId'))
    const patientId = uuid.safeParse(text(form, 'patientId'))
    const startsAt = z.iso.datetime({ offset: true }).safeParse(text(form, 'startsAt'))
    if (!serviceId.success) return invalid('Escolha o serviço.')
    if (!startsAt.success) return invalid('Escolha um horário.')
    if (!patientId.success) return invalid('Escolha o paciente.')
    const pro = text(form, 'professionalId')
    const key = text(form, 'idempotencyKey')
    const body = {
      serviceId: serviceId.data,
      startsAt: startsAt.data,
      patientId: patientId.data,
      pro,
    }
    const r = await bookIndividual(uowOf(staff), actor(), {
      serviceId: serviceId.data,
      startsAt: new Date(startsAt.data),
      patientId: patientId.data,
      professionalId: uuid.safeParse(pro).success ? pro : null,
      ignoreHours: text(form, 'ignoreHours') === '1',
      ...(key.length >= 8 ? { idempotency: { key, hash: requestHash(body) } } : {}),
    })
    if (!r.ok) return failure(r.error, await clinicZone(staff), true)
    sessionId = r.value.sessionId
    return { status: 'success' }
  })
  if (sessionId) redirect(`/admin/agenda/sessao/${sessionId}?agendado=1`)
  return state
}

export async function enrollAction(
  sessionId: string,
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/inscrever', async () => {
    const patientId = uuid.safeParse(text(form, 'patientId'))
    if (!patientId.success) return invalid('Escolha o paciente.')
    const r = await enrollInSession(uowOf(staff), actor(), { sessionId, patientId: patientId.data })
    if (!r.ok) return failure(r.error, await clinicZone(staff))
    refresh()
    return { status: 'success', message: 'Aluno incluído na turma.' }
  })
}

export async function createGroupSessionAction(
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  let sessionId: string | null = null
  const state = await guarded(staff.correlationId, 'admin/agenda/turma', async () => {
    const parsed = z
      .object({
        serviceId: uuid,
        professionalId: uuid,
        date,
        time,
        capacity: z.coerce.number().int().min(1).max(50),
      })
      .safeParse(
        Object.fromEntries(
          ['serviceId', 'professionalId', 'date', 'time', 'capacity'].map((k) => [
            k,
            text(form, k),
          ]),
        ),
      )
    if (!parsed.success) return invalid('Preencha serviço, profissional, data, hora e vagas.')
    const tz = await clinicZone(staff)
    const r = await createGroupSession(uowOf(staff), actor(), {
      serviceId: parsed.data.serviceId,
      professionalId: parsed.data.professionalId,
      startsAt: zonedToInstant(parsed.data.date, parsed.data.time, tz),
      capacity: parsed.data.capacity,
      ignoreHours: text(form, 'ignoreHours') === '1',
    })
    if (!r.ok) return failure(r.error, tz)
    sessionId = r.value.sessionId
    return { status: 'success' }
  })
  if (sessionId) redirect(`/admin/agenda/sessao/${sessionId}`)
  return state
}

/* Enrollment state ------------------------------------------------------------ */

export async function enrollmentEventAction(
  enrollmentId: string,
  version: number,
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/estado', async () => {
    // The submit button carries the event, so one form serves every action of a row.
    const ev = z.enum(ENROLLMENT_EVENTS).safeParse(text(form, 'event'))
    if (!ev.success || ev.data === 'expire') return invalid()
    const reason = text(form, 'reason').trim().slice(0, 200) || null
    const r = await changeEnrollment(uowOf(staff), actor(), {
      enrollmentId,
      version,
      event: ev.data,
      reason,
    })
    if (!r.ok) {
      if (r.error.code === 'INVALID_TRANSITION' && r.error.details?.reason === 'not_started') {
        return invalid('Só é possível marcar falta depois do horário de início.')
      }
      if (r.error.code === 'INVALID_TRANSITION' && r.error.details?.reason === 'too_early') {
        return invalid('O check-in abre uma hora antes do horário.')
      }
      if (r.error.code === 'VALIDATION' && r.error.details?.field === 'reason') {
        return invalid('Informe o motivo para desfazer a falta.')
      }
      return failure(r.error, await clinicZone(staff))
    }
    refresh()
    const late = r.value.late ? ' Cancelamento fora do prazo: registrado.' : ''
    return { status: 'success', message: `Atualizado.${late}` }
  })
}

/* Moving and cancelling ----------------------------------------------------- */

export async function moveSessionAction(
  sessionId: string,
  version: number,
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/mover', async () => {
    const tz = await clinicZone(staff)
    const picked = z.iso.datetime({ offset: true }).safeParse(text(form, 'startsAt'))
    let startsAt: Date
    if (picked.success) startsAt = new Date(picked.data)
    else {
      const d = date.safeParse(text(form, 'date'))
      const t = time.safeParse(text(form, 'time'))
      if (!d.success || !t.success) return invalid('Informe a nova data e hora.')
      startsAt = zonedToInstant(d.data, t.data, tz)
    }
    const r = await moveSession(uowOf(staff), actor(), {
      sessionId,
      version,
      startsAt,
      ignoreHours: text(form, 'ignoreHours') === '1',
    })
    if (!r.ok) return failure(r.error, tz)
    refresh()
    return { status: 'success', message: `Movido para ${label(r.value.startsAt, tz)}.` }
  })
}

/** Drag and drop in the week view. Same use case as the form. */
export async function dragMoveAction(
  sessionId: string,
  version: number,
  startsAtIso: string,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/arrastar', async () => {
    const picked = z.iso.datetime({ offset: true }).safeParse(startsAtIso)
    if (!uuid.safeParse(sessionId).success || !picked.success) return invalid()
    const tz = await clinicZone(staff)
    const r = await moveSession(uowOf(staff), actor(), {
      sessionId,
      version,
      startsAt: new Date(picked.data),
    })
    if (!r.ok) return failure(r.error, tz)
    refresh()
    return { status: 'success', message: `Movido para ${label(r.value.startsAt, tz)}.` }
  })
}

export async function cancelSessionAction(
  sessionId: string,
  version: number,
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/cancelar-sessao', async () => {
    const reason = text(form, 'reason').trim().slice(0, 200) || null
    const r = await cancelSession(uowOf(staff), actor(), { sessionId, version, reason })
    if (!r.ok) {
      if (r.error.details?.reason === 'has_checked_in') {
        return invalid('Há aluno com check-in: conclua o atendimento em vez de cancelar.')
      }
      return failure(r.error, await clinicZone(staff))
    }
    refresh()
    return { status: 'success', message: 'Sessão cancelada.' }
  })
}

/* Series -------------------------------------------------------------------- */

const weekdaysOf = (form: FormData) =>
  form
    .getAll('weekdays')
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)

export async function createSeriesAction(
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/serie', async () => {
    const parsed = z
      .object({
        serviceId: uuid,
        professionalId: uuid,
        startLocal: time,
        startsOn: date,
        endsOn: z.union([z.literal(''), date]),
        capacity: z.coerce.number().int().min(1).max(50),
      })
      .safeParse(
        Object.fromEntries(
          ['serviceId', 'professionalId', 'startLocal', 'startsOn', 'endsOn', 'capacity'].map(
            (k) => [k, text(form, k)],
          ),
        ),
      )
    const weekdays = weekdaysOf(form)
    if (!parsed.success || weekdays.length === 0) {
      return invalid('Preencha serviço, profissional, dias da semana, hora, início e vagas.')
    }
    const r = await createSeries(uowOf(staff), actor(), {
      ...parsed.data,
      endsOn: parsed.data.endsOn || null,
      weekdays,
    })
    if (!r.ok) return failure(r.error, await clinicZone(staff))
    refresh()
    const skipped = r.value.report.skipped.length
    return {
      status: 'success',
      message:
        `Turma criada: ${r.value.report.created.length} aulas geradas.` +
        (skipped ? ` ${skipped} datas não foram geradas por conflito; veja a lista abaixo.` : ''),
    }
  })
}

export async function addSeriesMemberAction(
  seriesId: string,
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/serie/aluno', async () => {
    const patientId = uuid.safeParse(text(form, 'patientId'))
    const from = date.safeParse(text(form, 'fromDate'))
    if (!patientId.success || !from.success)
      return invalid('Escolha o paciente e a data de início.')
    const r = await addSeriesMember(uowOf(staff), actor(), {
      seriesId,
      patientId: patientId.data,
      fromDate: from.data,
    })
    if (!r.ok) {
      if (r.error.code === 'CONFLICT') return invalid('Este paciente já é aluno fixo desta turma.')
      return failure(r.error, await clinicZone(staff))
    }
    refresh()
    const f = r.value.failures.length
    return {
      status: 'success',
      message: `Aluno incluído em ${r.value.enrolled} aulas.${f ? ` ${f} aulas sem vaga ou com conflito.` : ''}`,
    }
  })
}

export async function changeSeriesAction(
  seriesId: string,
  version: number,
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/serie/alterar', async () => {
    const from = date.safeParse(text(form, 'fromDate'))
    const t = time.safeParse(text(form, 'startLocal'))
    const weekdays = weekdaysOf(form)
    if (!from.success || (!t.success && weekdays.length === 0)) {
      return invalid('Informe a partir de quando e o novo horário ou os novos dias.')
    }
    const r = await changeSeriesFrom(uowOf(staff), actor(), {
      seriesId,
      version,
      fromDate: from.data,
      changes: {
        ...(t.success ? { startLocal: t.data } : {}),
        ...(weekdays.length ? { weekdays } : {}),
      },
    })
    if (!r.ok) return failure(r.error, await clinicZone(staff))
    refresh()
    return {
      status: 'success',
      message: `Turma alterada a partir de ${from.data}. Aulas anteriores não mudaram.`,
    }
  })
}

/* Blocks -------------------------------------------------------------------- */

export async function createBlockAction(
  _prev: AgendaFormState,
  form: FormData,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/bloqueio', async () => {
    const parsed = blockSchema.safeParse(
      Object.fromEntries(
        [
          'scope',
          'resourceId',
          'startDate',
          'startTime',
          'endDate',
          'endTime',
          'reason',
          'note',
        ].map((k) => [k, text(form, k)]),
      ),
    )
    if (!parsed.success) return invalid(parsed.error.issues[0]?.message)
    const tz = await clinicZone(staff)
    const r = await createBlock(scopeOf(staff), parsed.data, tz)
    if (!r.ok) {
      const affected = (r.error.details?.affected as AffectedSession[] | undefined) ?? []
      if (affected.length) {
        const list = affected
          .slice(0, 5)
          .map((a) => `${label(new Date(a.startsAt).toISOString(), tz)} (${a.serviceName})`)
          .join('; ')
        return invalid(
          `Há ${affected.length} atendimento(s) nesse período: ${list}${affected.length > 5 ? '…' : ''}. Cancele ou mova antes de bloquear.`,
        )
      }
      return failure(r.error, tz)
    }
    refresh()
    return { status: 'success', message: `${BLOCK_REASON_LABELS[parsed.data.reason]} registrado.` }
  })
}

export async function removeBlockAction(
  id: string,
  _prev: AgendaFormState,
): Promise<AgendaFormState> {
  const staff = await requireStaff()
  return guarded(staff.correlationId, 'admin/agenda/bloqueio/remover', async () => {
    const r = await removeBlock(scopeOf(staff), id)
    if (!r.ok) return invalid(messageFor(r.error.code))
    refresh()
    return { status: 'success', message: 'Bloqueio removido.' }
  })
}
