import 'server-only'
import { serverEnv } from '@/shared/config/env.server'
import { createFieldCrypto, FieldCryptoError, type FieldCrypto } from './field-crypto'

let instance: FieldCrypto | undefined

/**
 * The application's field crypto, from the environment (ADR-0006). Outside
 * production the keys may be absent; using a feature that needs them then
 * fails with a message naming the variables, never silently in clear.
 */
export function fieldCrypto(): FieldCrypto {
  if (instance) return instance
  const env = serverEnv()
  if (!env.FIELD_ENCRYPTION_KEYS || !env.CPF_HMAC_KEY) {
    throw new FieldCryptoError(
      'Configure FIELD_ENCRYPTION_KEYS, FIELD_ENCRYPTION_ACTIVE_VERSION e CPF_HMAC_KEY (docs/operations.md).',
    )
  }
  const keys = Object.fromEntries(
    Object.entries(env.FIELD_ENCRYPTION_KEYS).map(([v, k]) => [
      Number(v),
      Buffer.from(k, 'base64'),
    ]),
  )
  const versions = Object.keys(keys).map(Number)
  instance = createFieldCrypto({
    keys,
    activeVersion: env.FIELD_ENCRYPTION_ACTIVE_VERSION ?? Math.max(...versions),
    hmacKey: Buffer.from(env.CPF_HMAC_KEY, 'base64'),
  })
  return instance
}

/** Whether the keys are configured (pages hide the CPF field when not). */
export function hasFieldCrypto(): boolean {
  const env = serverEnv()
  return Boolean(env.FIELD_ENCRYPTION_KEYS && env.CPF_HMAC_KEY)
}
