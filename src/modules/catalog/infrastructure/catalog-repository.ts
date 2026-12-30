import 'server-only'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import type { DbClaims, UserScopedDb } from '@/shared/db'
import {
  blocks,
  clinicSettings,
  equipmentTypes,
  resources,
  scheduleExceptions,
  serviceRequirements,
  services,
  workingHours,
} from '@/shared/db/schema'
import { err, mapPgError, ok, type Result } from '@/shared/errors'
import { addDays, zonedToInstant } from '@/shared/time'
import type { BlockInput, ResourceInput, ServiceInput, SettingsInput } from '../application/schemas'

export type Scope = { db: UserScopedDb; claims: DbClaims; correlationId: string }
const meta = (s: Scope) => ({ correlationId: s.correlationId })

async function guard<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn()
  } catch (e) {
    const m = mapPgError(e)
    if (m) return m
    throw e
  }
}

const clinicOf = (s: Scope) => s.claims.clinic_id ?? ''

/* ----------------------------------------------------------------------------
 * Services
 * ------------------------------------------------------------------------- */

export type ServiceRow = typeof services.$inferSelect & {
  professional: string // 'any' | resource id
  room: string // 'none' | 'any' | resource id
  equipmentType: string // 'none' | type id
}

export async function listServices(s: Scope): Promise<ServiceRow[]> {
  return s.db.withUser(s.claims, meta(s), async (tx) => {
    const rows = await tx
      .select()
      .from(services)
      .where(isNull(services.deletedAt))
      .orderBy(asc(services.name))
    const reqs = await tx.select().from(serviceRequirements)
    return rows.map((r) => withRequirementChoices(r, reqs))
  })
}

function withRequirementChoices(
  r: typeof services.$inferSelect,
  reqs: (typeof serviceRequirements.$inferSelect)[],
): ServiceRow {
  const mine = reqs.filter((q) => q.serviceId === r.id)
  const pro = mine.find((q) => q.resourceKind === 'professional')
  const room = mine.find((q) => q.resourceKind === 'room')
  const eq = mine.find((q) => q.resourceKind === 'equipment')
  return {
    ...r,
    professional: pro?.resourceId ?? 'any',
    room: room ? (room.resourceId ?? 'any') : 'none',
    equipmentType: eq?.equipmentTypeId ?? 'none',
  }
}

/** Insert (id null) or update with optimistic concurrency; requirements replaced. */
export function saveService(
  s: Scope,
  id: string | null,
  input: ServiceInput,
): Promise<Result<{ id: string }>> {
  return guard(() =>
    s.db.withUser(s.claims, meta(s), async (tx) => {
      const values = {
        name: input.name,
        description: input.description,
        modality: input.modality,
        durationMinutes: input.durationMinutes,
        bufferBeforeMinutes: input.bufferBeforeMinutes,
        bufferAfterMinutes: input.bufferAfterMinutes,
        capacity: input.capacity,
        priceCents: input.price,
        onlineBooking: input.onlineBooking,
        confirmation: input.confirmation,
        holdMinutes: input.holdMinutes,
        color: input.color,
        active: input.active,
      }
      let serviceId = id
      if (serviceId) {
        const rows = await tx
          .update(services)
          .set(values)
          .where(and(eq(services.id, serviceId), eq(services.version, input.version)))
          .returning({ id: services.id })
        if (!rows[0]) return err('STALE_VERSION')
        await tx.delete(serviceRequirements).where(eq(serviceRequirements.serviceId, serviceId))
      } else {
        const [row] = await tx
          .insert(services)
          .values({ clinicId: clinicOf(s), ...values })
          .returning({ id: services.id })
        serviceId = row!.id
      }
      const reqs: (typeof serviceRequirements.$inferInsert)[] = [
        {
          clinicId: clinicOf(s),
          serviceId,
          scope: 'session',
          resourceKind: 'professional',
          resourceId: input.professional === 'any' ? null : input.professional,
        },
      ]
      if (input.room !== 'none') {
        reqs.push({
          clinicId: clinicOf(s),
          serviceId,
          scope: 'session',
          resourceKind: 'room',
          resourceId: input.room === 'any' ? null : input.room,
        })
      }
      if (input.equipmentType !== 'none') {
        reqs.push({
          clinicId: clinicOf(s),
          serviceId,
          // A group class gives each student a device; an individual session one.
          scope: input.modality === 'group' ? 'per_enrollment' : 'session',
          resourceKind: 'equipment',
          equipmentTypeId: input.equipmentType,
        })
      }
      await tx.insert(serviceRequirements).values(reqs)
      return ok({ id: serviceId })
    }),
  )
}

