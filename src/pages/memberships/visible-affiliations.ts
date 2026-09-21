import type { ChurchUnit, OrgMembership } from '../../lib/operations-api'

export function visibleAffiliations(affiliations: OrgMembership[], units: ChurchUnit[]): OrgMembership[] {
  const byId = new Map(units.map((unit) => [unit.id, unit]))
  const active = affiliations.filter((item) => !item.removedAt)
  const hidden = new Set<string>()
  for (const item of active) {
    let parentId = byId.get(item.orgUnitId)?.parentId
    while (parentId) {
      hidden.add(parentId)
      parentId = byId.get(parentId)?.parentId
    }
  }
  return active.filter((item) => !hidden.has(item.orgUnitId))
}
