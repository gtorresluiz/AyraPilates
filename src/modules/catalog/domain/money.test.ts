import { describe, expect, it } from 'vitest'
import { formatBrl, parseBrl } from './money'

describe('BRL', () => {
  it.each([
    ['120', 12000],
    ['120,5', 12050],
    ['R$ 1.234,56', 123456],
    ['0,99', 99],
    ['1234,00', 123400],
  ])('%s → %d cents', (input, cents) => {
    expect(parseBrl(input)).toBe(cents)
  })

  it('empty is null; malformed is NaN', () => {
    expect(parseBrl('  ')).toBeNull()
    expect(parseBrl('12.34')).toBeNaN()
    expect(parseBrl('abc')).toBeNaN()
  })

  it('formats', () => {
    expect(formatBrl(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
  })
})
