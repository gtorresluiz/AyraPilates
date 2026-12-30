import { addDays, localDateOf, weekdayOf, zonedToInstant, type LocalDate } from '@/shared/time'

export const VIEWS = ['dia', 'semana', 'mes', 'lista'] as const
export type View = (typeof VIEWS)[number]

export const VIEW_LABELS: Record<View, string> = {
  dia: 'Dia',
  semana: 'Semana',
  mes: 'Mês',
  lista: 'Lista',
}

const isDate = (v: unknown): v is LocalDate =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function parseView(sp: Record<string, string | string[] | undefined>, timeZone: string) {
  const v =
    typeof sp.visao === 'string' && (VIEWS as readonly string[]).includes(sp.visao)
      ? (sp.visao as View)
      : 'dia'
  const today = localDateOf(new Date(), timeZone)
  const date = isDate(sp.data) ? sp.data : today
  const pro =
    typeof sp.profissional === 'string' && /^[0-9a-f-]{36}$/i.test(sp.profissional)
      ? sp.profissional
      : null
  return { view: v, date, today, professionalId: pro }
}

/** Monday of the week of `date` (weeks start on Monday in Brazil). */
export const mondayOf = (date: LocalDate): LocalDate => addDays(date, -((weekdayOf(date) + 6) % 7))

export const firstOfMonth = (date: LocalDate): LocalDate => `${date.slice(0, 8)}01` as LocalDate

export function monthDays(date: LocalDate): number {
  const [y, m] = date.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Local dates covered by the view, and the instants `[from, to)`. */
export function viewRange(view: View, date: LocalDate, timeZone: string) {
  let first: LocalDate
  let days: number
  switch (view) {
    case 'dia':
      first = date
      days = 1
      break
    case 'semana':
      first = mondayOf(date)
      days = 7
      break
    case 'mes':
      first = mondayOf(firstOfMonth(date))
      days = Math.ceil((((weekdayOf(firstOfMonth(date)) + 6) % 7) + monthDays(date)) / 7) * 7
      break
    case 'lista':
      first = date
      days = 14
      break
  }
  const dates = Array.from({ length: days }, (_, i) => addDays(first, i))
  return {
    dates,
    from: zonedToInstant(first, '00:00', timeZone),
    to: zonedToInstant(addDays(first, days), '00:00', timeZone),
  }
}

export function shift(view: View, date: LocalDate, dir: -1 | 1): LocalDate {
  if (view === 'dia') return addDays(date, dir)
  if (view === 'semana') return addDays(date, 7 * dir)
  if (view === 'lista') return addDays(date, 14 * dir)
  const [y, m] = date.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + dir, 1))
  return d.toISOString().slice(0, 10) as LocalDate
}

export function agendaHref(p: { view: View; date: string; professionalId?: string | null }) {
  const q = new URLSearchParams({ visao: p.view, data: p.date })
  if (p.professionalId) q.set('profissional', p.professionalId)
  return `/admin/agenda?${q}`
}

export function formatters(timeZone: string) {
  return {
    time: new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' }),
    day: new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
    dayShort: new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'UTC',
      weekday: 'short',
      day: '2-digit',
    }),
    weekdayNarrow: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' }),
    month: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' }),
    range: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'long' }),
    rangeShort: new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    }),
    full: new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'full', timeStyle: 'short' }),
  }
}

/** UTC midnight of a local date, for formatting the date alone. */
export const asUtcDate = (d: string) => new Date(`${d}T00:00:00Z`)
