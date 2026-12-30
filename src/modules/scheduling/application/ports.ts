import type { Result } from '@/shared/errors'
import type { ResourceCalendar } from '../domain/availability'
import type { EnrollmentStatus } from '../domain/enrollment-status'
import type { Interval } from '../domain/interval'
import type { BookingPolicy } from '../domain/policy'

export type ClinicPolicy = BookingPolicy & {
  readonly timeZone: string
  readonly granularityMinutes: number
}

export type RequirementSpec = {
  readonly scope: 'session' | 'per_enrollment'
  readonly kind: 'professional' | 'room' | 'equipment'
  readonly resourceId: string | null
  readonly equipmentTypeId: string | null
  readonly quantity: number
}

export type ServiceSpec = {
  readonly id: string
  readonly name: string
  readonly modality: 'individual' | 'group'
  readonly durationMinutes: number
  readonly bufferBeforeMinutes: number
  readonly bufferAfterMinutes: number
  readonly capacity: number
  readonly onlineBooking: boolean
  readonly confirmation: 'auto' | 'manual'
  readonly holdMinutes: number
  readonly active: boolean
  readonly requirements: readonly RequirementSpec[]
}

export type SessionInfo = {
  readonly id: string
  readonly serviceId: string
  readonly seriesId: string | null
  readonly professionalResourceId: string
  readonly startsAt: Date
  readonly endsAt: Date
  readonly status: 'scheduled' | 'cancelled' | 'completed'
  readonly capacity: number
  readonly activeEnrollments: number
  readonly version: number
}

export type EnrollmentInfo = {
  readonly id: string
  readonly sessionId: string
  readonly patientId: string
  readonly status: EnrollmentStatus
  readonly holdExpiresAt: Date | null
  readonly version: number
}

export type SeriesInfo = {
  readonly id: string
  readonly serviceId: string
  readonly professionalResourceId: string
  readonly weekdays: readonly number[]
  readonly startLocal: string
  readonly startsOn: string
  readonly endsOn: string | null
  readonly capacity: number
  readonly version: number
}

/** Everything a scheduling use case reads or writes, inside one transaction. */
export type AgendaStore = {
  readonly clinicId: string
  policy(): Promise<ClinicPolicy>
  service(id: string): Promise<ServiceSpec | null>
  /** Resources of a kind (or a type), optionally one fixed id, in a stable order. */
  resourcesFor(req: RequirementSpec, fixed?: string | null): Promise<string[]>
  /** Calendars of the resources around `[from, to)`; allocations of `ignoreSession` are left out. */
  calendars(
    ids: readonly string[],
    from: Date,
    to: Date,
    ignoreSession?: string,
  ): Promise<Map<string, ResourceCalendar>>
  expireHolds(resourceIds: readonly string[], now: Date): Promise<void>
  /** Allocated resources of a session (session-scope allocations). */
  sessionResources(sessionId: string): Promise<string[]>

  createSession(x: {
    serviceId: string
    professionalResourceId: string
    startsAt: Date
    endsAt: Date
    capacity: number
    seriesId?: string
    occurrenceDate?: string
  }): Promise<string>
  allocate(x: {
    resourceId: string
    sessionId?: string
    enrollmentId?: string
    during: Interval
  }): Promise<void>
  enroll(x: {
    sessionId: string
    patientId: string
    status: 'pending' | 'confirmed'
    source: 'admin' | 'online' | 'series'
    holdExpiresAt: Date | null
  }): Promise<string>

  session(id: string): Promise<SessionInfo | null>
  enrollment(id: string): Promise<EnrollmentInfo | null>
  enrollmentsOf(sessionId: string): Promise<EnrollmentInfo[]>
  setEnrollmentStatus(
    id: string,
    version: number,
    to: EnrollmentStatus,
    extra: { lateCancel?: boolean; reason?: string | null },
  ): Promise<boolean>
  moveSession(id: string, version: number, startsAt: Date, endsAt: Date): Promise<boolean>
  setSessionStatus(
    id: string,
    version: number | null,
    status: 'cancelled' | 'completed',
    reason?: string | null,
  ): Promise<boolean>

  series(id: string): Promise<SeriesInfo | null>
  createSeries(x: Omit<SeriesInfo, 'id' | 'version'> & { splitFrom?: string }): Promise<string>
  endSeries(id: string, version: number, endsOn: string): Promise<boolean>
  existingOccurrences(seriesId: string, from: string, to: string): Promise<Set<string>>
  skipOccurrence(
    seriesId: string,
    date: string,
    reason: 'block' | 'conflict' | 'manual_skip',
  ): Promise<void>
  seriesMembers(seriesId: string, date: string): Promise<string[]>
  addSeriesMember(seriesId: string, patientId: string, fromDate: string): Promise<void>
  futureSeriesSessions(seriesId: string, fromDate: string): Promise<SessionInfo[]>

  idempotency: {
    claim(scope: string, key: string, hash: Buffer): Promise<Result<{ replay: unknown } | null>>
    save(scope: string, key: string, response: unknown): Promise<void>
  }
  /** Runs `fn` in a savepoint; a constraint error undoes only that part. */
  attempt<T>(fn: () => Promise<T>): Promise<Result<T>>
}

export type AgendaUnitOfWork = <T>(
  fn: (store: AgendaStore) => Promise<Result<T>>,
) => Promise<Result<T>>

export type Actor = {
  readonly kind: 'staff' | 'patient'
  readonly now: Date
}
