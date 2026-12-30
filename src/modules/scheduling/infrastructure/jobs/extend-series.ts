import 'server-only'
import { sql } from 'drizzle-orm'
import type { Err } from '@/shared/errors'
import { mapPgError } from '@/shared/errors'
import { withSystem } from '@/shared/db/service'
import { extendSeries } from '../../application/use-cases'
import type { AgendaUnitOfWork } from '../../application/ports'
import { agendaStore } from '../agenda-store'

class Rollback {
  constructor(readonly result: Err) {}
}

/** Unit of work as the system (privileged connection, audited as "system"). */
function systemUnitOfWork(correlationId: string, clinicId: string): AgendaUnitOfWork {
  return async (fn) => {
    try {
      return await withSystem(correlationId, async (tx) => {
        const r = await fn(agendaStore(tx, clinicId))
        if (!r.ok) throw new Rollback(r)
        return r
      })
    } catch (e) {
      if (e instanceof Rollback) return e.result
      const mapped = mapPgError(e)
      if (mapped) return mapped
      throw e
    }
  }
}

export type ExtendReport = { series: number; created: number; skipped: number; failed: number }

/**
 * Daily: keeps every running series materialized up to the horizon
 * (MATERIALIZATION_HORIZON_DAYS). Idempotent: dates already generated or
 * skipped are not touched. One transaction per series, so one failure does
 * not hold back the others.
 */
export async function extendAllSeries(correlationId: string, now: Date): Promise<ExtendReport> {
  const rows = await withSystem(correlationId, (tx) =>
    tx.execute<{ id: string; clinic_id: string }>(sql`
      select rs.id, rs.clinic_id from public.recurring_series rs
      join public.clinics c on c.id = rs.clinic_id
      where rs.ends_on is null or rs.ends_on >= (now() at time zone c.timezone)::date
      order by rs.clinic_id, rs.id`),
  )
  const report: ExtendReport = { series: rows.length, created: 0, skipped: 0, failed: 0 }
  for (const s of rows) {
    const r = await extendSeries(
      systemUnitOfWork(correlationId, s.clinic_id),
      { kind: 'staff', now },
      s.id,
    )
    if (r.ok) {
      report.created += r.value.created.length
      report.skipped += r.value.skipped.length
    } else {
      report.failed++
    }
  }
  return report
}
