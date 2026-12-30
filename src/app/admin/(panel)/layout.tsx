import Link from 'next/link'
import { Suspense } from 'react'
import { ROLE_LABELS } from '@/modules/identity'
import { getStaffContext } from '@/shared/auth/staff'
import { SignOutButton } from '../_lib/sign-out-button'

/**
 * Staff shell. The header reads the session, so it streams inside Suspense.
 * It is not a security boundary: every page and action calls requireStaff.
 */
export default function PanelLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <div className="min-h-dvh bg-surface text-ink">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-surface-raised focus:px-3 focus:py-2"
      >
        Pular para o conteúdo
      </a>
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-4">
          <Link href="/admin" className="font-display text-2xl tracking-wide">
            Ayra
          </Link>
          <Suspense fallback={<div className="h-11 w-48" aria-hidden="true" />}>
            <PanelNav />
          </Suspense>
        </div>
      </header>
      <main id="conteudo" className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-10">
        {children}
      </main>
    </div>
  )
}

async function PanelNav() {
  // Read only: the page itself redirects (and keeps ?next) when access is denied.
  const staff = await getStaffContext()
  if (!staff) return null
  const isOwner = staff.roles.includes('owner')
  return (
    <nav aria-label="Principal" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
      <Link href="/admin" className="underline-offset-4 hover:underline">
        Hoje
      </Link>
      <Link href="/admin/agenda" className="underline-offset-4 hover:underline">
        Agenda
      </Link>
      <Link href="/admin/pacientes" className="underline-offset-4 hover:underline">
        Pacientes
      </Link>
      {isOwner ? (
        <>
          <Link href="/admin/equipe" className="underline-offset-4 hover:underline">
            Equipe
          </Link>
          <Link href="/admin/configuracoes" className="underline-offset-4 hover:underline">
            Configurações
          </Link>
        </>
      ) : null}
      <span className="text-ink-muted">
        {staff.fullName || 'Equipe'} · {staff.roles.map((r) => ROLE_LABELS[r]).join(', ')}
      </span>
      <SignOutButton />
    </nav>
  )
}
