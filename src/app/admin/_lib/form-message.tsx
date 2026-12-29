import { Notice } from '@/shared/ui'
import type { FormState } from './form-state'

export function FormMessage({ state }: { state: FormState }) {
  if (state.status === 'idle' || !state.message) return null
  return (
    <Notice tone={state.status === 'error' ? 'error' : 'success'}>
      <p>{state.message}</p>
      {state.correlationId ? (
        <p className="mt-1 text-xs text-ink-muted">
          Código para suporte: <code className="select-all">{state.correlationId}</code>
        </p>
      ) : null}
    </Notice>
  )
}
