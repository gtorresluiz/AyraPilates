import { describe, expect, it } from 'vitest'
import { csvCell, toCsv } from './csv'
import { formatCpf, formatPhone, isValidCpf, maskCpf, normalizeName, toE164 } from './documents'
import { classifyDuplicates, type DuplicateCandidate } from './duplicates'

describe('CPF', () => {
  it('validates check digits, with or without the mask', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true)
    expect(isValidCpf('52998224725')).toBe(true)
    expect(isValidCpf('52998224724')).toBe(false)
    expect(isValidCpf('111.111.111-11')).toBe(false)
    expect(isValidCpf('1234')).toBe(false)
  })

  it('formats and masks', () => {
    expect(formatCpf('52998224725')).toBe('529.982.247-25')
    expect(maskCpf('52998224725')).toBe('•••.•••.•••-25')
  })
})

describe('phone', () => {
  it.each([
    ['(11) 98304-7688', '+5511983047688'],
    ['11983047688', '+5511983047688'],
    ['+55 11 98304-7688', '+5511983047688'],
    ['5511983047688', '+5511983047688'],
    ['011 98304-7688', '+5511983047688'],
    ['(11) 4123-4567', '+551141234567'],
    ['+1 415 555 0100', '+14155550100'],
  ])('%s → %s', (input, out) => {
    expect(toE164(input)).toBe(out)
  })

  it.each(['', '123', '(10) 98304-7688', '11 88304-76881'])('rejects %j', (input) => {
    expect(toE164(input)).toBeNull()
  })

  it('formats for display', () => {
    expect(formatPhone('+5511983047688')).toBe('(11) 98304-7688')
    expect(formatPhone('+551141234567')).toBe('(11) 4123-4567')
    expect(formatPhone(null)).toBe('')
  })
})

it('normalizes names', () => {
  expect(normalizeName('  Maria   da  Silva ')).toBe('Maria da Silva')
})

describe('duplicates', () => {
  const base: DuplicateCandidate = {
    id: 'x',
    fullName: 'Maria Silva',
    sameCpf: false,
    samePhone: false,
    sameEmail: false,
    sameBirthDate: false,
    nameSimilarity: 0,
  }

  it('a CPF match blocks; others only warn', () => {
    const [m] = classifyDuplicates([{ ...base, sameCpf: true }])
    expect(m).toMatchObject({ blocking: true, reasons: ['cpf'] })
    const [p] = classifyDuplicates([{ ...base, samePhone: true }])
    expect(p).toMatchObject({ blocking: false, reasons: ['phone'] })
  })

  it('a loosely similar name counts only with the same birth date', () => {
    expect(classifyDuplicates([{ ...base, nameSimilarity: 0.4 }])).toEqual([])
    expect(
      classifyDuplicates([{ ...base, nameSimilarity: 0.4, sameBirthDate: true }])[0]?.reasons,
    ).toEqual(['name_and_birth'])
    expect(classifyDuplicates([{ ...base, nameSimilarity: 0.7 }])[0]?.reasons).toEqual([
      'similar_name',
    ])
  })

  it('orders blocking first, then by the number of reasons', () => {
    const out = classifyDuplicates([
      { ...base, id: 'a', samePhone: true },
      { ...base, id: 'b', samePhone: true, sameEmail: true },
      { ...base, id: 'c', sameCpf: true },
    ])
    expect(out.map((m) => m.id)).toEqual(['c', 'b', 'a'])
  })
})

describe('CSV', () => {
  it('neutralizes formulas', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(csvCell('+5511983047688')).toBe("'+5511983047688")
    expect(csvCell('@SUM(1)')).toBe("'@SUM(1)")
  })

  it('quotes separators and starts with a BOM', () => {
    expect(toCsv(['a', 'b'], [['x;y', null]])).toBe('\uFEFFa;b\r\n"x;y";\r\n')
  })
})
