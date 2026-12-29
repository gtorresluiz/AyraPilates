'use client'
import { useActionState } from 'react'
import { TextField } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { IDLE } from '../../_lib/form-state'
import { SubmitButton } from '../../_lib/submit-button'
import { verifyCodeAction } from './actions'

export function VerifyForm({ factorId, next }: { factorId: string; next: string }) {
  const [state, action] = useActionState(verifyCodeAction, IDLE)
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="next" value={next} />
      <TextField
        label="Código de 6 números"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        className="max-w-48"
        error={state.fields?.code}
      />
      <SubmitButton size="lg" pendingLabel="Confirmando…">
        Confirmar
      </SubmitButton>
    </form>
  )
}
