import { customType, timestamp } from 'drizzle-orm/pg-core'

/** Column helpers shared by the schema mirror files. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })
export const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

/**
 * Raw `tstzrange` text (e.g. `["2027-03-10 13:00:00+00","2027-03-10 14:00:00+00")`).
 * Queries read `lower()`/`upper()` explicitly; the range is written by SQL.
 */
export const tstzrange = customType<{ data: string; driverData: string }>({
  dataType: () => 'tstzrange',
})
