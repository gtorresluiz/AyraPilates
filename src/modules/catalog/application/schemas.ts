import { z } from 'zod'
import { parseBrl } from '../domain/money'

const int = (min: number, max: number, label: string) =>
  z.coerce
    .number({ error: `${label}: informe um número.` })
    .int(`${label}: use um número inteiro.`)
    .min(min, `${label}: mínimo ${min}.`)
    .max(max, `${label}: máximo ${max}.`)

const checkbox = z
  .string()
  .optional()
  .transform((v) => v === '1' || v === 'on')

const name = (max: number) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ' '))
    .pipe(z.string().min(2, 'Informe o nome.').max(max, 'Nome longo demais.'))

/** `any`, `none` or a resource/type id. */
const choice = z.union([z.literal('any'), z.literal('none'), z.uuid()])

export const serviceSchema = z
  .object({
    name: name(120),
    description: z
      .string()
      .trim()
      .max(2000)
      .transform((v) => v || null),
    modality: z.enum(['individual', 'group'], { error: 'Escolha individual ou turma.' }),
    durationMinutes: int(5, 480, 'Duração'),
    bufferBeforeMinutes: int(0, 120, 'Intervalo antes'),
    bufferAfterMinutes: int(0, 120, 'Intervalo depois'),
    capacity: int(1, 50, 'Vagas'),
    price: z.string().transform((v, ctx) => {
      const cents = parseBrl(v)
      if (cents !== null && Number.isNaN(cents)) {
        ctx.addIssue({ code: 'custom', message: 'Preço inválido. Ex.: 120,00' })
        return z.NEVER
      }
      return cents
    }),
    onlineBooking: checkbox,
    confirmation: z.enum(['auto', 'manual']),
    holdMinutes: int(15, 4320, 'Prazo para confirmar'),
    color: z
      .string()
      .trim()
      .toLowerCase()
      .transform((v) => v || null)
      .pipe(
        z
          .string()
          .regex(/^#[0-9a-f]{6}$/, 'Cor inválida.')
          .nullable(),
      ),
    active: checkbox,
    professional: z.union([z.literal('any'), z.uuid()]),
    room: choice,
    equipmentType: z.union([z.literal('none'), z.uuid()]),
    version: z.coerce.number().int().min(0),
  })
  .refine((s) => s.modality === 'group' || s.capacity === 1, {
    message: 'Atendimento individual tem 1 vaga.',
    path: ['capacity'],
  })

export type ServiceInput = z.output<typeof serviceSchema>

export const resourceSchema = z
  .object({
    kind: z.enum(['professional', 'room', 'equipment']),
    name: name(80),
    userId: z.union([z.literal(''), z.uuid()]).transform((v) => v || null),
    equipmentTypeId: z.union([z.literal(''), z.uuid()]).transform((v) => v || null),
    capacity: int(1, 100, 'Capacidade'),
    version: z.coerce.number().int().min(0),
  })
  .refine((r) => r.kind !== 'equipment' || r.equipmentTypeId, {
    message: 'Escolha o tipo do aparelho.',
    path: ['equipmentTypeId'],
  })
  .transform((r) => ({
    ...r,
    userId: r.kind === 'professional' ? r.userId : null,
    equipmentTypeId: r.kind === 'equipment' ? r.equipmentTypeId : null,
    // Professionals and devices are used by one person at a time.
    capacity: r.kind === 'room' ? r.capacity : 1,
    sharing: r.kind === 'room' && r.capacity > 1 ? ('shared' as const) : ('exclusive' as const),
  }))

export type ResourceInput = z.output<typeof resourceSchema>

export const equipmentTypeSchema = z.object({ name: name(80) })

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida.')

export const weeklyHoursSchema = z
  .array(
    z
      .object({ weekday: z.coerce.number().int().min(0).max(6), start: hhmm, end: hhmm })
      .refine((r) => r.end > r.start, {
        message: 'O fim precisa ser depois do início.',
        path: ['end'],
      }),
  )
  .max(28)

export const exceptionSchema = z
  .object({
    date: z.iso.date('Data inválida.'),
    closed: checkbox,
    start: z.string(),
    end: z.string(),
    note: z
      .string()
      .trim()
      .max(200)
      .transform((v) => v || null),
  })
  .transform((e, ctx) => {
    if (e.closed) return { ...e, start: null, end: null }
    if (!hhmm.safeParse(e.start).success || !hhmm.safeParse(e.end).success || e.end <= e.start) {
      ctx.addIssue({ code: 'custom', message: 'Informe o horário de abertura.', path: ['start'] })
      return z.NEVER
    }
    return e
  })

export const BLOCK_REASON_LABELS = {
  holiday: 'Feriado',
  vacation: 'Férias',
  day_off: 'Folga',
  maintenance: 'Manutenção',
  other: 'Outro',
} as const

export const blockSchema = z
  .object({
    scope: z.enum(['clinic', 'resource']),
    resourceId: z.union([z.literal(''), z.uuid()]).transform((v) => v || null),
    startDate: z.iso.date('Data inválida.'),
    startTime: z.union([z.literal(''), hhmm]),
    endDate: z.iso.date('Data inválida.'),
    endTime: z.union([z.literal(''), hhmm]),
    reason: z.enum(['holiday', 'vacation', 'day_off', 'maintenance', 'other']),
    note: z
      .string()
      .trim()
      .max(200)
      .transform((v) => v || null),
  })
  .refine((b) => b.scope === 'clinic' || b.resourceId, {
    message: 'Escolha o recurso.',
    path: ['resourceId'],
  })
  .refine(
    (b) => `${b.endDate}T${b.endTime || '24:00'}` > `${b.startDate}T${b.startTime || '00:00'}`,
    { message: 'O fim precisa ser depois do início.', path: ['endDate'] },
  )

export type BlockInput = z.output<typeof blockSchema>

export const settingsSchema = z.object({
  minLeadMinutes: int(0, 10080, 'Antecedência mínima'),
  maxLeadDays: int(1, 365, 'Antecedência máxima'),
  cancelDeadlineHours: int(0, 168, 'Prazo para cancelar'),
  lateCancelEffect: z.enum(['consume', 'refund']),
  noShowEffect: z.enum(['consume', 'refund']),
  slotGranularityMinutes: z.coerce
    .number()
    .refine((v) => [5, 10, 15, 20, 30, 60].includes(v), 'Escolha um intervalo da lista.'),
  version: z.coerce.number().int().min(1),
})

export type SettingsInput = z.output<typeof settingsSchema>
