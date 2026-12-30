import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createFieldCrypto, FieldCryptoError, sameDigest, type FieldAad } from './field-crypto'

const k1 = randomBytes(32)
const k2 = randomBytes(32)
const hmacKey = randomBytes(32)
const aad: FieldAad = { clinicId: 'c1', table: 'patients', column: 'cpf_enc', rowId: 'p1' }

describe('field encryption', () => {
  const v1 = createFieldCrypto({ keys: { 1: k1 }, activeVersion: 1, hmacKey })

  it('round-trips and never repeats a ciphertext (random nonce)', () => {
    const a = v1.encrypt('52998224725', aad)
    const b = v1.encrypt('52998224725', aad)
    expect(v1.decrypt(a, aad)).toBe('52998224725')
    expect(a.equals(b)).toBe(false)
    expect(a.includes(Buffer.from('52998224725'))).toBe(false)
  })

  it('a ciphertext moved to another row or column does not decrypt', () => {
    const c = v1.encrypt('segredo', aad)
    expect(() => v1.decrypt(c, { ...aad, rowId: 'p2' })).toThrow(FieldCryptoError)
    expect(() => v1.decrypt(c, { ...aad, column: 'outra' })).toThrow(FieldCryptoError)
    expect(() => v1.decrypt(c, { ...aad, clinicId: 'c2' })).toThrow(FieldCryptoError)
  })

  it('detects tampering', () => {
    const c = v1.encrypt('segredo', aad)
    c[c.length - 20]! ^= 0x01
    expect(() => v1.decrypt(c, aad)).toThrow(/autenticação/)
  })

  it('rotation: new values use the active key; old ones still decrypt', () => {
    const old = v1.encrypt('antigo', aad)
    const v2 = createFieldCrypto({ keys: { 1: k1, 2: k2 }, activeVersion: 2, hmacKey })
    const fresh = v2.encrypt('novo', aad)
    expect(v2.keyVersionOf(old)).toBe(1)
    expect(v2.keyVersionOf(fresh)).toBe(2)
    expect(v2.decrypt(old, aad)).toBe('antigo')
    expect(v2.decrypt(fresh, aad)).toBe('novo')
  })

  it('a retired key makes its values unreadable, with a clear error', () => {
    const old = v1.encrypt('antigo', aad)
    const only2 = createFieldCrypto({ keys: { 2: k2 }, activeVersion: 2, hmacKey })
    expect(() => only2.decrypt(old, aad)).toThrow(/versão 1 indisponível/)
  })

  it('error messages never contain the value', () => {
    const c = v1.encrypt('52998224725', aad)
    c[5]! ^= 0xff
    try {
      v1.decrypt(c, aad)
    } catch (e) {
      expect(String(e)).not.toContain('52998224725')
    }
  })

  it('rejects malformed input and bad configuration', () => {
    expect(() => v1.decrypt(Buffer.from([9, 9, 9]), aad)).toThrow(/Formato/)
    expect(() =>
      createFieldCrypto({ keys: { 1: randomBytes(16) }, activeVersion: 1, hmacKey }),
    ).toThrow()
    expect(() => createFieldCrypto({ keys: { 1: k1 }, activeVersion: 2, hmacKey })).toThrow()
  })
})

describe('blind index', () => {
  it('is deterministic per key and differs across keys', () => {
    const a = createFieldCrypto({ keys: { 1: k1 }, activeVersion: 1, hmacKey })
    const b = createFieldCrypto({ keys: { 1: k1 }, activeVersion: 1, hmacKey: randomBytes(32) })
    expect(sameDigest(a.blindIndex('52998224725'), a.blindIndex('52998224725'))).toBe(true)
    expect(sameDigest(a.blindIndex('52998224725'), b.blindIndex('52998224725'))).toBe(false)
  })
})
