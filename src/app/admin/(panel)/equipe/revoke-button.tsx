'use client'
import { useActionState, useState } from 'react'
import { Button } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { IDLE } from '../../_lib/form-state'
import { SubmitButton } from '../../_lib/submit-button'
import { revokeAction } from './actions'

/** Two-step: the first click asks for confirmation inline (no modal). */
export function RevokeButton({ membershipId, name }: { membershipId: string; name: string }) {
  const [state, action] = useActionState(revokeAction.bind(null, membershipId), IDLE)
  const [confirming, setConfirming] = useState(false)
  if (state.status === 'success') return <FormMessage state={state} />
  return (
    <div className="flex flex-col items-end gap-2">
      <FormMessage state={state} />
      {confirming ? (
        <form action={action} className="flex flex-wrap items-center justify-end gap-3">
          <span className="text-sm">Encerrar o acesso de {name}?</span>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Cancelar
          </Button>
          <SubmitButton variant="danger" pendingLabel="Encerrando…">
            Encerrar acesso
          </SubmitButton>
        </form>
      ) : (
        <Button variant="secondary" onClick={() => setConfirming(true)}>
          Encerrar acesso
        </Button>
      )}
    </div>
  )
}
