import type { ChurchUnit, OrgRoleAssignmentInput } from './operations-api'
import { membershipScopedRoles } from './access-control'

export type ScopedOrgRole = { role: string; orgUnit: { id: string } }

export function canManageRoster(assignments: readonly ScopedOrgRole[], targetId: string, units: ChurchUnit[]) {
  return assignments.some(({ role, orgUnit }) => {
    if (role === 'church_membership_manager' || role === 'family_leader') return orgUnit.id === targetId || isDescendant(targetId, orgUnit.id, units)
    return (role === 'small_group_leader' || role === 'fellowship_leader') && orgUnit.id === targetId
  })
}

export function canAssignResponsibility(administrator: boolean, globalManage: boolean, assignments: readonly ScopedOrgRole[], targetId: string, role: OrgRoleAssignmentInput['role'], units: ChurchUnit[]) {
  if (administrator) return true
  if (globalManage) return membershipScopedRoles.includes(role as (typeof membershipScopedRoles)[number])
  return assignments.some((assignment) => assignment.role === 'church_membership_manager'
    ? role !== 'church_membership_manager' && membershipScopedRoles.includes(role as (typeof membershipScopedRoles)[number]) && isDescendant(targetId, assignment.orgUnit.id, units)
    : assignment.role === 'family_leader' && role === 'small_group_leader' && isDescendant(targetId, assignment.orgUnit.id, units))
}

export function canManageStructure(administrator: boolean, globalManage: boolean, assignments: readonly ScopedOrgRole[], target: ChurchUnit, units: ChurchUnit[]) {
  if (administrator) return true
  if (target.kind === 'church') return false
  if (globalManage) return true
  return assignments.some((assignment) => assignment.role === 'church_membership_manager' && isDescendant(target.id, assignment.orgUnit.id, units))
}

export function isDescendant(unitId: string, ancestorId: string, units: ChurchUnit[]) {
  const byId = new Map(units.map((item) => [item.id, item]))
  let current = byId.get(unitId)
  while (current?.parentId) { if (current.parentId === ancestorId) return true; current = byId.get(current.parentId) }
  return false
}
