import { err, ok, type Result } from '@/shared/errors'
import { localDateOf, type LocalDate, type LocalTime } from '@/shared/time'
import { checkSlot, slotsBetween, type ResourceCalendar, type Slot } from '../domain/availability'
import { checkBookingWindow } from '../domain/policy'
import type { Actor, ClinicPolicy, RequirementSpec, ServiceSpec } from './ports'
import {
  findSlots,
  requirementsFor,
  search,
  suggestions,
  type AvailabilityReader,
} from './use-cases'

/**
 * Online booking by visitors without an account (docs/architecture.md §8).
 * The gateway reaches the database only through the narrow functions of
 * migration 20261229000600; availability is computed here, with the same
 * domain code as the admin, from a snapshot that carries no personal data.
 */

export type PublicService = {
  id: string
  name: string
  description: string | null
  durationMinutes: number
  confirmation: 'auto' | 'manual'
  professionals: { id: string; name: string }[]
}

export type SnapshotResource = {
  id: string
  kind: RequirementSpec['kind']
  name: string
  equipmentTypeId: string | null
  sharing: 'exclusive' | 'shared'
  capacity: number
  hours:
    | {
        weekday: number
        start: LocalTime
        end: LocalTime
        validFrom: LocalDate | null
        validTo: LocalDate | null
      }[]
    | null
  exceptions: { date: LocalDate; start: LocalTime | null; end: LocalTime | null }[]
  busy: [string, string][]
}

export type PublicSnapshot = {
  policy: ClinicPolicy
  service: ServiceSpec
  resources: SnapshotResource[]
}

export type PublicBooking = {
  status: 'pending' | 'confirmed'
  startsAt: string
  endsAt: string
  holdExpiresAt: string | null
  serviceName: string
  replayed?: boolean
}

export type ManagedBooking = {
  sessionId: string
  serviceId: string
  serviceName: string
  professionalId: string
  professionalName: string
  status: 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'expired' | 'no_show'
  startsAt: string
  endsAt: string
  holdExpiresAt: string | null
  cancelDeadline: string
  timeZone: string
  reschedulable: boolean
  resourceIds: string[]
}

export type PublicGateway = {
  services(): Promise<PublicService[]>
  snapshot(
    serviceId: string,
    from: Date,
    to: Date,
    ignoreSessionId?: string,
  ): Promise<PublicSnapshot | null>
  book(input: {
    serviceId: string
    startsAt: Date
    resources: string[]
    fullName: string
    phoneE164: string
    email: string | null
    idempotencyKey: string
    requestHash: Buffer
    tokenHash: Buffer
  }): Promise<Result<PublicBooking>>
  /** The stored answer for a repeated key, null when new; IDEMPOTENCY_CONFLICT if the body differs. */
  replay(idempotencyKey: string, requestHash: Buffer): Promise<Result<PublicBooking | null>>
  byToken(tokenHash: Buffer): Promise<ManagedBooking | null>
  cancel(tokenHash: Buffer): Promise<Result<{ status: 'cancelled' }>>
  reschedule(
    tokenHash: Buffer,
    startsAt: Date,
  ): Promise<Result<{ status: string; startsAt: string; endsAt: string }>>
}

const DAY = 86_400_000

/** The snapshot as the reads the domain search expects. */
export function snapshotReader(snap: PublicSnapshot): AvailabilityReader {
  return {
    policy: async () => snap.policy,
    service: async (id) => (id === snap.service.id ? snap.service : null),
    resourcesFor: async (req, fixed) => {
      const id = fixed ?? req.resourceId
      return snap.resources
        .filter(
          (r) =>
            r.kind === req.kind &&
            (!id || r.id === id) &&
            (!req.equipmentTypeId || r.equipmentTypeId === req.equipmentTypeId),
        )
        .map((r) => r.id)
    },
    calendars: async (ids) => {
      const out = new Map<string, ResourceCalendar>()
      for (const r of snap.resources) {
        if (!ids.includes(r.id)) continue
        out.set(r.id, {
          id: r.id,
          workingHours: r.hours,
          exceptions: r.exceptions,
          busy: r.busy.map(([a, b]) => ({ start: Date.parse(a), end: Date.parse(b) })),
          sharing: r.sharing,
          capacity: r.capacity,
        })
      }
      return out
    },
  }
}

const patient = (now: Date): Actor => ({ kind: 'patient', now })

export async function publicServices(gw: PublicGateway): Promise<PublicService[]> {
  return gw.services()
}

/** Free starts for visitors, over at most 14 local days, with the clinic's zone. */
export async function publicSlots(
  gw: PublicGateway,
  now: Date,
  input: { serviceId: string; professionalId?: string | null; from: LocalDate; days: number },
): Promise<Result<{ timeZone: string; slots: Slot[] }>> {
  const days = Math.min(Math.max(input.days, 1), 14)
  const start = Date.parse(`${input.from}T00:00:00Z`)
  const snap = await gw.snapshot(
    input.serviceId,
    new Date(start - DAY),
    new Date(start + (days + 1) * DAY),
  )
  if (!snap) return err('NOT_FOUND')
  const r = await findSlots(snapshotReader(snap), patient(now), { ...input, days })
  return r.ok ? ok({ timeZone: snap.policy.timeZone, slots: r.value }) : r
}

