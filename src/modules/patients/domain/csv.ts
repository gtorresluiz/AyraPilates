/**
 * CSV for spreadsheets (Excel in pt-BR opens `;`-separated UTF-8 with BOM).
 * Cells that start with = + - @ or a control character are prefixed with an
 * apostrophe so a name like "=HYPERLINK(...)" is shown, not executed
 * (CSV/formula injection).
 */
const DANGEROUS = /^[=+\-@\t\r]/

export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (DANGEROUS.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
): string {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(';'))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
