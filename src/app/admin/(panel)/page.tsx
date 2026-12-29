import type { Metadata } from 'next'
import { requireStaff } from '@/shared/auth/staff'
import { EmptyState } from '@/shared/ui'

export const metadata: Metadata = { title: 'Hoje', robots: { index: false, follow: false } }

const DATE = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Sao_Paulo',
})

export default async function TodayPage() {
  const staff = await requireStaff({ next: '/admin' })
  const firstName = staff.fullName.split(' ')[0]
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-ink-muted first-letter:uppercase">{DATE.format(new Date())}</p>
        <h1 className="font-display text-3xl">{firstName ? `Olá, ${firstName}` : 'Hoje'}</h1>
      </div>
      <EmptyState title="A agenda do dia aparecerá aqui.">
        Quando a agenda estiver ativa, esta tela mostrará os atendimentos de hoje, por horário.
      </EmptyState>
    </>
  )
}
