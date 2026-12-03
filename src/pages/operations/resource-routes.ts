export const resourceListPath = '/operations/resources'

export function resourceListSearch(search: string) {
  const params = new URLSearchParams(search)
  const list = new URLSearchParams()
  for (const key of ['q', 'sort', 'dir']) {
    const value = params.get(key)
    if (value) list.set(key, value)
  }
  return list.size ? '?' + list.toString() : ''
}

export function resourceListReturn(search: string) {
  return resourceListPath + resourceListSearch(search)
}
