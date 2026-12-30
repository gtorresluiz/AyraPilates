import { exportPatients, formatPhone, ORIGIN_LABELS, toCsv } from '@/modules/patients'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'

/**
 * Owner-only CSV export (docs/security.md §1). POST, so a link preview or a
 * prefetch never triggers it; the export is written to the audit log in the
 * same transaction as the read.
 */
export async function POST() {
  const staff = await requireStaff({ roles: ['owner'] })
  const rows = await exportPatients({
    db: userDb(),
    claims: staff.dbClaims,
    correlationId: staff.correlationId,
  })
  const csv = toCsv(
    ['Nome', 'Celular', 'E-mail', 'Nascimento', 'Origem', 'Cadastrado em'],
    rows.map((r) => [
      r.fullName,
      formatPhone(r.phoneE164),
      r.email,
      r.birthDate,
      r.origin ? ORIGIN_LABELS[r.origin] : null,
      r.createdAt.toISOString().slice(0, 10),
    ]),
  )
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      // Generic name: no clinic or person in it.
      'content-disposition': 'attachment; filename="pacientes.csv"',
      'cache-control': 'no-store',
    },
  })
}
