'use client'
import Link from 'next/link'
import { useActionState } from 'react'
import { TextField } from '@/shared/ui'
import { FormMessage } from '../../_lib/form-message'
import { IDLE } from '../../_lib/form-state'
import { SubmitButton } from '../../_lib/submit-button'
import { signInAction } from './actions'

export function SignInForm({ next }: { next: string }) {
  const [state, action] = useActionState(signInAction, IDLE)
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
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
      <TextField
        label="Senha"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state.fields?.password}
      />
      <SubmitButton size="lg" pendingLabel="Entrando…">
        Entrar
      </SubmitButton>
      <Link
        href="/admin/recuperar"
        className="inline-flex min-h-11 items-center self-start text-sm text-accent underline underline-offset-4"
      >
        Esqueci a senha
      </Link>
    </form>
  )
}
