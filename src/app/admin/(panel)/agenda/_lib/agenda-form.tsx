'use client'
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react'
import { Button, cn } from '@/shared/ui'
import { FormMessage } from '../../../_lib/form-message'
import type { AgendaFormState } from '../actions'

const IDLE: AgendaFormState = { status: 'idle' }

type Props = {
  action: (prev: AgendaFormState, form: FormData) => Promise<AgendaFormState>
  children: ReactNode
  /** Omit when the children carry their own submit buttons. */
  submitLabel?: string
  pendingLabel?: string
  variant?: 'primary' | 'secondary' | 'danger'
  className?: string
  resetOnSuccess?: boolean
  /**
   * When the server answers with free times nearby, each becomes a button that
   * resubmits the form with `startsAt` set to that time.
   */
  offerSuggestions?: boolean
}

/**
 * Same contract as ActionForm, plus two things the agenda needs: the clicked
 * button's name and value reach the action (several buttons per form), and
 * conflicts come back with clickable alternatives.
 */
export function AgendaForm({
  action,
  children,
  submitLabel,
  pendingLabel = 'Salvando…',
  variant = 'primary',
  className,
  resetOnSuccess = false,
  offerSuggestions = false,
}: Props) {
  const [state, run, pending] = useActionState(action, IDLE)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.status === 'success' && resetOnSuccess) ref.current?.reset()
  }, [state, resetOnSuccess])
  const suggestions = offerSuggestions ? (state.suggestions ?? []) : []
  return (
    <form
      ref={ref}
      action={run}
      onSubmit={(e) => {
        e.preventDefault()
        const submitter = (e.nativeEvent as SubmitEvent).submitter
        const data = new FormData(e.currentTarget, submitter)
        startTransition(() => run(data))
      }}
      noValidate
      aria-busy={pending}
      className={cn('flex flex-col gap-4', className)}
    >
      <FormMessage state={state} />
      {suggestions.length ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Usar um horário livre próximo</legend>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <Button
                key={s.iso}
                type="submit"
                name="startsAt"
                value={s.iso}
                variant="secondary"
                disabled={pending}
              >
                {s.label}
              </Button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {children}
      {submitLabel ? (
        <div>
          <Button type="submit" variant={variant} pending={pending} pendingLabel={pendingLabel}>
            {submitLabel}
          </Button>
        </div>
      ) : null}
    </form>
  )
}
