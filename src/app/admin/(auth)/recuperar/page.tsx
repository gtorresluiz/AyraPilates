import type { Metadata } from 'next'
import Link from 'next/link'
import { ResetForm } from './reset-form'

export const metadata: Metadata = {
  title: 'Recuperar senha',
  robots: { index: false, follow: false },
}

export default function PasswordResetPage() {
  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl">Recuperar senha</h1>
        <p className="text-ink-muted">
          Informe o e-mail da sua conta. Enviaremos um link para criar uma nova senha.
        </p>
      </div>
      <ResetForm />
      <Link
        href="/admin/entrar"
        className="inline-flex min-h-11 items-center self-start text-sm text-accent underline underline-offset-4"
      >
        Voltar para entrar
      </Link>
    </>
  )
}
