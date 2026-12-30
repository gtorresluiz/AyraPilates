import { describe, expect, it } from 'vitest'
import { icsFile } from './ics'

const base = {
  uid: 'abc@ayra',
  start: new Date('2027-03-02T12:00:00Z'),
  end: new Date('2027-03-02T12:50:00Z'),
  stamp: new Date('2027-03-01T10:00:00.123Z'),
  summary: 'Avaliação, Ayra',
}

describe('icsFile', () => {
  it('writes UTC times, CRLF lines and the required properties', () => {
    const f = icsFile(base)
    expect(f.endsWith('\r\n')).toBe(true)
    expect(f.split('\r\n')).toEqual(
      expect.arrayContaining([
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'UID:abc@ayra',
        'DTSTAMP:20270301T100000Z',
        'DTSTART:20270302T120000Z',
        'DTEND:20270302T125000Z',
        'SUMMARY:Avaliação\\, Ayra',
        'STATUS:CONFIRMED',
        'END:VCALENDAR',
      ]),
    )
  })

  it('escapes text and folds long lines at 75 octets (UTF-8 safe)', () => {
    const f = icsFile({
      ...base,
      location: 'Travessa; sala 101\nRudge Ramos',
      description: 'á'.repeat(60),
    })
    expect(f).toContain('LOCATION:Travessa\\; sala 101\\nRudge Ramos')
    const lines = f.split('\r\n')
    for (const l of lines) expect(Buffer.byteLength(l, 'utf8')).toBeLessThanOrEqual(75)
    const desc = lines.findIndex((l) => l.startsWith('DESCRIPTION:'))
    expect(lines[desc + 1]!.startsWith(' ')).toBe(true)
    const unfolded = f.replace(/\r\n /g, '')
    expect(unfolded).toContain(`DESCRIPTION:${'á'.repeat(60)}`)
  })

  it('marks a cancelled booking', () => {
    const f = icsFile({ ...base, cancelled: true })
    expect(f).toContain('METHOD:CANCEL')
    expect(f).toContain('STATUS:CANCELLED')
  })
})
