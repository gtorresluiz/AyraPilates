import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  date,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  uuid,
} from 'drizzle-orm/pg-core'
import { clinics } from './foundation'
import { bytea, tstz, tstzrange } from './types'

/**
 * Mirror of 20261229000400_patients.sql and 20261229000500_scheduling.sql.
 * Constraints, triggers and policies live only in the SQL (ADR-0010).
 */

const clinicId = () =>
  uuid('clinic_id')
    .notNull()
    .references(() => clinics.id)
const id = () => uuid('id').primaryKey().defaultRandom()
const stamps = () => ({
  createdAt: tstz('created_at').notNull().defaultNow(),
  updatedAt: tstz('updated_at').notNull().defaultNow(),
  version: integer('version').notNull().default(1),
})

export const patients = pgTable('patients', {
  id: id(),
  clinicId: clinicId(),
  fullName: text('full_name').notNull(),
  searchName: text('search_name').generatedAlwaysAs(sql`app.f_unaccent(lower(full_name))`),
  email: text('email'),
  phoneE164: text('phone_e164'),
  birthDate: date('birth_date', { mode: 'string' }),
  cpfEnc: bytea('cpf_enc'),
  cpfKeyVersion: smallint('cpf_key_version'),
  cpfHmac: bytea('cpf_hmac'),
  origin: text('origin', {
    enum: ['instagram', 'indicacao', 'google', 'site', 'passou_em_frente', 'outro'],
  }),
  userId: uuid('user_id'),
  clinicalRetentionUntil: date('clinical_retention_until', { mode: 'string' }),
  ...stamps(),
  deletedAt: tstz('deleted_at'),
  anonymizedAt: tstz('anonymized_at'),
})

export const careTeam = pgTable(
  'care_team',
  {
    clinicId: clinicId(),
    patientId: uuid('patient_id').notNull(),
    userId: uuid('user_id').notNull(),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clinicId, t.patientId, t.userId] })],
)

export const equipmentTypes = pgTable('equipment_types', {
  id: id(),
  clinicId: clinicId(),
  name: text('name').notNull(),
  ...stamps(),
  deletedAt: tstz('deleted_at'),
})

export const RESOURCE_KINDS = ['professional', 'room', 'equipment'] as const

export const resources = pgTable('resources', {
  id: id(),
  clinicId: clinicId(),
  kind: text('kind', { enum: RESOURCE_KINDS }).notNull(),
  name: text('name').notNull(),
  userId: uuid('user_id'),
  equipmentTypeId: uuid('equipment_type_id'),
  sharing: text('sharing', { enum: ['exclusive', 'shared'] })
    .notNull()
    .default('exclusive'),
  capacity: integer('capacity').notNull().default(1),
  ...stamps(),
  deletedAt: tstz('deleted_at'),
})

export const services = pgTable('services', {
  id: id(),
  clinicId: clinicId(),
  name: text('name').notNull(),
  description: text('description'),
  modality: text('modality', { enum: ['individual', 'group'] }).notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  bufferBeforeMinutes: integer('buffer_before_minutes').notNull().default(0),
  bufferAfterMinutes: integer('buffer_after_minutes').notNull().default(0),
  capacity: integer('capacity').notNull().default(1),
  priceCents: bigint('price_cents', { mode: 'number' }),
  onlineBooking: boolean('online_booking').notNull().default(false),
  confirmation: text('confirmation', { enum: ['auto', 'manual'] })
    .notNull()
    .default('manual'),
  holdMinutes: integer('hold_minutes').notNull().default(720),
  color: text('color'),
  active: boolean('active').notNull().default(true),
  ...stamps(),
  deletedAt: tstz('deleted_at'),
})

export const serviceRequirements = pgTable('service_requirements', {
  id: id(),
  clinicId: clinicId(),
  serviceId: uuid('service_id').notNull(),
  scope: text('scope', { enum: ['session', 'per_enrollment'] }).notNull(),
  resourceKind: text('resource_kind', { enum: RESOURCE_KINDS }).notNull(),
  resourceId: uuid('resource_id'),
  equipmentTypeId: uuid('equipment_type_id'),
  quantity: integer('quantity').notNull().default(1),
})

export const workingHours = pgTable('working_hours', {
  id: id(),
  clinicId: clinicId(),
  resourceId: uuid('resource_id').notNull(),
  weekday: smallint('weekday').notNull(),
  startLocal: time('start_local').notNull(),
  endLocal: time('end_local').notNull(),
  validFrom: date('valid_from', { mode: 'string' }),
  validTo: date('valid_to', { mode: 'string' }),
  ...stamps(),
})

