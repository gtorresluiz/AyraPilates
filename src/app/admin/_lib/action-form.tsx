'use client'
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react'
import { Button, cn } from '@/shared/ui'
import { FormMessage } from './form-message'
import { IDLE, type FormState } from './form-state'

type Props = {
  action: (prev: FormState, form: FormData) => Promise<FormState>
  children: ReactNode
  submitLabel: string
  pendingLabel?: string
  variant?: 'primary' | 'secondary' | 'danger'
  className?: string
  /** Clears the fields after a success (forms that add items to a list). */
  resetOnSuccess?: boolean
}

/**
 * Form for server-rendered fields. With JavaScript, it submits in a
 * transition and keeps what was typed when the server answers with an error
 * (React resets forms after a plain action). Without JavaScript, the native
 * Server Action post still works.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = 'Salvando…',
  variant = 'primary',
  className,
  resetOnSuccess = false,
}: Props) {
  const [state, run, pending] = useActionState(action, IDLE)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.status === 'success' && resetOnSuccess) ref.current?.reset()
  }, [state, resetOnSuccess])
  const fieldErrors = Object.values(state.fields ?? {})
  return (
    <form
      ref={ref}
      action={run}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        startTransition(() => run(data))
      }}
      noValidate
      className={cn('flex flex-col gap-4', className)}
    >
      <FormMessage state={state} />
      {fieldErrors.length ? (
        <ul className="list-disc pl-5 text-sm text-erro">
          {fieldErrors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
      {children}
      <div>
        <Button type="submit" variant={variant} pending={pending} pendingLabel={pendingLabel}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
