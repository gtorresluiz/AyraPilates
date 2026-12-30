// Public surface of the scheduling module. Other modules and app/** import only this file.
export {
  ENROLLMENT_EVENTS,
  OCCUPYING_STATUSES,
  STATUS_LABELS,
  TRANSITIONS,
  type EnrollmentEvent,
  type EnrollmentStatus,
} from './domain/enrollment-status'
export { cancelDeadline, type BookingPolicy, type CreditEffect } from './domain/policy'
export type { Slot } from './domain/availability'
export {
  addSeriesMember,
  bookIndividual,
  cancelSession,
  changeEnrollment,
  changeSeriesFrom,
  createGroupSession,
  createSeries,
  enrollInSession,
  extendSeries,
  moveSession,
  searchSlots,
  type BookingResult,
  type MaterializeReport,
} from './application/use-cases'
export type { Actor, AgendaUnitOfWork } from './application/ports'
export { agendaUnitOfWork, type Scope as AgendaScope } from './infrastructure/agenda-store'
export {
  agendaContext,
  agendaRange,
  agendaSession,
  listSeries,
  pendingRequests,
  pickPatients,
  type AgendaContext,
  type AgendaEnrollment,
  type AgendaSession,
  type SeriesListItem,
} from './infrastructure/agenda-queries'
export {
  publicBook,
  publicCancel,
  publicManage,
  publicReschedule,
  publicRescheduleSlots,
  publicServices,
  publicSlots,
  type ManageView,
  type PublicBooking,
  type PublicGateway,
  type PublicService,
} from './application/public-booking'
export { publicGateway } from './infrastructure/public-gateway'
export { bookingTokenHash, newBookingToken } from './infrastructure/booking-token'
export { icsFile, type IcsEvent } from './domain/ics'
export {
  availabilityQuerySchema,
  fieldErrors,
  publicBookingSchema,
  publicContactSchema,
  rescheduleSchema,
  type PublicBookingInput,
} from './application/public-schemas'
export { extendAllSeries, type ExtendReport } from './infrastructure/jobs/extend-series'
