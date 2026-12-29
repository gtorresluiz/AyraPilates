import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSessionClaims } from '@/shared/auth/staff'
import { NewPasswordForm } from './new-password-form'

export const metadata: Metadata = { title: 'Nova senha', robots: { index: false, follow: false } }

export default async function NewPasswordPage() {
  // Reached through the e-mailed link (/admin/auth/confirm), which opens a session.
  if (!(await getSessionClaims())) redirect('/admin/entrar?erro=link')
  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl">Criar nova senha</h1>
        <p className="text-ink-muted">
          Depois de salvar, você entra de novo com a nova senha em todos os aparelhos.
        </p>
      </div>
      <NewPasswordForm />
    </>
  )
}
