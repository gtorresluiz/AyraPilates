import type { Metadata } from 'next'
import { Notice } from '@/shared/ui'
import { safeAdminRedirect } from '@/shared/auth/access'
import { SignInForm } from './sign-in-form'

export const metadata: Metadata = { title: 'Entrar', robots: { index: false, follow: false } }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function SignInPage({ searchParams }: PageProps<'/admin/entrar'>) {
  const sp = await searchParams
  const next = safeAdminRedirect(one(sp.next))
  const notice = one(sp.saiu)
    ? { tone: 'success' as const, text: 'Você saiu da sua conta.' }
    : one(sp.erro) === 'link'
      ? { tone: 'warning' as const, text: 'O link expirou ou já foi usado. Peça um novo.' }
      : one(sp.senha)
        ? { tone: 'success' as const, text: 'Senha alterada. Entre com a nova senha.' }
        : null

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl">Entrar</h1>
        <p className="text-ink-muted">Acesso para a equipe da clínica.</p>
      </div>
      {notice ? (
        <Notice tone={notice.tone}>
          <p>{notice.text}</p>
        </Notice>
      ) : null}
      <SignInForm next={next} />
    </>
  )
}
