export type MediaSelectionState = {
  selectedIds: Set<string>
  anchorId?: string
  focusedId?: string
}

export function selectMediaItem(
  state: MediaSelectionState,
  orderedIds: readonly string[],
  itemId: string,
  modifiers: { toggle: boolean; range: boolean },
  max = 100,
): MediaSelectionState {
  const loadedIds = [...new Set(orderedIds)]
  const loaded = new Set(loadedIds)
  const selected = new Set(loadedIds.filter((id) => state.selectedIds.has(id)))
  const focusedId = loaded.has(state.focusedId ?? '') ? state.focusedId : undefined
  const anchorId = loaded.has(state.anchorId ?? '') ? state.anchorId : undefined

  if (!loaded.has(itemId)) return selection(selected, loadedIds, anchorId, focusedId, max)

  if (modifiers.range) {
    const start = anchorId === undefined ? -1 : loadedIds.indexOf(anchorId)
    const end = loadedIds.indexOf(itemId)
    if (start === -1) {
      selected.add(itemId)
      return selection(selected, loadedIds, itemId, itemId, max)
    }
    for (const id of loadedIds.slice(Math.min(start, end), Math.max(start, end) + 1)) selected.add(id)
    return selection(selected, loadedIds, anchorId, itemId, max)
  }

  if (modifiers.toggle) {
    if (selected.has(itemId)) selected.delete(itemId)
    else selected.add(itemId)
    return selection(selected, loadedIds, itemId, itemId, max)
  }

  return selection(new Set([itemId]), loadedIds, itemId, itemId, max)
}

function selection(selected: Set<string>, orderedIds: string[], anchorId: string | undefined, focusedId: string | undefined, max: number): MediaSelectionState {
  const effectiveMax = Number.isNaN(max) ? 0 : Math.min(100, Math.max(0, Math.floor(max)))
  const selectedIds = new Set(orderedIds.filter((id) => selected.has(id)).slice(0, effectiveMax))
  return {
    selectedIds,
    ...(selectedIds.has(anchorId ?? '') ? { anchorId } : { anchorId: focusedId }),
    ...(focusedId === undefined ? {} : { focusedId }),
  }
}