/** Checks one start against a fresh snapshot; on refusal, the nearest free starts. */
async function placeOnline(
  gw: PublicGateway,
  now: Date,
  input: {
    serviceId: string
    professionalId?: string | null
    startsAt: Date
    fixedResources?: string[]
    ignoreSessionId?: string
    /** The booking's current start, never offered as an alternative. */
    current?: Date
  },
): Promise<Result<Slot>> {
  const snap = await gw.snapshot(
    input.serviceId,
    new Date(input.startsAt.getTime() - DAY),
    new Date(input.startsAt.getTime() + 3 * DAY),
    input.ignoreSessionId,
  )
  if (!snap) return err('NOT_FOUND')
  const actor = patient(now)
  const window = checkBookingWindow(input.startsAt, now, 'patient', snap.policy)
  if (!window.ok) return window
  const reader = snapshotReader(snap)
  // Rescheduling keeps the booked resources: each becomes its own requirement.
  const reqs = input.fixedResources
    ? input.fixedResources.map((id) => ({ key: id, candidates: [id], quantity: 1 }))
    : await requirementsFor(
        reader,
        snap.service,
        ['session', 'per_enrollment'],
        input.professionalId,
      )
  const ids = [...new Set(reqs.flatMap((r) => r.candidates))]
  const cals = await reader.calendars(ids, new Date(0), new Date(0))
  const q = search(snap.policy, snap.service, reqs, cals, actor)
  const date = localDateOf(input.startsAt, snap.policy.timeZone)
  const r = checkSlot(input.startsAt, date, q)
  if (r.ok) return r
  return err(r.error.code, {
    ...r.error.details,
    suggestions: suggestions(q, date, input.startsAt, input.current),
  })
}

export async function publicBook(
  gw: PublicGateway,
  now: Date,
  input: {
    serviceId: string
    professionalId?: string | null
    startsAt: Date
    fullName: string
    phoneE164: string
    email: string | null
    idempotencyKey: string
    requestHash: Buffer
    tokenHash: Buffer
  },
): Promise<Result<PublicBooking>> {
  const replay = await gw.replay(input.idempotencyKey, input.requestHash)
  if (!replay.ok) return replay
  if (replay.value) return ok(replay.value)
  const placed = await placeOnline(gw, now, input)
  if (!placed.ok) return placed
  return gw.book({
    serviceId: input.serviceId,
    startsAt: placed.value.startsAt,
    resources: [...new Set(Object.values(placed.value.resources).flat())],
    fullName: input.fullName,
    phoneE164: input.phoneE164,
    email: input.email,
    idempotencyKey: input.idempotencyKey,
    requestHash: input.requestHash,
    tokenHash: input.tokenHash,
  })
}

export type ManageView = ManagedBooking & { canCancel: boolean; canReschedule: boolean }

/** What the secret link shows. Null when the link is unknown or has expired. */
export async function publicManage(
  gw: PublicGateway,
  now: Date,
  tokenHash: Buffer,
): Promise<ManageView | null> {
  const b = await gw.byToken(tokenHash)
  if (!b) return null
  const open =
    (b.status === 'pending' || b.status === 'confirmed') && now < new Date(b.cancelDeadline)
  return { ...b, canCancel: open, canReschedule: open && b.reschedulable }
}

export async function publicCancel(gw: PublicGateway, tokenHash: Buffer) {
  return gw.cancel(tokenHash)
}

/** Free starts for moving the booking: same resources, its own time left out. */
export async function publicRescheduleSlots(
  gw: PublicGateway,
  now: Date,
  b: ManagedBooking,
  from: LocalDate,
  days: number,
): Promise<Result<Slot[]>> {
  const start = Date.parse(`${from}T00:00:00Z`)
  const span = Math.min(Math.max(days, 1), 14)
  const snap = await gw.snapshot(
    b.serviceId,
    new Date(start - DAY),
    new Date(start + (span + 1) * DAY),
    b.sessionId,
  )
  if (!snap) return err('NOT_FOUND')
  const reader = snapshotReader(snap)
  const reqs = b.resourceIds.map((id) => ({ key: id, candidates: [id], quantity: 1 }))
  const cals = await reader.calendars(b.resourceIds, new Date(0), new Date(0))
  const q = search(snap.policy, snap.service, reqs, cals, patient(now))
  const current = Date.parse(b.startsAt)
  const out = slotsBetween(from, span, q).filter((s) => s.startsAt.getTime() !== current)
  return ok(out)
}

export async function publicReschedule(
  gw: PublicGateway,
  now: Date,
  tokenHash: Buffer,
  startsAt: Date,
): Promise<Result<{ status: string; startsAt: string; endsAt: string }>> {
  const b = await publicManage(gw, now, tokenHash)
  if (!b) return err('NOT_FOUND')
  if (!b.canReschedule) return err('TOO_LATE_TO_CANCEL')
  const placed = await placeOnline(gw, now, {
    serviceId: b.serviceId,
    startsAt,
    fixedResources: b.resourceIds,
    ignoreSessionId: b.sessionId,
    current: new Date(b.startsAt),
  })
  if (!placed.ok) return placed
  return gw.reschedule(tokenHash, startsAt)
}
