import Link from 'next/link'
import { Suspense } from 'react'
import { ROLE_LABELS } from '@/modules/identity'
import { getStaffContext } from '@/shared/auth/staff'
import { TabBar, TopNav, type NavItem } from '../_lib/panel-nav'
import { SignOutButton } from '../_lib/sign-out-button'

/**
 * Staff shell. Wide screens get the links in the header; phones get a bottom
 * tab bar within thumb reach. The header reads the session, so it streams
 * inside Suspense. It is not a security boundary: every page and action
 * calls requireStaff.
 */
export default function PanelLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <div className="min-h-dvh bg-surface text-ink">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-40 focus:bg-surface-raised focus:px-3 focus:py-2"
      >
        Pular para o conteúdo
      </a>
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-x-8 px-4 py-2 sm:px-6 md:py-3">
          <Link href="/admin" className="py-1 font-display text-2xl tracking-wide">
            Ayra
          </Link>
          <Suspense fallback={<div className="h-11 w-32" aria-hidden="true" />}>
            <PanelNav />
          </Suspense>
        </div>
      </header>
      <main
        id="conteudo"
        className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-6 pb-32 sm:px-6 md:gap-8 md:py-10"
      >
        {children}
      </main>
    </div>
  )
}

async function PanelNav() {
  // Read only: the page itself redirects (and keeps ?next) when access is denied.
  const staff = await getStaffContext()
  if (!staff) return null
  const items: NavItem[] = [
    { href: '/admin', label: 'Hoje', icon: 'today' },
    { href: '/admin/agenda', label: 'Agenda', icon: 'agenda' },
    { href: '/admin/pacientes', label: 'Pacientes', icon: 'patients' },
  ]
  if (staff.roles.includes('owner')) {
    items.push(
      { href: '/admin/equipe', label: 'Equipe', icon: 'team' },
      { href: '/admin/configuracoes', label: 'Configurações', short: 'Ajustes', icon: 'settings' },
    )
  }
  const firstName = staff.fullName.split(' ')[0] || 'Equipe'
  const roles = staff.roles.map((r) => ROLE_LABELS[r]).join(', ')
  return (
    <>
      <div className="flex items-center gap-6">
        <TopNav items={items} />
        <div className="flex items-center gap-3 text-sm">
          <span className="text-ink-muted">
            <span className="md:hidden">{firstName}</span>
            <span className="hidden md:inline">
              {staff.fullName || 'Equipe'} · {roles}
            </span>
          </span>
          <SignOutButton />
        </div>
      </div>
      <TabBar items={items} />
    </>
  )
}
