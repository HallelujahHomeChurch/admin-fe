import { describe, expect, it } from 'vitest'

import type { ChurchUnit } from './operations-api'
import { canAssignResponsibility, canManageRoster, canManageStructure } from './membership-access'

const units = [
  { id: 'church', kind: 'church', parentId: '', status: 'active', name: 'Church' },
  { id: 'family', kind: 'family', parentId: 'church', status: 'active', name: 'Family' },
  { id: 'group', kind: 'small_group', parentId: 'family', status: 'active', name: 'Group' },
  { id: 'sibling', kind: 'family', parentId: 'church', status: 'active', name: 'Sibling' },
] as ChurchUnit[]

describe('scoped membership presentation', () => {
  it('keeps roster and responsibility actions inside the assigned branch', () => {
    const familyLeader = [{ role: 'family_leader', orgUnit: { id: 'family' } }]
    expect(canManageRoster(familyLeader, 'group', units)).toBe(true)
    expect(canManageRoster(familyLeader, 'sibling', units)).toBe(false)
    expect(canAssignResponsibility(false, false, familyLeader, 'group', 'small_group_leader', units)).toBe(true)
    expect(canAssignResponsibility(false, false, familyLeader, 'family', 'family_leader', units)).toBe(false)
  })

  it('limits structure changes to administrators, global managers, and the owning church manager', () => {
    const churchManager = [{ role: 'church_membership_manager', orgUnit: { id: 'church' } }]
    const familyLeader = [{ role: 'family_leader', orgUnit: { id: 'family' } }]
    expect(canManageStructure(false, true, [], units[1], units)).toBe(true)
    expect(canManageStructure(false, true, [], units[0], units)).toBe(false)
    expect(canManageStructure(false, false, churchManager, units[1], units)).toBe(true)
    expect(canManageStructure(false, false, familyLeader, units[2], units)).toBe(false)
  })
})
