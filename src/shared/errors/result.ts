import type { AppErrorCode } from './codes'

export type AppError<C extends AppErrorCode = AppErrorCode> = {
  readonly code: C
  /** Non-sensitive details that help build the message (e.g. suggested slots). */
  readonly details?: Readonly<Record<string, unknown>>
}

export type Ok<T> = { readonly ok: true; readonly value: T }
export type Err<C extends AppErrorCode = AppErrorCode> = {
  readonly ok: false
  readonly error: AppError<C>
}
export type Result<T, C extends AppErrorCode = AppErrorCode> = Ok<T> | Err<C>

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value })

export const err = <C extends AppErrorCode>(
  code: C,
  details?: Record<string, unknown>,
): Err<C> => ({ ok: false, error: details ? { code, details } : { code } })

export const isOk = <T, C extends AppErrorCode>(r: Result<T, C>): r is Ok<T> => r.ok
