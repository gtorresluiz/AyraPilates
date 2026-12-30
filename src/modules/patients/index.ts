// Public surface of the patients module. Other modules and app/** import only this file.
export { digits, formatCpf, formatPhone, isValidCpf, maskCpf, toE164 } from './domain/documents'
export { DUPLICATE_LABELS, type DuplicateMatch } from './domain/duplicates'
export { toCsv } from './domain/csv'
export {
  ORIGIN_LABELS,
  PATIENT_ORIGINS,
  patientInputSchema,
  patientSearchSchema,
  type PatientInput,
  type PatientOrigin,
} from './application/schemas'
export { createPatient, duplicatesOf, updatePatient } from './application/use-cases'
export {
  exportPatients,
  getPatient,
  PAGE_SIZE,
  patientRepository,
  searchPatients,
  type PatientDetail,
  type PatientListItem,
  type Scope as PatientScope,
} from './infrastructure/patient-repository'
export { cpfVault } from './infrastructure/cpf-vault'
