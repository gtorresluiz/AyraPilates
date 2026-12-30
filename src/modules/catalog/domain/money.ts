/**
 * Money is stored as integer cents (docs/database.md). These parse and format
 * the Brazilian notation: "R$ 1.234,50" ↔ 123450.
 */
export function parseBrl(input: string): number | null {
  const t = input.replace(/R\$|\s/g, '')
  if (!t) return null
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return Number.NaN
  const [int, dec = ''] = t.replace(/\./g, '').split(',')
  return Number(int) * 100 + Number(dec.padEnd(2, '0'))
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const formatBrl = (cents: number): string => BRL.format(cents / 100)
