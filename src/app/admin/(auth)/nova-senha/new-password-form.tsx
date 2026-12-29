'use client'
import { useActionState } from 'react'
import { TextField } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { IDLE } from '../../_lib/form-state'
import { SubmitButton } from '../../_lib/submit-button'
import { newPasswordAction } from './actions'

export function NewPasswordForm() {
  const [state, action] = useActionState(newPasswordAction, IDLE)
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <TextField
        label="Nova senha"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        hint="Pelo menos 12 caracteres. Uma frase que só você conhece funciona bem."
        error={state.fields?.password}
      />
      <TextField
        label="Repita a nova senha"
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        error={state.fields?.confirm}
      />
      <SubmitButton size="lg" pendingLabel="Salvando…">
        Salvar senha
      </SubmitButton>
    </form>
  )
}
