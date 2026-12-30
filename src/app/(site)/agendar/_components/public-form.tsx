'use client'
import { createContext, startTransition, use, useActionState, type ReactNode } from 'react'
import { Button, Notice, cn } from '@/shared/ui'
import type { PublicFormState } from '../actions'

const IDLE: PublicFormState = { status: 'idle' }
const StateContext = createContext<PublicFormState>(IDLE)

type Props = {
  action: (prev: PublicFormState, form: FormData) => Promise<PublicFormState>
  children: ReactNode
  submitLabel: string
  pendingLabel: string
  variant?: 'primary' | 'secondary' | 'danger'
  className?: string
}

/**
 * Public form: works without JavaScript (native Server Action post); with it,
 * keeps what was typed on errors, sends the clicked button's value and turns
 * nearby free times into buttons.
 */
export function PublicForm({
  action,
  children,
  submitLabel,
  pendingLabel,
  variant = 'primary',
  className,
}: Props) {
  const [state, run, pending] = useActionState(action, IDLE)
  return (
    <form
      action={run}
      onSubmit={(e) => {
        e.preventDefault()
        const submitter = (e.nativeEvent as SubmitEvent).submitter
        const data = new FormData(e.currentTarget, submitter)
        startTransition(() => run(data))
      }}
      noValidate
      aria-busy={pending}
      className={cn('flex flex-col gap-5', className)}
    >
      {state.status !== 'idle' && state.message ? (
        <Notice tone={state.status === 'error' ? 'error' : 'success'}>
          <p>{state.message}</p>
          {state.correlationId ? (
            <p className="mt-1 text-xs text-ink-muted">
              Código para suporte: <code className="select-all">{state.correlationId}</code>
            </p>
          ) : null}
        </Notice>
      ) : null}
      {state.suggestions?.length ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Horários livres próximos</legend>
          <div className="flex flex-wrap gap-2">
            {state.suggestions.map((s) => (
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
      <StateContext value={state}>{children}</StateContext>
      <div>
        <Button
          type="submit"
          size="lg"
          variant={variant}
          pending={pending}
          pendingLabel={pendingLabel}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

/** Labeled input that shows its error and keeps the typed value after an error. */
export function PublicField({
  name,
  label,
  hint,
  optional,
  ...input
}: {
  name: string
  label: string
  hint?: string
  optional?: boolean
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'name'>) {
  const state = use(StateContext)
  const error = state.fields?.[name]
  const id = `f-${name}`
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {optional ? <span className="font-normal text-ink-muted"> (opcional)</span> : null}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        name={name}
        // Remount with the echoed value after an error (uncontrolled input).
        key={state.values?.[name] ?? ''}
        defaultValue={state.values?.[name] ?? ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') ||
          undefined
        }
        className="min-h-12 w-full rounded-xs border border-control-border bg-surface-raised px-3 text-base text-ink focus-visible:border-ink aria-invalid:border-erro"
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className="text-sm text-erro">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** Error under the terms checkbox (rendered by the page). */
export function FieldError({ name }: { name: string }) {
  const error = use(StateContext).fields?.[name]
  return error ? (
    <p id={`f-${name}-error`} className="text-sm text-erro">
      {error}
    </p>
  ) : null
}
