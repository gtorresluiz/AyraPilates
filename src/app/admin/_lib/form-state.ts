/** Serializable result of a form Server Action, read by useActionState. */
export type FormState = {
  status: 'idle' | 'error' | 'success'
  message?: string
  /** Field name → message, shown under each field. */
  fields?: Record<string, string>
  /** Echoed non-secret values so fields keep what the person typed. */
  values?: Record<string, string>
  /** Shown on unexpected errors so support can find the log line. */
  correlationId?: string
}

export const IDLE: FormState = { status: 'idle' }
