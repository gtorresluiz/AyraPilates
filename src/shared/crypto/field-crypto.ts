import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

/**
 * Field encryption (ADR-0006): AES-256-GCM, a random 96-bit nonce per value,
 * AAD binding the value to its row and column so a ciphertext copied to
 * another row does not decrypt.
 *
 * Stored format: [format=1][key version: uint16 BE][nonce: 12][ciphertext][tag: 16]
 *
 * Keys come from the environment, never the database. This file takes them as
 * arguments so it can be tested without any environment.
 */

const FORMAT = 1
const NONCE = 12
const TAG = 16
const HEADER = 1 + 2

export type FieldAad = {
  readonly clinicId: string
  readonly table: string
  readonly column: string
  readonly rowId: string
}

export type FieldCrypto = {
  readonly activeVersion: number
  encrypt(plain: string, aad: FieldAad): Buffer
  decrypt(stored: Buffer, aad: FieldAad): string
  keyVersionOf(stored: Buffer): number
  /** Deterministic keyed hash for exact search and uniqueness (CPF). */
  blindIndex(normalized: string): Buffer
}

export class FieldCryptoError extends Error {
  override name = 'FieldCryptoError'
}

const aadBytes = (a: FieldAad) =>
  Buffer.from([a.clinicId, a.table, a.column, a.rowId].join('|'), 'utf8')

export function createFieldCrypto(opts: {
  keys: Readonly<Record<number, Buffer>>
  activeVersion: number
  hmacKey: Buffer
}): FieldCrypto {
  for (const [v, k] of Object.entries(opts.keys)) {
    if (k.length !== 32) throw new FieldCryptoError(`Chave ${v} não tem 32 bytes.`)
  }
  if (!opts.keys[opts.activeVersion]) throw new FieldCryptoError('Versão ativa sem chave.')
  if (opts.hmacKey.length < 32) throw new FieldCryptoError('Chave HMAC curta.')
  if (opts.activeVersion < 1 || opts.activeVersion > 0xffff) {
    throw new FieldCryptoError('Versão de chave fora do intervalo.')
  }

  function keyVersionOf(stored: Buffer): number {
    if (stored.length < HEADER + NONCE + TAG || stored[0] !== FORMAT) {
      throw new FieldCryptoError('Formato cifrado desconhecido.')
    }
    return stored.readUInt16BE(1)
  }

  return {
    activeVersion: opts.activeVersion,
    keyVersionOf,

    encrypt(plain, aad) {
      const key = opts.keys[opts.activeVersion]!
      const nonce = randomBytes(NONCE)
      const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG })
      cipher.setAAD(aadBytes(aad))
      const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
      const header = Buffer.alloc(HEADER)
      header[0] = FORMAT
      header.writeUInt16BE(opts.activeVersion, 1)
      return Buffer.concat([header, nonce, body, cipher.getAuthTag()])
    },

    decrypt(stored, aad) {
      const version = keyVersionOf(stored)
      const key = opts.keys[version]
      if (!key) throw new FieldCryptoError(`Chave da versão ${version} indisponível.`)
      const nonce = stored.subarray(HEADER, HEADER + NONCE)
      const tag = stored.subarray(stored.length - TAG)
      const body = stored.subarray(HEADER + NONCE, stored.length - TAG)
      const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG })
      decipher.setAAD(aadBytes(aad))
      decipher.setAuthTag(tag)
      try {
        return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
      } catch {
        // Never include the value or the key in the message.
        throw new FieldCryptoError('Falha de autenticação ao decifrar.')
      }
    },

    blindIndex(normalized) {
      return createHmac('sha256', opts.hmacKey).update(normalized, 'utf8').digest()
    },
  }
}

/** Constant-time comparison of two digests. */
export function sameDigest(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b)
}
