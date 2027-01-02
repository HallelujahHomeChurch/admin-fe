import { ApiError, type Fetcher } from './api'
import { recordRequestId } from '../observability'
export type HarnessFolder = { id: string; name: string }
export type HarnessFolderPage = {
  collections: HarnessFolder[]
  cursor?: string
  hasMore: boolean
  selectedCollection?: HarnessFolder
}
export type HarnessFileStatus =
  'processing' | 'available' | 'failed' | 'removed' | 'expired' | 'paused'
export type HarnessFile = {
  id: string
  groupId: string
  groupName: string | null
  collectionId: string | null
  itemId?: string | null
  name: string
  receivedAt: string
  expiresAt: string
  status: HarnessFileStatus
  indexStatus?: 'failed'
  reason: string | null
  revision: string
  canRetry: boolean
  canRemove: boolean
}
export type HarnessFileQuery = {
  attentionOnly?: boolean
  collectionId?: string
  groupId?: string
  status?: HarnessFileStatus
  query?: string
  cursor?: string
}
export type HarnessFileAction = 'retry' | 'remove'
export type HarnessFileReceipt = {
  id: string
  action: HarnessFileAction
  expectedRevision: string
  operationId: string
}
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
  maxUserReaders?: number
  addReaders?: HarnessSubject[] | null
  addReader?: HarnessSubject | null
  groupId?: string
}
function validReader(reader: HarnessSubject) {
  return (reader?.type === 'user' || reader?.type === 'role') &&
    typeof reader.id === 'string' && reader.id.trim() !== '' &&
    typeof reader.label === 'string' && reader.label.trim() !== ''
}

