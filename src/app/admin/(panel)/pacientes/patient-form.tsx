'use client'
import Link from 'next/link'
import { useActionState } from 'react'
import { Notice, TextField } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { SubmitButton } from '../../_lib/submit-button'
import type { PatientFormState } from './actions'

export type PatientFormValues = {
  fullName: string
  email: string
  phone: string
  birthDate: string
  origin: string
}

type Props = {
  action: (prev: PatientFormState, form: FormData) => Promise<PatientFormState>
  initial?: PatientFormValues
  origins: readonly { value: string; label: string }[]
  /** Masked CPF already on file (edit only). */
  cpfOnFile?: string | null
  cpfEnabled: boolean
  submitLabel: string
}

const IDLE: PatientFormState = { status: 'idle' }

export function PatientForm({
  action,
  initial,
  origins,
  cpfOnFile,
  cpfEnabled,
  submitLabel,
}: Props) {
  const [state, run] = useActionState(action, IDLE)
  const v = { ...initial, ...state.values }
  const askConfirm = Boolean(state.duplicates?.length) && !state.blocking
  return (
    <form action={run} className="flex max-w-xl flex-col gap-5" noValidate>
      <FormMessage state={state} />
      {state.duplicates?.length ? (
        <Notice tone="warning">
          <ul className="flex flex-col gap-1">
            {state.duplicates.map((d) => (
              <li key={d.id}>
                <Link href={`/admin/pacientes/${d.id}`} className="underline underline-offset-4">
                  {d.fullName}
                </Link>{' '}
                <span className="text-ink-muted">({d.reasons})</span>
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
      <TextField
        label="Nome completo"
        name="fullName"
        required
        autoComplete="off"
        defaultValue={v.fullName}
        error={state.fields?.fullName}
      />
      <TextField
        label="Celular"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        hint="Com DDD. Telefone ou e-mail: pelo menos um."
        defaultValue={v.phone}
        error={state.fields?.phone}
        className="max-w-64"
      />
      <TextField
        label="E-mail"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="off"
        defaultValue={v.email}
        error={state.fields?.email}
      />
      <TextField
        label="Data de nascimento"
        name="birthDate"
        type="date"
        defaultValue={v.birthDate}
        error={state.fields?.birthDate}
        className="max-w-56"
      />
      {cpfEnabled ? (
        <div className="flex flex-col gap-2">
          <TextField
            label="CPF"
            name="cpf"
            inputMode="numeric"
            autoComplete="off"
            hint={
              cpfOnFile
                ? `Cadastrado: ${cpfOnFile}. Deixe em branco para manter.`
                : 'Usado no recibo para reembolso. Guardado cifrado.'
            }
            error={state.fields?.cpf}
            className="max-w-64"
          />
          {cpfOnFile ? (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="removeCpf" value="1" className="size-4 accent-ink" />
              Remover o CPF cadastrado
            </label>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="origin" className="text-sm font-medium">
          Como conheceu a clínica <span className="font-normal text-ink-muted">(opcional)</span>
        </label>
        <select
          id="origin"
          name="origin"
          defaultValue={v.origin ?? ''}
          className="min-h-11 max-w-64 rounded-xs border border-control-border bg-surface-raised px-3"
        >
          <option value="">Não informado</option>
          {origins.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {askConfirm ? (
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="confirmDuplicates" value="1" className="size-4 accent-ink" />
          Conferi: é outra pessoa. Cadastrar mesmo assim.
        </label>
      ) : null}
      <SubmitButton pendingLabel="Salvando…" className="self-start">
        {submitLabel}
      </SubmitButton>
    </form>
  )
}