export function archiveService(s: Scope, id: string, version: number): Promise<Result<true>> {
  return guard(() =>
    s.db.withUser(s.claims, meta(s), async (tx) => {
      const rows = await tx
        .update(services)
        .set({ deletedAt: new Date(), active: false })
        .where(and(eq(services.id, id), eq(services.version, version)))
        .returning({ id: services.id })
      return rows[0] ? ok(true as const) : err('STALE_VERSION')
    }),
  )
}

/* ----------------------------------------------------------------------------
 * Resources and equipment types
 * ------------------------------------------------------------------------- */

export type ResourceRow = typeof resources.$inferSelect & { typeName: string | null }

export async function listResources(s: Scope): Promise<ResourceRow[]> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx
      .select({ r: resources, typeName: equipmentTypes.name })
      .from(resources)
      .leftJoin(equipmentTypes, eq(equipmentTypes.id, resources.equipmentTypeId))
      .where(isNull(resources.deletedAt))
      .orderBy(asc(resources.kind), asc(resources.name)),
  )
  return rows.map((x) => ({ ...x.r, typeName: x.typeName }))
}

export function saveResource(
  s: Scope,
  id: string | null,
  input: ResourceInput,
): Promise<Result<{ id: string }>> {
  return guard(() =>
    s.db.withUser(s.claims, meta(s), async (tx) => {
      const values = {
        kind: input.kind,
        name: input.name,
        userId: input.userId,
        equipmentTypeId: input.equipmentTypeId,
        sharing: input.sharing,
        capacity: input.capacity,
      }
      if (id) {
        const rows = await tx
          .update(resources)
          .set(values)
          .where(and(eq(resources.id, id), eq(resources.version, input.version)))
          .returning({ id: resources.id })
        return rows[0] ? ok({ id }) : err('STALE_VERSION')
      }
      const [row] = await tx
        .insert(resources)
        .values({ clinicId: clinicOf(s), ...values })
        .returning({ id: resources.id })
      return ok({ id: row!.id })
    }),
  )
}

/** Soft delete; refused while the resource has future bookings. */
export function archiveResource(s: Scope, id: string, version: number): Promise<Result<true>> {
  return guard(() =>
    s.db.withUser(s.claims, meta(s), async (tx) => {
      const busy = await tx.execute(sql`
        select 1 from public.allocations
        where resource_id = ${id} and active and block_id is null and upper(during) > now() limit 1`)
      if (busy.length) return err('CONFLICT', { reason: 'future_bookings' })
      const rows = await tx
        .update(resources)
        .set({ deletedAt: new Date() })
        .where(and(eq(resources.id, id), eq(resources.version, version)))
        .returning({ id: resources.id })
      return rows[0] ? ok(true as const) : err('STALE_VERSION')
    }),
  )
}

export async function listEquipmentTypes(s: Scope) {
  return s.db.withUser(s.claims, meta(s), (tx) =>
    tx
      .select({ id: equipmentTypes.id, name: equipmentTypes.name })
      .from(equipmentTypes)
      .where(isNull(equipmentTypes.deletedAt))
      .orderBy(asc(equipmentTypes.name)),
  )
}

export function createEquipmentType(s: Scope, name: string): Promise<Result<{ id: string }>> {
  return guard(async () => {
    const [row] = await s.db.withUser(s.claims, meta(s), (tx) =>
      tx
        .insert(equipmentTypes)
        .values({ clinicId: clinicOf(s), name })
        .returning({ id: equipmentTypes.id }),
    )
    return ok({ id: row!.id })
  })
}

/* ----------------------------------------------------------------------------
 * Working hours and exceptions
 * ------------------------------------------------------------------------- */

export async function getWeeklyHours(s: Scope, resourceId: string) {
  return s.db.withUser(s.claims, meta(s), (tx) =>
    tx
      .select({
        weekday: workingHours.weekday,
        start: sql<string>`to_char(${workingHours.startLocal}, 'HH24:MI')`,
        end: sql<string>`to_char(${workingHours.endLocal}, 'HH24:MI')`,
      })
      .from(workingHours)
      .where(and(eq(workingHours.resourceId, resourceId), isNull(workingHours.validFrom)))
      .orderBy(asc(workingHours.weekday), asc(workingHours.startLocal)),
  )
}

