import { createHash, randomBytes } from 'node:crypto'

/**
 * Secret link for managing an online booking: 32 random bytes (256 bits),
 * base64url in the URL; only the SHA-256 goes to the database.
 */
export function newBookingToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashOf(token) }
}

/** Hash of a token from a URL, or null when it cannot be one of ours. */
export function bookingTokenHash(token: string): Buffer | null {
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? hashOf(token) : null
}

const hashOf = (token: string) => createHash('sha256').update(token).digest()
