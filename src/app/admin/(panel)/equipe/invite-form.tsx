'use client'
import { useActionState, useState } from 'react'
import { TextField } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { IDLE } from '../../_lib/form-state'
import { SubmitButton } from '../../_lib/submit-button'
import { inviteAction } from './actions'

const ROLES = [
  {
    value: 'receptionist',
    label: 'Recepção',
    hint: 'Agenda, pacientes e pagamentos. Não vê prontuários.',
  },
  {
    value: 'therapist',
    label: 'Fisioterapeuta',
    hint: 'Agenda e prontuários dos próprios pacientes. Exige CREFITO.',
  },
  { value: 'owner', label: 'Responsável', hint: 'Acesso total, inclusive equipe e configurações.' },
] as const

export function InviteForm() {
  const [state, action] = useActionState(inviteAction, IDLE)
  const [role, setRole] = useState<string>(state.values?.role || 'receptionist')
  return (
    <form action={action} className="flex max-w-xl flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <TextField
        label="Nome completo"
        name="fullName"
        autoComplete="off"
        required
        defaultValue={state.values?.fullName}
        error={state.fields?.fullName}
      />
      <TextField
        label="E-mail"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="off"
        required
        defaultValue={state.values?.email}
        error={state.fields?.email}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Função</legend>
        {ROLES.map((r) => (
          <label
            key={r.value}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xs border border-rule px-3 py-2.5 has-checked:border-ink"
          >
            <input
              type="radio"
              name="role"
              value={r.value}
              checked={role === r.value}
              onChange={() => setRole(r.value)}
              className="mt-1 size-4 accent-ink"
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium">{r.label}</span>
              <span className="text-xs text-ink-muted">{r.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {role === 'therapist' ? (
        <TextField
          label="CREFITO"
          name="crefito"
          required
          hint="Formato 123456-F."
          defaultValue={state.values?.crefito}
          error={state.fields?.crefito}
          className="max-w-56"
        />
      ) : null}
      <SubmitButton pendingLabel="Enviando…" className="self-start">
        Enviar convite
      </SubmitButton>
    </form>
  )
}
