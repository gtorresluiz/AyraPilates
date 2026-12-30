import Link from 'next/link'
import { formatPhone } from '@/modules/patients'
import { inputClass } from '../../../_lib/fields'

/** GET search that keeps the page's other choices (service, date…). */
export function PatientSearch({
  action,
  q,
  keep = {},
}: {
  action: string
  q: string
  keep?: Record<string, string>
}) {
  return (
    <form role="search" action={action} className="flex flex-wrap items-end gap-3">
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className="flex min-w-64 flex-1 flex-col gap-1.5 text-sm">
        <span className="font-medium">Buscar paciente por nome ou celular</span>
        <input name="q" type="search" defaultValue={q} autoComplete="off" className={inputClass} />
      </label>
      <button
        type="submit"
        className="min-h-11 rounded-xs border border-ink px-5 text-sm font-medium hover:bg-surface-muted"
      >
        Buscar
      </button>
    </form>
  )
}

/** Radios for the action form. Shows only what the search returned (at most 20). */
export function PatientChoices({
  patients,
  q,
}: {
  patients: { id: string; name: string; phone: string | null }[]
  q: string
}) {
  if (q.trim().length < 2) {
    return <p className="text-sm text-ink-muted">Digite ao menos 2 letras.</p>
  }
  if (patients.length === 0) {
    return (
      <p className="text-sm">
        Nenhum paciente para “{q}”.{' '}
        <Link href="/admin/pacientes/novo" className="text-accent underline underline-offset-4">
          Cadastrar paciente
        </Link>
      </p>
    )
  }
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-2 text-sm font-medium">Paciente</legend>
      {patients.map((p, i) => (
        <label key={p.id} className="flex min-h-11 items-center gap-3">
          <input
            type="radio"
            name="patientId"
            value={p.id}
            required
            defaultChecked={patients.length === 1 && i === 0}
            className="size-5"
          />
          <span>
            {p.name}
            {p.phone ? <span className="text-ink-muted"> · {formatPhone(p.phone)}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
