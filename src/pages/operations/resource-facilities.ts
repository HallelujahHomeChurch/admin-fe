import { equipmentCodes, type OperationsResource, type ResourceEquipment, type ResourceFacilitiesInput } from '../../lib/operations-api'

export type FacilitiesDraft = {
  capacity: string
  equipmentCodes: ResourceEquipment[]
  locationLabel: string
  usageNotes: string
  reviewed: boolean
}

export function initialDraft(resource: OperationsResource): FacilitiesDraft {
  return {
    capacity: resource.capacity?.toString() ?? '',
    equipmentCodes: equipmentCodes.filter(code => resource.equipmentCodes?.includes(code)),
    locationLabel: resource.locationLabel ?? '',
    usageNotes: resource.usageNotes ?? '',
    reviewed: false,
  }
}

export function facilitiesChanges(resource: OperationsResource, draft: FacilitiesDraft): ResourceFacilitiesInput {
  const changes: ResourceFacilitiesInput = {}
  if (resource.kind === 'venue') {
    const capacity = draft.capacity ? Number(draft.capacity) : null
    if (capacity !== (resource.capacity ?? null)) changes.capacity = capacity
    const selected = equipmentCodes.filter(code => draft.equipmentCodes.includes(code))
    if (selected.join() !== initialDraft(resource).equipmentCodes.join()) changes.equipmentCodes = selected
  }
  if (draft.locationLabel.trim() !== (resource.locationLabel ?? '')) changes.locationLabel = draft.locationLabel.trim()
  if (draft.usageNotes.trim() !== (resource.usageNotes ?? '')) changes.usageNotes = draft.usageNotes.trim()
  return changes
}
