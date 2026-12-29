import type { Metadata } from 'next'
import Link from 'next/link'
import { ForbiddenState } from '@/shared/ui'

export const metadata: Metadata = {
  title: 'Sem permissão',
  robots: { index: false, follow: false },
}

export default function ForbiddenPage() {
  return (
    <>
      <h1 className="font-display text-3xl">Sem permissão</h1>
      <ForbiddenState />
      <Link
        href="/admin"
        className="inline-flex min-h-11 items-center self-start text-sm text-accent underline underline-offset-4"
      >
        Voltar para o início
      </Link>
    </>
  )
}