/** Replaces the open-ended weekly hours of a resource in one transaction. */
export function replaceWeeklyHours(
  s: Scope,
  resourceId: string,
  rows: { weekday: number; start: string; end: string }[],
): Promise<Result<true>> {
  return guard(() =>
    s.db.withUser(s.claims, meta(s), async (tx) => {
      await tx
        .delete(workingHours)
        .where(and(eq(workingHours.resourceId, resourceId), isNull(workingHours.validFrom)))
      if (rows.length) {
        await tx.insert(workingHours).values(
          rows.map((r) => ({
            clinicId: clinicOf(s),
            resourceId,
            weekday: r.weekday,
            startLocal: r.start,
            endLocal: r.end,
          })),
        )
      }
      return ok(true as const)
    }),
  )
}

export async function listExceptions(s: Scope, resourceId: string, fromDate: string) {
  return s.db.withUser(s.claims, meta(s), (tx) =>
    tx
      .select({
        id: scheduleExceptions.id,
        date: scheduleExceptions.onDate,
        start: sql<string | null>`to_char(${scheduleExceptions.startLocal}, 'HH24:MI')`,
        end: sql<string | null>`to_char(${scheduleExceptions.endLocal}, 'HH24:MI')`,
        note: scheduleExceptions.note,
      })
      .from(scheduleExceptions)
      .where(
        and(
          eq(scheduleExceptions.resourceId, resourceId),
          sql`${scheduleExceptions.onDate} >= ${fromDate}::date`,
        ),
      )
      .orderBy(asc(scheduleExceptions.onDate)),
  )
}

export function addException(
  s: Scope,
  resourceId: string,
  e: { date: string; start: string | null; end: string | null; note: string | null },
): Promise<Result<true>> {
  return guard(async () => {
    await s.db.withUser(s.claims, meta(s), (tx) =>
      tx.insert(scheduleExceptions).values({
        clinicId: clinicOf(s),
        resourceId,
        onDate: e.date,
        startLocal: e.start,
        endLocal: e.end,
        note: e.note,
      }),
    )
    return ok(true as const)
  })
}

export function removeException(s: Scope, id: string): Promise<Result<true>> {
  return guard(async () => {
    await s.db.withUser(s.claims, meta(s), (tx) =>
      tx.delete(scheduleExceptions).where(eq(scheduleExceptions.id, id)),
    )
    return ok(true as const)
  })
}

/* ----------------------------------------------------------------------------
 * Blocks (holidays, vacations, days off)
 * ------------------------------------------------------------------------- */

export type BlockRow = {
  id: string
  scope: 'clinic' | 'resource'
  resourceName: string | null
  startsAt: Date
  endsAt: Date
  reason: BlockInput['reason']
  note: string | null
}

export async function listBlocks(s: Scope, from: Date): Promise<BlockRow[]> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{
      id: string
      scope: 'clinic' | 'resource'
      resource_name: string | null
      starts_at: Date
      ends_at: Date
      reason: BlockInput['reason']
      note: string | null
    }>(sql`
      select b.id, b.scope, r.name as resource_name, lower(b.during) as starts_at,
             upper(b.during) as ends_at, b.reason, b.note
      from public.blocks b left join public.resources r on r.id = b.resource_id
      where upper(b.during) > ${from.toISOString()}::timestamptz
      order by lower(b.during)`),
  )
  return rows.map((r) => ({
    id: r.id,
    scope: r.scope,
    resourceName: r.resource_name,
    startsAt: new Date(r.starts_at),
    endsAt: new Date(r.ends_at),
    reason: r.reason,
    note: r.note,
  }))
}

export type AffectedSession = { id: string; startsAt: Date; serviceName: string; people: number }

/** The block's instants in the clinic zone: end time empty = end of that day. */
export function blockRange(b: BlockInput, timeZone: string): { start: Date; end: Date } {
  const start = zonedToInstant(b.startDate, b.startTime || '00:00', timeZone)
  const end = b.endTime
    ? zonedToInstant(b.endDate, b.endTime, timeZone)
    : zonedToInstant(addDays(b.endDate, 1), '00:00', timeZone)
  return { start, end }
}

/**
 * Creates the block. A block cannot go over active bookings (the database
 * refuses it); in that case the affected sessions are returned so staff can
 * cancel or move them first (docs/database.md §5).
 */
