import { redact } from './redact'

type Level = 'debug' | 'info' | 'warn' | 'error'
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export type LogFields = {
  correlationId?: string
  clinicId?: string
  /** Internal UUID only. Never an e-mail or name. */
  userId?: string
  route?: string
  durationMs?: number
  errorCode?: string
  [key: string]: unknown
}

const minLevel: Level = (process.env.LOG_LEVEL as Level | undefined) ?? 'info'

function write(level: Level, msg: string, fields?: LogFields): void {
  if (ORDER[level] < ORDER[minLevel]) return
  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    msg: redact(msg),
    ...(fields ? (redact(fields) as object) : {}),
  })
  if (level === 'error' || level === 'warn') console.error(line)
  else console.log(line)
}

export const logger = {
  debug: (msg: string, fields?: LogFields) => write('debug', msg, fields),
  info: (msg: string, fields?: LogFields) => write('info', msg, fields),
  warn: (msg: string, fields?: LogFields) => write('warn', msg, fields),
  error: (msg: string, fields?: LogFields) => write('error', msg, fields),
  child: (base: LogFields) => ({
    debug: (msg: string, f?: LogFields) => write('debug', msg, { ...base, ...f }),
    info: (msg: string, f?: LogFields) => write('info', msg, { ...base, ...f }),
    warn: (msg: string, f?: LogFields) => write('warn', msg, { ...base, ...f }),
    error: (msg: string, f?: LogFields) => write('error', msg, { ...base, ...f }),
  }),
}
