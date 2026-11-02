import { ApiError, type Fetcher } from './api'
import { recordRequestId } from '../observability'

export type SearchSettingsInput = { enabled: boolean; directDailyLimit: number; groupDailyLimit: number; revision: number }
export type SearchSettings = SearchSettingsInput & { updatedAt: string; updatedBy: string | null }
export type SearchSettingsHistory = { revision: number; changedAt: string; changedBy: string; before: SearchSettingsInput; after: SearchSettingsInput }
export type SearchSettingsSnapshot = { settings: SearchSettings; history: SearchSettingsHistory[] }

export function createSearchSettingsApi(options: {
  getAccessToken(): string | null
  refreshAccessToken(staleToken: string): Promise<string | null>
  fetcher?: Fetcher
}) {
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
  async function request<T>(body?: SearchSettingsInput, retry = true, token = options.getAccessToken()): Promise<T> {
    if (!token) throw new ApiError(401, 'Unauthorized', 'unauthorized')
    const response = await fetcher('/api/line/search-settings', {
      method: body ? 'PATCH' : 'GET', credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    recordRequestId(response)
    if (response.status === 401 && retry) {
      const fresh = await options.refreshAccessToken(token)
      if (fresh) return request<T>(body, false, fresh)
    }
    if (!response.ok) throw new ApiError(response.status, 'Search settings unavailable', response.status === 409 ? 'settings_changed' : 'unavailable')
    return response.json() as Promise<T>
  }
  return { get: () => request<SearchSettingsSnapshot>(), save: (input: SearchSettingsInput) => request<{ settings: SearchSettings }>(input) }
}
