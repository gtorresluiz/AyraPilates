import { describe, expect, it } from 'vitest'
import { canManageTeam, validateNewMember } from './roles'

describe('team rules', () => {
  it('only owners manage the team', () => {
    expect(canManageTeam(['owner'])).toBe(true)
    expect(canManageTeam(['receptionist', 'therapist'])).toBe(false)
  })

  it('requires CREFITO for therapists', () => {
    expect(validateNewMember({ role: 'therapist' }).ok).toBe(false)
    expect(validateNewMember({ role: 'therapist', crefito: '123456-F' }).ok).toBe(true)
    expect(validateNewMember({ role: 'receptionist' }).ok).toBe(true)
  })
})
