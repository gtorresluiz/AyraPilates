import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  customType,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

/**
 * Typed mirror of supabase/migrations (the SQL is the source of truth, see
 * ADR-0010). tests/integration/schema-drift.int.test.ts fails if they diverge.
 */

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })
const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const appRole = pgEnum('app_role', ['owner', 'receptionist', 'therapist'])
export type AppRole = (typeof appRole.enumValues)[number]

export const clinics = pgTable('clinics', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull().default('America/Sao_Paulo'),
  createdAt: tstz('created_at').notNull().defaultNow(),
  updatedAt: tstz('updated_at').notNull().defaultNow(),
  version: integer('version').notNull().default(1),
})

export const clinicSettings = pgTable('clinic_settings', {
  clinicId: uuid('clinic_id')
    .primaryKey()
    .references(() => clinics.id),
  minLeadMinutes: integer('min_lead_minutes').notNull().default(120),
  maxLeadDays: integer('max_lead_days').notNull().default(60),
  cancelDeadlineHours: integer('cancel_deadline_hours').notNull().default(24),
  lateCancelEffect: text('late_cancel_effect', { enum: ['consume', 'refund'] })
    .notNull()
    .default('consume'),
  noShowEffect: text('no_show_effect', { enum: ['consume', 'refund'] })
    .notNull()
    .default('consume'),
  makeupValidityDays: integer('makeup_validity_days').notNull().default(30),
  slotGranularityMinutes: integer('slot_granularity_minutes').notNull().default(30),
  waitlistEnabled: boolean('waitlist_enabled').notNull().default(true),
  clinicalRetentionYears: integer('clinical_retention_years').notNull().default(20),
  defaultsConfirmed: boolean('defaults_confirmed').notNull().default(false),
  updatedAt: tstz('updated_at').notNull().defaultNow(),
  version: integer('version').notNull().default(1),
})

export const memberships = pgTable('memberships', {
  id: uuid('id').primaryKey().defaultRandom(),
  clinicId: uuid('clinic_id')
    .notNull()
    .references(() => clinics.id),
  userId: uuid('user_id').notNull(),
  role: appRole('role').notNull(),
  invitedBy: uuid('invited_by'),
  createdAt: tstz('created_at').notNull().defaultNow(),
  revokedAt: tstz('revoked_at'),
})

export const staffProfiles = pgTable(
  'staff_profiles',
  {
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinics.id),
    userId: uuid('user_id').notNull(),
    fullName: text('full_name').notNull(),
    crefito: text('crefito'),
    crefitoRegion: text('crefito_region'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
    version: integer('version').notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.clinicId, t.userId] })],
)

export const auditLog = pgTable('audit_log', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  clinicId: uuid('clinic_id').references(() => clinics.id),
  occurredAt: tstz('occurred_at').notNull().defaultNow(),
  actorUserId: uuid('actor_user_id'),
  actorKind: text('actor_kind', { enum: ['user', 'system', 'anonymous'] }).notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  changedFields: text('changed_fields').array(),
  diff: jsonb('diff'),
  correlationId: uuid('correlation_id'),
})

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinics.id),
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    requestHash: bytea('request_hash').notNull(),
    response: jsonb('response'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    expiresAt: tstz('expires_at')
      .notNull()
      .default(sql`now() + interval '24 hours'`),
  },
  (t) => [primaryKey({ name: 'idempotency_keys_pkey', columns: [t.clinicId, t.scope, t.key] })],
)

export const rateLimits = pgTable(
  'rate_limits',
  {
    bucket: text('bucket').notNull(),
    windowStart: tstz('window_start').notNull(),
    hits: integer('hits').notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.bucket, t.windowStart] })],
)
