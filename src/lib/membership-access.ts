import type { ChurchUnit } from './operations-api'

export type ScopedOrgRole = { role: string; orgUnit: { id: string } }
export type ScopedResponsibility = { orgUnit: { id: string } }
export type ScopedMembershipFacts = {
  responsibilities: readonly ScopedResponsibility[]
  grants: readonly ScopedOrgRole[]
}

export function canManageRoster(facts: ScopedMembershipFacts, targetId: string, units: ChurchUnit[]) {
  if (facts.grants.some(({ role, orgUnit }) => role === 'church_membership_manager' && (orgUnit.id === targetId || isDescendant(targetId, orgUnit.id, units)))) return true
  return facts.responsibilities.some(({ orgUnit }) => {
    const responsibleUnit = units.find((unit) => unit.id === orgUnit.id)
    if (responsibleUnit?.kind === 'family') return orgUnit.id === targetId || isDescendant(targetId, orgUnit.id, units)
    return (responsibleUnit?.kind === 'small_group' || responsibleUnit?.kind === 'fellowship') && orgUnit.id === targetId
  })
}

export function canAssignResponsibility(administrator: boolean, globalManage: boolean, facts: ScopedMembershipFacts, targetId: string, units: ChurchUnit[]) {
  if (administrator || globalManage) return true
  if (facts.grants.some(({ role, orgUnit }) => role === 'church_membership_manager' && isDescendant(targetId, orgUnit.id, units))) return true
  const target = units.find((unit) => unit.id === targetId)
  return target?.kind === 'small_group' && facts.responsibilities.some(({ orgUnit }) => isDescendant(targetId, orgUnit.id, units) && units.find((unit) => unit.id === orgUnit.id)?.kind === 'family')
}

export function canManageStructure(administrator: boolean, globalManage: boolean, facts: ScopedMembershipFacts, target: ChurchUnit, units: ChurchUnit[]) {
  if (administrator) return true
  if (target.kind === 'church') return false
  if (globalManage) return true
  return facts.grants.some((assignment) => assignment.role === 'church_membership_manager' && isDescendant(target.id, assignment.orgUnit.id, units))
}

export function isDescendant(unitId: string, ancestorId: string, units: ChurchUnit[]) {
  const byId = new Map(units.map((item) => [item.id, item]))
  let current = byId.get(unitId)
  while (current?.parentId) { if (current.parentId === ancestorId) return true; current = byId.get(current.parentId) }
  return false
}
