import { describe, expect, it } from 'vitest'
import { redact, redactString, REDACTED } from './redact'

describe('redact', () => {
  it('masks e-mail, CPF, phone and JWT inside free text', () => {
    const out = redactString(
      'Paciente maria.silva@exemplo.com, CPF 123.456.789-09, tel (11) 98304-7688, eyJabc.def-ghi.jkl_mno',
    )
    expect(out).not.toMatch(/maria|123\.456|98304|eyJ/)
    expect(out.match(new RegExp(REDACTED.replace(/[[\]]/g, '\\$&'), 'g'))).toHaveLength(4)
  })

  it('drops sensitive keys whatever the value', () => {
    expect(redact({ name: 'Ana', email: 'x', id: 'abc', nested: { notes: 'dor lombar' } })).toEqual(
      {
        name: REDACTED,
        email: REDACTED,
        id: 'abc',
        nested: { notes: REDACTED },
      },
    )
  })

  it('keeps UUIDs and timestamps intact', () => {
    const id = '3f0e8a1c-4d2b-4c55-9a8e-1b2c3d4e5f60'
    expect(redact({ userId: id, at: '2026-12-28T10:00:00.000Z' })).toEqual({
      userId: id,
      at: '2026-12-28T10:00:00.000Z',
    })
  })

  it('redacts error messages but keeps the name', () => {
    expect(redact(new Error('falhou para a@b.com'))).toEqual({
      name: 'Error',
      message: `falhou para ${REDACTED}`,
    })
  })
})

describe('redact: no false positives on identifiers', () => {
  it('does not touch all-digit UUID groups', () => {
    const id = '12345678-1234-4123-8123-123456789012'
    expect(redactString(`id=${id}`)).toBe(`id=${id}`)
  })
})
