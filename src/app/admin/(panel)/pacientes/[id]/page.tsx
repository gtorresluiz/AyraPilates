import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import {
  cpfVault,
  formatPhone,
  getPatient,
  maskCpf,
  ORIGIN_LABELS,
  PATIENT_ORIGINS,
} from '@/modules/patients'
import { requireStaff } from '@/shared/auth/staff'
import { hasFieldCrypto } from '@/shared/crypto/server'
import { userDb } from '@/shared/db/client'
import { Notice } from '@/shared/ui'
import { updatePatientAction } from '../actions'
import { PatientForm } from '../patient-form'

export const metadata: Metadata = { title: 'Paciente', robots: { index: false, follow: false } }

export default async function PatientPage({
  params,
  searchParams,
}: PageProps<'/admin/pacientes/[id]'>) {
  const { id } = await params
  const staff = await requireStaff({ next: `/admin/pacientes/${id}` })
  if (!z.uuid().safeParse(id).success) notFound()
  const patient = await getPatient(
    { db: userDb(), claims: staff.dbClaims, correlationId: staff.correlationId },
    id,
  )
  // RLS: a therapist outside the care team gets "not found", same as a wrong id.
  if (!patient) notFound()
  const created = (await searchParams).criado === '1'
  const vault = cpfVault()
  const cpfMasked =
    patient.cpfEnc && vault ? maskCpf(vault.open(patient.cpfEnc, staff.clinicId, patient.id)) : null

  return (
    <>
      <nav aria-label="Trilha" className="text-sm">
        <Link href="/admin/pacientes" className="text-accent underline underline-offset-4">
          Pacientes
        </Link>
      </nav>
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl">{patient.fullName}</h1>
        <p className="text-ink-muted tabular">
          {[formatPhone(patient.phoneE164), patient.email].filter(Boolean).join(' · ')}
        </p>
      </header>
      {created ? <Notice tone="success">Paciente cadastrado.</Notice> : null}

      <section aria-labelledby="dados" className="flex flex-col gap-4">
        <h2 id="dados" className="text-lg font-medium">
          Cadastro
        </h2>
        <PatientForm
          action={updatePatientAction.bind(null, patient.id, patient.version)}
          initial={{
            fullName: patient.fullName,
            email: patient.email ?? '',
            phone: formatPhone(patient.phoneE164),
            birthDate: patient.birthDate ?? '',
            origin: patient.origin ?? '',
          }}
          origins={PATIENT_ORIGINS.map((o) => ({ value: o, label: ORIGIN_LABELS[o] }))}
          cpfOnFile={cpfMasked}
          cpfEnabled={hasFieldCrypto()}
          submitLabel="Salvar alterações"
        />
      </section>
    </>
  )
}