function checkedSetup(setup: HarnessSetup) {
  // A rolled-back server can return a batch in the legacy single-reader field.
  if (setup.addReader != null && !validReader(setup.addReader)) {
    throw new Error('Invalid reader selection')
  }
  const list = setup.addReaders
  if (list == null) return setup
  // Never turn an unrecognized multi-reader draft into a single-reader overwrite.
  if (
    setup.maxUserReaders !== 5 ||
    setup.addReader ||
    !Array.isArray(list) ||
    list.length < 2 ||
    list.length > 5 ||
    list.some(r => !validReader(r) || r.type !== 'user') ||
    new Set(list.map(r => r.id)).size !== list.length
  ) throw new Error('Invalid reader selection')
  return setup
}
export type HarnessGroup = {
  pendingSetup?: boolean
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
export type HarnessProjectorSettings = { enabled: boolean; revision: string; members: { actor: string; label: string; allowed: boolean }[] }
export type HarnessProjectorChange = { revision: string; enabled: boolean } | { revision: string; actor: string; allowed: boolean }
function checkedProjectors(value: HarnessProjectorSettings) {
  if (!value || typeof value.enabled !== 'boolean' || !/^(0|[1-9][0-9]{0,18})$/.test(value.revision) || !Array.isArray(value.members) || value.members.some(member => !/^U[0-9a-f]{32}$/.test(member.actor) || typeof member.label !== 'string' || !member.label.trim() || typeof member.allowed !== 'boolean')) throw new Error('Invalid projector access settings')
  return value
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
    files: async (filters: HarnessFileQuery) => {
      const page = await request<{
        files: HarnessFile[]
        hasMore: boolean
        cursor?: string
      }>('/files/search', 'POST', filters)
      if (
        !page ||
        !Array.isArray(page.files) ||
        typeof page.hasMore !== 'boolean' ||
        (page.hasMore && !page.cursor)
      ) {
        throw new Error('Invalid file list')
      }
      return page
    },
    download: async (file: HarnessFile, signal: AbortSignal) => {
      if (
        file.status !== 'available' ||
        !file.collectionId?.match(/^[A-Za-z0-9_-]{1,255}$/) ||
        !file.itemId?.match(/^[A-Za-z0-9_-]{1,255}$/)
      ) {
        throw new Error('Invalid file reference')
      }
      const path = `/api/assets/collections/${file.collectionId}/items/${file.itemId}/content`
      let token = options.getAccessToken()
      if (!token) throw new ApiError(401, 'Sign in required')
      const send = (access: string) =>
        fetcher(path, {
          headers: { Authorization: `Bearer ${access}`, Accept: '*/*' },
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          signal,
        })
      let response = await send(token)
      recordRequestId(response)
      if (response.status === 401 && !signal.aborted) {
        token = await options.refreshAccessToken(token)
        if (token && !signal.aborted) {
          response = await send(token)
          recordRequestId(response)
        }
      }
      if (!response.ok) throw new ApiError(response.status, 'File unavailable')
      const expiresAt = Date.parse(file.expiresAt)
      const sourceDeadline = Date.parse(
        response.headers.get('X-HHC-Source-Expires-At') ?? '',
      )
      if (
        !Number.isFinite(expiresAt) ||
        expiresAt <= Date.now() ||
        expiresAt !== sourceDeadline
      ) {
        await response.body?.cancel()
        throw new Error('File content deadline unavailable')
      }
      const blob = await response.blob()
      if (signal.aborted || Date.now() >= expiresAt)
        throw new Error('File no longer available')
      return blob
    },
    applyFileAction: ({
      id: source,
      action,
      expectedRevision,
      operationId,
    }: HarnessFileReceipt) =>
      request<{ state: 'completed' }>(
        `/files/${id(source)}/${action}`,
        'POST',
        {
          expectedRevision,
          operationId,
        },
      ),
    subjects: (type: 'user' | 'role', query: string, page = 1) =>
      request<{ subjects: HarnessSubject[]; page: number; hasMore: boolean }>(
        '/subjects/search',
        'POST',
        { type, query, page },
      ),
    collections: (cursor = '', setupId?: string) =>
      request<HarnessFolderPage>('/collections/search', 'POST', {
        cursor,
        ...(setupId ? { setupId } : {}),
      }),
    collectionById: async (collectionId: string) => {
      const page = await request<HarnessFolderPage>(
        '/collections/search',
        'POST',
        { collectionId },
      )
      return (
        page.collections.find(
          (folder) => folder.id === collectionId && folder.name.trim(),
        ) ?? null
      )
    },
    createCollection: (id: string, name: string) =>
      request<{ id: string; name: string }>('/collections', 'POST', {
        id,
        name,
      }),
    projectorSettings: (group: string) => request<HarnessProjectorSettings>(`/groups/${id(group)}/projectors`).then(checkedProjectors),
    configureProjectors: (group: string, input: HarnessProjectorChange) => request<HarnessProjectorSettings>(`/groups/${id(group)}/projectors`, 'PUT', input).then(checkedProjectors),
    readers: (group: string) =>
      request<{
        collectionId?: string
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
    groups: (
      filters: {
        cursor?: string
        groupId?: string
        collectionId?: string
        pendingOnly?: boolean
      } = {},
    ) => {
      type Page = { groups: HarnessGroup[]; cursor?: string; hasMore?: boolean }
      return Object.keys(filters).length
        ? request<Page>('/groups/search', 'POST', filters)
        : request<Page>('/groups')
    },
    startSetup: (group: string) =>
      request<HarnessSetup>(`/groups/${id(group)}/setup`, 'POST', {}),
    setup: (intent: string) => request<HarnessSetup>(`/setups/${id(intent)}`).then(checkedSetup),
    configure: (
      intent: string,
      input: {
        sharing: boolean
        collectionId?: string
        maxUserReaders?: 5
        addReaders?: { type: 'user'; id: string }[]
        addReader?: { type: 'user' | 'role'; id: string }
        expectedRevision: number
      },
    ) => request<HarnessSetup>(`/setups/${id(intent)}`, 'PUT', input).then(checkedSetup),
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
