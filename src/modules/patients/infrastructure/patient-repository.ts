import 'server-only'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DbClaims, UserScopedDb } from '@/shared/db'
import { patients } from '@/shared/db/schema'
import { err, mapPgError, ok, type Result } from '@/shared/errors'
import type { DuplicateCandidate } from '../domain/duplicates'
import type { PatientRepository, SealedCpf } from '../application/ports'
import type { PatientOrigin } from '../application/schemas'

export type Scope = { db: UserScopedDb; claims: DbClaims; correlationId: string }

const meta = (s: Scope) => ({ correlationId: s.correlationId })

async function mapped<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn()
  } catch (e) {
    const m = mapPgError(e)
    if (m) return m
    throw e
  }
}

/** Writes run as the acting user under RLS (therapists only reach their care team). */
export function patientRepository(s: Scope): PatientRepository {
  return {
    async duplicates(f) {
      const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
        tx.execute<{
          id: string
          full_name: string
          same_cpf: boolean
          same_phone: boolean
          same_email: boolean
          same_birth: boolean
          sim: number
        }>(sql`
          select p.id, p.full_name,
                 coalesce(p.cpf_hmac = ${f.cpfHmac}, false) as same_cpf,
                 coalesce(p.phone_e164 = ${f.phoneE164}, false) as same_phone,
                 coalesce(lower(p.email) = lower(${f.email}), false) as same_email,
                 coalesce(p.birth_date = ${f.birthDate}::date, false) as same_birth,
                 extensions.similarity(p.search_name, app.f_unaccent(lower(${f.fullName})))::float8 as sim
          from public.patients p
          where p.deleted_at is null
            and (p.cpf_hmac = ${f.cpfHmac}
                 or p.phone_e164 = ${f.phoneE164}
                 or lower(p.email) = lower(${f.email})
                 or p.search_name operator(extensions.%) app.f_unaccent(lower(${f.fullName})))
          order by sim desc
          limit 8`),
      )
      return rows.map((r): DuplicateCandidate => ({
        id: r.id,
        fullName: r.full_name,
        sameCpf: r.same_cpf,
        samePhone: r.same_phone,
        sameEmail: r.same_email,
        sameBirthDate: r.same_birth,
        nameSimilarity: Number(r.sim),
      }))
    },

    insert(id, f, cpf) {
      return mapped(async () => {
        const clinicId = s.claims.clinic_id
        if (!clinicId) return err('FORBIDDEN')
        // No RETURNING: a therapist's row becomes visible only after the
        // care-team trigger, and RETURNING is checked against the SELECT policy.
        await s.db.withUser(s.claims, meta(s), (tx) =>
          tx.insert(patients).values({ id, clinicId, ...f, ...sealedColumns(cpf) }),
        )
        return ok({ id })
      })
    },

    update(id, expectedVersion, f, cpf) {
      return mapped(async () => {
        const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
          tx
            .update(patients)
            .set({ ...f, ...(cpf === undefined ? {} : sealedColumns(cpf)) })
            .where(
              and(
                eq(patients.id, id),
                eq(patients.version, expectedVersion),
                isNull(patients.deletedAt),
              ),
            )
            .returning({ version: patients.version }),
        )
        const row = rows[0]
        if (row) return ok({ version: row.version })
        const exists = await s.db.withUser(s.claims, meta(s), (tx) =>
          tx.select({ id: patients.id }).from(patients).where(eq(patients.id, id)),
        )
        return err(exists.length ? 'STALE_VERSION' : 'NOT_FOUND')
      })
    },
  }
}

function sealedColumns(cpf: SealedCpf | null) {
  return cpf
    ? { cpfEnc: cpf.enc, cpfKeyVersion: cpf.keyVersion, cpfHmac: cpf.hmac }
    : { cpfEnc: null, cpfKeyVersion: null, cpfHmac: null }
}

export type PatientListItem = {
  id: string
  fullName: string
  phoneE164: string | null
  email: string | null
  birthDate: string | null
}

export const PAGE_SIZE = 25

/**
 * Server-side search: accent-insensitive name (trigram), phone digits, or the
 * exact CPF through its blind index. Paginated.
 */
export async function searchPatients(
  s: Scope,
  q: string,
  page: number,
  cpfIndex: Buffer | null,
): Promise<{ rows: PatientListItem[]; total: number }> {
  const term = q.trim()
  const phoneDigits = term.replace(/\D+/g, '')
  const byPhone = phoneDigits.length >= 8 && /^[\d\s()+-]+$/.test(term)
  const where = !term
    ? sql`true`
    : cpfIndex
      ? sql`p.cpf_hmac = ${cpfIndex}`
      : byPhone
        ? sql`p.phone_e164 like ${'%' + phoneDigits + '%'}`
        : sql`(p.search_name like '%' || app.f_unaccent(lower(${term})) || '%'
               or p.search_name operator(extensions.%) app.f_unaccent(lower(${term})))`
  const order =
    term && !cpfIndex && !byPhone
      ? sql`extensions.similarity(p.search_name, app.f_unaccent(lower(${term}))) desc, p.full_name`
      : sql`p.full_name`
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{
      id: string
      full_name: string
      phone_e164: string | null
      email: string | null
      birth_date: string | null
      total: number
    }>(sql`
      select p.id, p.full_name, p.phone_e164, p.email, p.birth_date::text as birth_date,
             count(*) over ()::int as total
      from public.patients p
      where p.deleted_at is null and ${where}
      order by ${order}
      limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`),
  )
  return {
    total: rows[0]?.total ?? 0,
    rows: rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      phoneE164: r.phone_e164,
      email: r.email,
      birthDate: r.birth_date,
    })),
  }
}

export type PatientDetail = PatientListItem & {
  origin: PatientOrigin | null
  cpfEnc: Buffer | null
  version: number
  createdAt: Date
}

export async function getPatient(s: Scope, id: string): Promise<PatientDetail | null> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx
      .select({
        id: patients.id,
        fullName: patients.fullName,
        phoneE164: patients.phoneE164,
        email: patients.email,
        birthDate: patients.birthDate,
        origin: patients.origin,
        cpfEnc: patients.cpfEnc,
        version: patients.version,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .where(and(eq(patients.id, id), isNull(patients.deletedAt))),
  )
  return rows[0] ?? null
}

/** Every active patient, for the owner's CSV export. The export is audited. */
export async function exportPatients(s: Scope): Promise<PatientDetail[]> {
  return s.db.withUser(s.claims, meta(s), async (tx) => {
    await tx.execute(sql`select app.audit_event('export', 'patients', null, array['csv'])`)
    return tx
      .select({
        id: patients.id,
        fullName: patients.fullName,
        phoneE164: patients.phoneE164,
        email: patients.email,
        birthDate: patients.birthDate,
        origin: patients.origin,
        cpfEnc: sql<null>`null`,
        version: patients.version,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .where(isNull(patients.deletedAt))
      .orderBy(patients.fullName)
  })
}
