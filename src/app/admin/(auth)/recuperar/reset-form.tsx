'use client'
import { useActionState } from 'react'
import { TextField } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { IDLE } from '../../_lib/form-state'
import { SubmitButton } from '../../_lib/submit-button'
import { passwordResetAction } from './actions'

export function ResetForm() {
  const [state, action] = useActionState(passwordResetAction, IDLE)
  if (state.status === 'success') return <FormMessage state={state} />
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <TextField
        label="E-mail"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
        defaultValue={state.values?.email}
        error={state.fields?.email}
      />
      <SubmitButton size="lg" pendingLabel="Enviando…">
        Enviar link
      </SubmitButton>
    </form>
  )
}
