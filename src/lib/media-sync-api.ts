import { recordRequestId } from '../observability'

import type { Fetcher } from './api'

export type MediaSyncSubjectType = 'user' | 'role'

export type MediaSyncCollection = {
  id: string
  namespace: 'line.group.media-sync'
  name: string
  revision: number
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export type MediaSyncAcl = {
  id: string
  collectionId: string
  subjectType: MediaSyncSubjectType
  subjectId: string
  permission: 'read'
  createdAt: string
  revokedAt?: string
}

export type MediaSyncManagedCollection = {
  collection: MediaSyncCollection
  acls: MediaSyncAcl[]
  binding: { groupId: string; groupDisplayName: string; boundAt: string } | null
  pendingBinding: { expiresAt: string } | null
}

export type MediaSyncCollectionPage = {
  collections: MediaSyncManagedCollection[]
  cursor?: string
  hasMore: boolean
}

export type MediaSyncAclSubjectPage = {
  subjects: Array<
    | { id: string; type: 'user'; displayName: string; email?: string }
    | { id: string; type: 'role'; displayName: string }
  >
  page: number
  perPage: number
  hasMore: boolean
}

export type MediaSyncBindingCode = { command: string; expiresAt: string }

export class MediaSyncApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(status: number, code?: string) {
    super(code ?? `media_sync_http_${status}`)
    this.name = 'MediaSyncApiError'
    this.status = status
    this.code = code
  }
}

export class MediaSyncApi {
  private readonly baseUrl: string
  private readonly accountApiBaseUrl: string
  private readonly fetcher: Fetcher
  private readonly getAccessToken: () => string | null
  private readonly refreshAccessToken?: () => Promise<string | null>
  private csrfToken: string | null = null

  constructor(options: {
    baseUrl: string
    accountApiBaseUrl: string
    fetcher?: Fetcher
    getAccessToken: () => string | null
    refreshAccessToken?: () => Promise<string | null>
  }) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '')
    this.accountApiBaseUrl = options.accountApiBaseUrl.replace(/\/$/, '')
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.getAccessToken = options.getAccessToken
    this.refreshAccessToken = options.refreshAccessToken
  }

  listCollections(input: { cursor?: string; limit?: number } = {}) {
    const query = new URLSearchParams()
    if (input.cursor !== undefined) query.set('cursor', input.cursor)
    if (input.limit !== undefined) query.set('limit', String(input.limit))
    return this.request<MediaSyncCollectionPage>(`/line/media-sync/collections${query.size ? `?${query}` : ''}`)
  }

  createCollection(name: string, idempotencyKey: string) {
    return this.request<MediaSyncCollection>('/line/media-sync/collections', { method: 'POST', body: { name }, idempotencyKey })
  }

  renameCollection(collectionId: string, name: string, idempotencyKey: string) {
    return this.request<MediaSyncCollection>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}`, { method: 'PATCH', body: { name }, idempotencyKey })
  }

  deleteCollection(collectionId: string, idempotencyKey: string) {
    return this.request<MediaSyncCollection>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}`, { method: 'DELETE', idempotencyKey })
  }

  searchAclSubjects(input: { subjectType: MediaSyncSubjectType; query: string; page: number; perPage: number }, signal?: AbortSignal) {
    const query = new URLSearchParams({ subjectType: input.subjectType, q: input.query, page: String(input.page), perPage: String(input.perPage) })
    return this.request<MediaSyncAclSubjectPage>(`/line/media-sync/acl-subjects?${query}`, { signal })
  }

  addAcl(collectionId: string, input: { subjectType: MediaSyncSubjectType; subjectId: string }, idempotencyKey: string) {
    return this.request<{ collection: MediaSyncCollection; acl: MediaSyncAcl }>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}/acl`, {
      method: 'POST', body: input, idempotencyKey,
    })
  }

  revokeAcl(collectionId: string, aclId: string, idempotencyKey: string) {
    return this.request<{ collection: MediaSyncCollection; acl: MediaSyncAcl }>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}/acl/${encodeURIComponent(aclId)}`, {
      method: 'DELETE', idempotencyKey,
    })
  }

  createBindingCode(collectionId: string, idempotencyKey: string) {
    return this.request<MediaSyncBindingCode>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}/binding-code`, {
      method: 'POST', body: {}, idempotencyKey,
    })
  }

  unbind(collectionId: string, idempotencyKey: string) {
    return this.request<{ unbound: boolean }>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}/binding`, {
      method: 'DELETE', idempotencyKey,
    })
  }

  private async request<T>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; idempotencyKey?: string; signal?: AbortSignal; retry?: boolean; accessToken?: string } = {}): Promise<T> {
    const method = options.method ?? 'GET'
    const headers = new Headers()
    const token = options.accessToken ?? this.getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey)
    if (options.body !== undefined) headers.set('Content-Type', 'application/json')
    if (method !== 'GET') headers.set('X-CSRF-Token', await this.getCsrfToken())

    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      credentials: 'include',
      signal: options.signal,
    })
    recordRequestId(response)
    if (response.status === 401 && options.retry !== false && this.refreshAccessToken) {
      const freshToken = await this.refreshAccessToken()
      if (freshToken) return this.request<T>(path, { ...options, retry: false, accessToken: freshToken })
    }
    if (!response.ok) throw await toError(response)
    return await response.json() as T
  }

  private async getCsrfToken() {
    if (this.csrfToken) return this.csrfToken
    const response = await this.fetcher(`${this.accountApiBaseUrl}/csrf-token`, { credentials: 'include' })
    recordRequestId(response)
    if (!response.ok) throw await toError(response)
    const data = await response.json() as { csrf_token?: string }
    this.csrfToken = data.csrf_token ?? ''
    return this.csrfToken
  }
}

async function toError(response: Response) {
  const data = await response.json().catch(() => undefined) as { error?: unknown } | undefined
  return new MediaSyncApiError(response.status, typeof data?.error === 'string' ? data.error : undefined)
}
