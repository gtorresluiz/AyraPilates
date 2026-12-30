/**
 * Brazilian identifiers and contact normalization. Pure functions; the
 * stored forms are: CPF as 11 digits (then encrypted), phone in E.164.
 */

/** Keeps only digits. */
export const digits = (v: string): string => v.replace(/\D+/g, '')

/** Validates a CPF by its two check digits; rejects repeated digits. */
export function isValidCpf(input: string): boolean {
  const d = digits(input)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const nums = [...d].map(Number)
  const check = (len: number) => {
    let sum = 0
    for (let i = 0; i < len; i++) sum += nums[i]! * (len + 1 - i)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  return check(9) === nums[9] && check(10) === nums[10]
}

/** 52998224725 → 529.982.247-25 */
export function formatCpf(cpf: string): string {
  const d = digits(cpf)
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf
}

/** Shows only the last two check digits: •••.•••.•••-25 */
export function maskCpf(cpf: string): string {
  const d = digits(cpf)
  return d.length === 11 ? `•••.•••.•••-${d.slice(9)}` : '•••'
}

/**
 * Brazilian phone to E.164. Accepts "(11) 98304-7688", "11983047688",
 * "+55 11 98304-7688" and "011 98304-7688". Numbers starting with "+" and a
 * country code other than 55 are kept if they have 8–15 digits.
 */
export function toE164(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  let d = digits(raw)
  if (raw.startsWith('+')) {
    if (d.startsWith('55')) d = d.slice(2)
    else return d.length >= 8 && d.length <= 15 ? `+${d}` : null
  } else if (d.startsWith('0')) {
    d = d.replace(/^0+/, '')
  } else if (d.length >= 12 && d.startsWith('55')) {
    d = d.slice(2)
  }
  // DDD (11–99) + 8 digits (landline) or 9 digits starting with 9 (mobile).
  if (!/^[1-9][1-9]\d{8}$/.test(d) && !/^[1-9][1-9]9\d{8}$/.test(d)) return null
  return `+55${d}`
}

/** +5511983047688 → (11) 98304-7688 */
export function formatPhone(e164: string | null): string {
  if (!e164) return ''
  if (!e164.startsWith('+55')) return e164
  const d = e164.slice(3)
  const ddd = d.slice(0, 2)
  const rest = d.slice(2)
  return rest.length === 9
    ? `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`
    : `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`
}

/** Trims and collapses inner whitespace. */
export const normalizeName = (v: string): string => v.trim().replace(/\s+/g, ' ')

export const normalizeEmail = (v: string): string | null => {
  const t = v.trim().toLowerCase()
  return t ? t : null
}