export const scheduleExceptions = pgTable('schedule_exceptions', {
  id: id(),
  clinicId: clinicId(),
  resourceId: uuid('resource_id').notNull(),
  onDate: date('on_date', { mode: 'string' }).notNull(),
  startLocal: time('start_local'),
  endLocal: time('end_local'),
  note: text('note'),
  createdAt: tstz('created_at').notNull().defaultNow(),
})

export const BLOCK_REASONS = ['holiday', 'vacation', 'day_off', 'maintenance', 'other'] as const

export const blocks = pgTable('blocks', {
  id: id(),
  clinicId: clinicId(),
  scope: text('scope', { enum: ['clinic', 'resource'] }).notNull(),
  resourceId: uuid('resource_id'),
  during: tstzrange('during').notNull(),
  reason: text('reason', { enum: BLOCK_REASONS }).notNull(),
  note: text('note'),
  createdBy: uuid('created_by'),
  ...stamps(),
})

export const recurringSeries = pgTable('recurring_series', {
  id: id(),
  clinicId: clinicId(),
  serviceId: uuid('service_id').notNull(),
  professionalResourceId: uuid('professional_resource_id').notNull(),
  weekdays: smallint('weekdays').array().notNull(),
  startLocal: time('start_local').notNull(),
  startsOn: date('starts_on', { mode: 'string' }).notNull(),
  endsOn: date('ends_on', { mode: 'string' }),
  capacity: integer('capacity').notNull(),
  splitFromSeriesId: uuid('split_from_series_id'),
  ...stamps(),
})

export const seriesExceptions = pgTable(
  'series_exceptions',
  {
    clinicId: clinicId(),
    seriesId: uuid('series_id').notNull(),
    occurrenceDate: date('occurrence_date', { mode: 'string' }).notNull(),
    reason: text('reason', { enum: ['block', 'conflict', 'manual_skip'] }).notNull(),
    note: text('note'),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clinicId, t.seriesId, t.occurrenceDate] })],
)

export const sessions = pgTable('sessions', {
  id: id(),
  clinicId: clinicId(),
  serviceId: uuid('service_id').notNull(),
  seriesId: uuid('series_id'),
  occurrenceDate: date('occurrence_date', { mode: 'string' }),
  detachedFromSeries: boolean('detached_from_series').notNull().default(false),
  professionalResourceId: uuid('professional_resource_id').notNull(),
  startsAt: tstz('starts_at').notNull(),
  endsAt: tstz('ends_at').notNull(),
  during: tstzrange('during').generatedAlwaysAs(sql`tstzrange(starts_at, ends_at, '[)')`),
  status: text('status', { enum: ['scheduled', 'cancelled', 'completed'] })
    .notNull()
    .default('scheduled'),
  capacity: integer('capacity').notNull(),
  activeEnrollments: integer('active_enrollments').notNull().default(0),
  cancelReason: text('cancel_reason'),
  ...stamps(),
})

export const ENROLLMENT_STATUS_VALUES = [
  'pending',
  'confirmed',
  'checked_in',
  'completed',
  'cancelled',
  'expired',
  'no_show',
] as const

export const enrollments = pgTable('enrollments', {
  id: id(),
  clinicId: clinicId(),
  sessionId: uuid('session_id').notNull(),
  patientId: uuid('patient_id').notNull(),
  status: text('status', { enum: ENROLLMENT_STATUS_VALUES }).notNull(),
  // Set by trigger from the session.
  during: tstzrange('during')
    .notNull()
    .default(sql`'empty'`),
  holdExpiresAt: tstz('hold_expires_at'),
  source: text('source', { enum: ['admin', 'online', 'series'] }).notNull(),
  lateCancel: boolean('late_cancel').notNull().default(false),
  statusReason: text('status_reason'),
  statusChangedAt: tstz('status_changed_at').notNull().defaultNow(),
  rescheduleTokenHash: bytea('reschedule_token_hash'),
  rescheduleTokenExpiresAt: tstz('reschedule_token_expires_at'),
  ...stamps(),
})

export const seriesMembers = pgTable('series_members', {
  id: id(),
  clinicId: clinicId(),
  seriesId: uuid('series_id').notNull(),
  patientId: uuid('patient_id').notNull(),
  fromDate: date('from_date', { mode: 'string' }).notNull(),
  toDate: date('to_date', { mode: 'string' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
})

export const allocations = pgTable('allocations', {
  id: id(),
  clinicId: clinicId(),
  resourceId: uuid('resource_id').notNull(),
  sessionId: uuid('session_id'),
  enrollmentId: uuid('enrollment_id'),
  blockId: uuid('block_id'),
  during: tstzrange('during').notNull(),
  exclusive: boolean('exclusive').notNull().default(true),
  active: boolean('active').notNull().default(true),
  createdAt: tstz('created_at').notNull().defaultNow(),
})
