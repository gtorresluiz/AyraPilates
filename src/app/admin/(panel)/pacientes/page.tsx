import type { Metadata } from 'next'
import Link from 'next/link'
import {
  cpfVault,
  digits,
  formatPhone,
  isValidCpf,
  PAGE_SIZE,
  patientSearchSchema,
  searchPatients,
} from '@/modules/patients'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { EmptyState } from '@/shared/ui'

export const metadata: Metadata = { title: 'Pacientes', robots: { index: false, follow: false } }

const BIRTH = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })

export default async function PatientsPage({ searchParams }: PageProps<'/admin/pacientes'>) {
  const staff = await requireStaff({ next: '/admin/pacientes' })
  const sp = await searchParams
  const { q, page } = patientSearchSchema.parse({ q: sp.q ?? '', page: sp.pagina ?? 1 })
  const cpf = digits(q)
  const vault = cpfVault()
  const cpfIndex = vault && /^[\d.\-\s]+$/.test(q) && isValidCpf(cpf) ? vault.index(cpf) : null
  const { rows, total } = await searchPatients(
    { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId },
    q,
    page,
    cpfIndex,
  )
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const href = (p: number) =>
    `/admin/pacientes?${new URLSearchParams({ ...(q ? { q } : {}), pagina: String(p) })}`
  const isOwner = staff.roles.includes('owner')

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl">Pacientes</h1>
        <Link
          href="/admin/pacientes/novo"
          className="inline-flex min-h-11 items-center rounded-xs bg-ink px-5 text-sm font-medium text-surface hover:bg-grafite"
        >
          Novo paciente
        </Link>
      </div>

      <form role="search" className="flex flex-wrap items-end gap-3" action="/admin/pacientes">
        <div className="flex min-w-64 flex-1 flex-col gap-1.5">
          <label htmlFor="q" className="text-sm font-medium">
            Buscar por nome, celular ou CPF
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            autoComplete="off"
            className="min-h-11 rounded-xs border border-control-border bg-surface-raised px-3"
          />
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-xs border border-ink px-5 text-sm font-medium hover:bg-surface-muted"
        >
          Buscar
        </button>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title={q ? 'Nenhum paciente encontrado.' : 'Nenhum paciente cadastrado ainda.'}
          action={
            <Link href="/admin/pacientes/novo" className="text-accent underline underline-offset-4">
              Cadastrar paciente
            </Link>
          }
        >
          {q ? 'Confira a grafia ou busque pelo celular.' : null}
        </EmptyState>
      ) : (
        <section aria-labelledby="resultado" className="flex flex-col gap-3">
          <h2 id="resultado" className="sr-only">
            Resultado
          </h2>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {total === 1 ? '1 paciente' : `${total} pacientes`}
            {q ? ` para “${q}”` : ''}
          </p>
          <ul className="flex flex-col divide-y divide-rule border-y border-rule">
            {rows.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/admin/pacientes/${p.id}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-surface-muted"
                >
                  <span className="font-medium">{p.fullName}</span>
                  <span className="flex gap-4 text-sm text-ink-muted tabular">
                    {p.phoneE164 ? <span>{formatPhone(p.phoneE164)}</span> : null}
                    {p.birthDate ? <span>{BIRTH.format(new Date(p.birthDate))}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav aria-label="Páginas" className="flex items-center gap-4 text-sm">
              {page > 1 ? (
                <Link
                  href={href(page - 1)}
                  className="min-h-11 content-center underline underline-offset-4"
                >
                  Anterior
                </Link>
              ) : null}
              <span className="text-ink-muted">
                Página {page} de {pages}
              </span>
              {page < pages ? (
                <Link
                  href={href(page + 1)}
                  className="min-h-11 content-center underline underline-offset-4"
                >
                  Próxima
                </Link>
              ) : null}
            </nav>
          ) : null}
        </section>
      )}

      {isOwner ? (
        <section
          aria-labelledby="exportar"
          className="flex flex-col gap-2 border-t border-rule pt-6"
        >
          <h2 id="exportar" className="text-lg font-medium">
            Exportar
          </h2>
          <p className="max-w-prose text-sm text-ink-muted">
            Planilha com nome, contato, nascimento e origem de todos os pacientes ativos. Sem CPF e
            sem dados clínicos. A exportação fica registrada na auditoria.
          </p>
          <form method="post" action="/admin/pacientes/exportar">
            <button
              type="submit"
              className="min-h-11 rounded-xs border border-ink px-5 text-sm font-medium hover:bg-surface-muted"
            >
              Baixar planilha (CSV)
            </button>
          </form>
        </section>
      ) : null}
    </>
  )
}