export function createBlock(
  s: Scope,
  b: BlockInput,
  timeZone: string,
): Promise<Result<{ id: string }>> {
  const { start, end } = blockRange(b, timeZone)
  return guard(async () => {
    const affected = await sessionsInRange(
      s,
      start,
      end,
      b.scope === 'clinic' ? null : b.resourceId,
    )
    if (affected.length) return err('SLOT_TAKEN', { affected })
    const [row] = await s.db.withUser(s.claims, meta(s), (tx) =>
      tx
        .insert(blocks)
        .values({
          clinicId: clinicOf(s),
          scope: b.scope,
          resourceId: b.scope === 'resource' ? b.resourceId : null,
          during:
            sql`tstzrange(${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz, '[)')` as unknown as string,
          reason: b.reason,
          note: b.note,
        })
        .returning({ id: blocks.id }),
    )
    return ok({ id: row!.id })
  })
}

async function sessionsInRange(
  s: Scope,
  start: Date,
  end: Date,
  resourceId: string | null,
): Promise<AffectedSession[]> {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{ id: string; starts_at: Date; service_name: string; people: number }>(sql`
      select distinct s.id, s.starts_at, sv.name as service_name, s.active_enrollments as people
      from public.allocations a
      join public.sessions s on s.id = coalesce(a.session_id,
        (select e.session_id from public.enrollments e where e.id = a.enrollment_id))
      join public.services sv on sv.id = s.service_id
      where a.active and a.block_id is null
        and a.during && tstzrange(${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz, '[)')
        and (${resourceId}::uuid is null or a.resource_id = ${resourceId}::uuid)
      order by s.starts_at
      limit 50`),
  )
  return rows.map((r) => ({
    id: r.id,
    startsAt: new Date(r.starts_at),
    serviceName: r.service_name,
    people: r.people,
  }))
}

export function removeBlock(s: Scope, id: string): Promise<Result<true>> {
  return guard(async () => {
    await s.db.withUser(s.claims, meta(s), (tx) => tx.delete(blocks).where(eq(blocks.id, id)))
    return ok(true as const)
  })
}

/* ----------------------------------------------------------------------------
 * Clinic settings (booking rules)
 * ------------------------------------------------------------------------- */

export async function getSettings(s: Scope) {
  const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
    tx.execute<{
      timezone: string
      min_lead_minutes: number
      max_lead_days: number
      cancel_deadline_hours: number
      late_cancel_effect: 'consume' | 'refund'
      no_show_effect: 'consume' | 'refund'
      slot_granularity_minutes: number
      defaults_confirmed: boolean
      version: number
    }>(sql`
      select c.timezone, cs.min_lead_minutes, cs.max_lead_days, cs.cancel_deadline_hours,
             cs.late_cancel_effect, cs.no_show_effect, cs.slot_granularity_minutes,
             cs.defaults_confirmed, cs.version
      from public.clinic_settings cs join public.clinics c on c.id = cs.clinic_id`),
  )
  const r = rows[0]
  if (!r) return null
  return {
    timeZone: r.timezone,
    minLeadMinutes: r.min_lead_minutes,
    maxLeadDays: r.max_lead_days,
    cancelDeadlineHours: r.cancel_deadline_hours,
    lateCancelEffect: r.late_cancel_effect,
    noShowEffect: r.no_show_effect,
    slotGranularityMinutes: r.slot_granularity_minutes,
    defaultsConfirmed: r.defaults_confirmed,
    version: r.version,
  }
}

export function saveSettings(s: Scope, input: SettingsInput): Promise<Result<true>> {
  return guard(async () => {
    const rows = await s.db.withUser(s.claims, meta(s), (tx) =>
      tx
        .update(clinicSettings)
        .set({
          minLeadMinutes: input.minLeadMinutes,
          maxLeadDays: input.maxLeadDays,
          cancelDeadlineHours: input.cancelDeadlineHours,
          lateCancelEffect: input.lateCancelEffect,
          noShowEffect: input.noShowEffect,
          slotGranularityMinutes: input.slotGranularityMinutes,
          defaultsConfirmed: true,
        })
        .where(eq(clinicSettings.version, input.version))
        .returning({ v: clinicSettings.version }),
    )
    return rows[0] ? ok(true as const) : err('STALE_VERSION')
  })
}
