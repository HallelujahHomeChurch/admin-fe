export const resourceListPath = '/operations/resources'

export const reservationListPath = '/operations/resources/reservations'

export function reservationDetailPath(id: string) {
  return reservationListPath + '/' + encodeURIComponent(id)
}

export function resourceWorkspaceEntry(canOpen: (path: typeof resourceListPath | typeof reservationListPath) => boolean) {
  if (canOpen(resourceListPath)) return resourceListPath
  if (canOpen(reservationListPath)) return reservationListPath
  return null
}

export function resourceListSearch(search: string) {
  const params = new URLSearchParams(search)
  const list = new URLSearchParams()
  for (const key of ['q', 'kind', 'sort', 'dir']) {
    const value = params.get(key)
    if (value) list.set(key, value)
  }
  return list.size ? '?' + list.toString() : ''
}

export function resourceListReturn(search: string) {
  return resourceListPath + resourceListSearch(search)
}
