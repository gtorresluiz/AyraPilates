import type { Metadata } from 'next'
import Link from 'next/link'
import { ORIGIN_LABELS, PATIENT_ORIGINS } from '@/modules/patients'
import { requireStaff } from '@/shared/auth/staff'
import { hasFieldCrypto } from '@/shared/crypto/server'
import { createPatientAction } from '../actions'
import { PatientForm } from '../patient-form'

export const metadata: Metadata = {
  title: 'Novo paciente',
  robots: { index: false, follow: false },
}

export default async function NewPatientPage() {
  await requireStaff({ next: '/admin/pacientes/novo' })
  return (
    <>
      <nav aria-label="Trilha" className="text-sm">
        <Link href="/admin/pacientes" className="text-accent underline underline-offset-4">
          Pacientes
        </Link>
      </nav>
      <h1 className="font-display text-3xl">Novo paciente</h1>
      <p className="max-w-prose text-ink-muted">
        Só o necessário para agendar e contatar. Informações de saúde ficam no prontuário, nunca
        aqui.
      </p>
      <PatientForm
        action={createPatientAction}
        origins={PATIENT_ORIGINS.map((o) => ({ value: o, label: ORIGIN_LABELS[o] }))}
        cpfEnabled={hasFieldCrypto()}
        submitLabel="Cadastrar"
      />
    </>
  )
}
