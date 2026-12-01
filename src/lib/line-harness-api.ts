import { ApiError, type Fetcher } from './api'
import { recordRequestId } from '../observability'
export type HarnessSubject = {
  id: string
  type: 'user' | 'role'
  label: string
}
export type HarnessSetup = {
  bookingOnly?: boolean
  id: string
  state: string
  expiresAt: string
  revision?: number
  sharing?: boolean
  collectionId?: string | null
  audience?: string[]
  audienceLabels?: string[]
  addReader?: HarnessSubject | null
  groupId?: string
}
export type HarnessGroup = {
  bookingOnly?: boolean
  id: string
  display_name?: string
  state: string
  revision: string
  sharing_enabled: boolean
  collection_id: string | null
  source_count: number
  failed_count: number
}
export type HarnessPreview = {
  id: string
  token: string
  action: 'pause' | 'delete' | 'acl_revoke'
  groupId: string
  revision: number
  text: string
  expiresAt: string
}
export function createLineHarnessApi(options: {
  getAccessToken: () => string | null
  refreshAccessToken: (rejected: string) => Promise<string | null>
  fetcher?: Fetcher
}) {
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    token = options.getAccessToken(),
    retry = true,
  ): Promise<T> {
    if (!token) throw new ApiError(401, 'Sign in required', 'unauthorized')
    const response = await fetcher(`/api/line/harness/admin${path}`, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    recordRequestId(response)
    if (response.status === 401 && retry) {
      const fresh = await options.refreshAccessToken(token)
      if (fresh) return request<T>(path, method, body, fresh, false)
    }
    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null)
      const code =
        data &&
        typeof data === 'object' &&
        'error' in data &&
        typeof data.error === 'string'
          ? data.error
          : 'unavailable'
      throw new ApiError(response.status, 'Management unavailable', code)
    }
    return response.json() as Promise<T>
  }
  const id = (value: string) => {
    if (!/^[0-9a-f-]{36}$/.test(value)) throw new Error('Invalid reference')
    return value
  }
  return {
    subjects: (type: 'user' | 'role', query: string, page = 1) =>
      request<{ subjects: HarnessSubject[]; page: number; hasMore: boolean }>(
        '/subjects/search',
        'POST',
        { type, query, page },
      ),
    collections: (cursor = '') =>
      request<{
        collections: { id: string; name: string }[]
        cursor?: string
        hasMore: boolean
      }>('/collections/search', 'POST', { cursor }),
    createCollection: (id: string, name: string) =>
      request<{ id: string; name: string }>('/collections', 'POST', {
        id,
        name,
      }),
    readers: (group: string) =>
      request<{
        readers: {
          id: string
          type: 'user' | 'role'
          subjectId: string
          label?: string
        }[]
      }>(`/groups/${id(group)}/readers`),
    previewRevoke: (group: string, aclId: string, expectedRevision: number) =>
      request<HarnessPreview>(
        `/groups/${id(group)}/readers/revoke-preview`,
        'POST',
        { aclId, expectedRevision },
      ),
    groups: (cursor = '') =>
      cursor
        ? request<{ groups: HarnessGroup[] }>('/groups/search', 'POST', {
            cursor,
          })
        : request<{ groups: HarnessGroup[] }>('/groups'),
    startSetup: (group: string) =>
      request<HarnessSetup>(`/groups/${id(group)}/setup`, 'POST', {}),
    setup: (intent: string) => request<HarnessSetup>(`/setups/${id(intent)}`),
    configure: (
      intent: string,
      input: {
        sharing: boolean
        collectionId?: string
        addReader?: { type: 'user' | 'role'; id: string }
        expectedRevision: number
      },
    ) => request<HarnessSetup>(`/setups/${id(intent)}`, 'PUT', input),
    preview: (
      group: string,
      action: 'pause' | 'delete',
      expectedRevision: number,
    ) =>
      request<HarnessPreview>(`/groups/${id(group)}/preview`, 'POST', {
        action,
        expectedRevision,
      }),
    confirm: (operation: string, token: string) =>
      request<{ state: 'completed' }>(
        `/operations/${id(operation)}/confirm`,
        'POST',
        { token },
      ),
  }
}
