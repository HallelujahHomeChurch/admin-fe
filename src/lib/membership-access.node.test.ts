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
    const familyResponsible = { responsibilities: [{ orgUnit: { id: 'family' } }], grants: [] }
    expect(canManageRoster(familyResponsible, 'group', units)).toBe(true)
    expect(canManageRoster(familyResponsible, 'sibling', units)).toBe(false)
    expect(canAssignResponsibility(false, false, familyResponsible, 'group', units)).toBe(true)
    expect(canAssignResponsibility(false, false, familyResponsible, 'family', units)).toBe(false)
  })

  it('keeps church responsibility view-only and structure changes grant-based', () => {
    const churchManager = { responsibilities: [], grants: [{ role: 'church_membership_manager', orgUnit: { id: 'church' } }] }
    const churchResponsible = { responsibilities: [{ orgUnit: { id: 'church' } }], grants: [] }
    expect(canManageRoster(churchResponsible, 'church', units)).toBe(false)
    expect(canManageStructure(false, true, { responsibilities: [], grants: [] }, units[1], units)).toBe(true)
    expect(canManageStructure(false, true, { responsibilities: [], grants: [] }, units[0], units)).toBe(false)
    expect(canManageStructure(false, false, churchManager, units[1], units)).toBe(true)
    expect(canManageStructure(false, false, churchResponsible, units[1], units)).toBe(false)
  })

  it('limits small-group and fellowship responsibility to the exact unit', () => {
    const exact = { responsibilities: [{ orgUnit: { id: 'group' } }], grants: [] }
    expect(canManageRoster(exact, 'group', units)).toBe(true)
    expect(canManageRoster(exact, 'family', units)).toBe(false)
    expect(canManageRoster(exact, 'sibling', units)).toBe(false)
  })
})
