import { recordRequestId } from '../observability'

import { ApiError, type Fetcher } from './api'

export { ApiError as MediaSyncApiError } from './api'

export type MediaSyncSubjectType = 'user' | 'role'

export type MediaSyncCollection = {
  id: string
  namespace: 'line.group.media-sync'
  name: string
  revision: number
  retentionDays: number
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

export type ManagedMediaItem = {
  id: string
  displayName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
  retentionExempt: boolean
}

export type ManagedMediaCollection = MediaSyncCollection & { retentionDays: number }

export type ManagedMediaPage = {
  items: ManagedMediaItem[]
  cursor?: string
  hasMore: boolean
}

export type ManagedContentTicket = {
  itemId: string
  contentUrl: string
  expiresAt: string
  etag: string
}

export type ManagedContentTicketBatch = {
  tickets: ManagedContentTicket[]
  unavailableItemIds: string[]
}

export const syncStates = ['received', 'processing', 'awaiting_scan', 'published', 'failed', 'cancelled', 'tombstoned'] as const
export type SyncState = typeof syncStates[number]
export type SyncFailure = 'source_unavailable' | 'rejected' | 'needs_review' | 'temporarily_unavailable'
export type MediaSyncStatusPage = {
  from: string
  until: string
  counts: Record<SyncState, number>
  totalReceived: number
  lastPublishedAt: string | null
  items: { workId: string; mediaKind: 'image' | 'video' | 'audio' | 'file'; status: SyncState; receivedAt: string; updatedAt: string; failure: SyncFailure | null }[]
  cursor?: string
  hasMore: boolean
}

export type MediaBindingMutation = { action: 'pause' | 'resume' | 'unbind'; bindingId: string; expectedVersion: number } | { action: 'revoke_code'; codeId: string }
export type MediaBindingStatus = {
  binding: { id: string; version: number; groupDisplayName: string; boundAt: string; state: 'active' | 'paused' | 'unbound' | 'admission_revoked' } | null
  pendingCode: { id: string; expiresAt: string } | null
  settling: { inFlight: number; uncertain: number }
  blockedManualCount: number
  controlsEnabled: boolean
}

export class MediaSyncApi {
  private readonly baseUrl: string
  private readonly accountApiBaseUrl: string
  private readonly fetcher: Fetcher
  private readonly getAccessToken: () => string | null
  private readonly refreshAccessToken?: (rejectedToken: string) => Promise<string | null>
  private csrfToken: string | null = null

  constructor(options: {
    baseUrl: string
    accountApiBaseUrl: string
    fetcher?: Fetcher
    getAccessToken: () => string | null
    refreshAccessToken?: (rejectedToken: string) => Promise<string | null>
  }) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '')
    this.accountApiBaseUrl = options.accountApiBaseUrl.replace(/\/$/, '')
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.getAccessToken = options.getAccessToken
    this.refreshAccessToken = options.refreshAccessToken
  }

  async retryWork(collectionId: string, workId: string, idempotencyKey: string): Promise<void> {
    if (!isUuid(workId)) throw invalidRequest()
    const result = await this.request<unknown>(`/line/media-sync/collections/${encodeURIComponent(requireOpaqueId(collectionId))}/work/${workId}/retry`, { method: 'POST', body: {}, idempotencyKey: requireIdempotencyKey(idempotencyKey) })
    if (!isExactRecord(result, ['status']) || result.status !== 'updated') throw invalidResponse()
  }

  async bindingStatus(collectionId: string, signal?: AbortSignal): Promise<MediaBindingStatus> {
    return validateBindingStatus(await this.request<unknown>(`/line/media-sync/collections/${encodeURIComponent(requireOpaqueId(collectionId))}/binding`, { signal }))
  }

  async mutateBinding(collectionId: string, mutation: MediaBindingMutation, idempotencyKey: string, signal?: AbortSignal): Promise<void> {
    const path = `/line/media-sync/collections/${encodeURIComponent(requireOpaqueId(collectionId))}`
    let body: { codeId: string } | { bindingId: string; expectedVersion: number }
    if (mutation.action === 'revoke_code') {
      if (!isUuid(mutation.codeId)) throw invalidRequest()
      body = { codeId: mutation.codeId }
    } else {
      if (!['pause', 'resume', 'unbind'].includes(mutation.action) || !isUuid(mutation.bindingId) || !Number.isSafeInteger(mutation.expectedVersion) || mutation.expectedVersion < 1 || mutation.expectedVersion >= 2147483647) throw invalidRequest()
      body = { bindingId: mutation.bindingId, expectedVersion: mutation.expectedVersion }
    }
    const value = await this.request<unknown>(path + (mutation.action === 'revoke_code' ? '/binding-code' : `/binding/${mutation.action}`), { method: mutation.action === 'revoke_code' ? 'DELETE' : 'POST', body, idempotencyKey: requireIdempotencyKey(idempotencyKey), signal })
    if (!isExactRecord(value, ['status'], ['version']) || value.status !== 'updated' || (value.version !== undefined && (!isNonNegativeInteger(value.version) || value.version < 1))) throw invalidResponse()
  }

  async collectionStatus(collectionId: string, input: { from: string; until: string; cursor?: string; signal?: AbortSignal }): Promise<MediaSyncStatusPage> {
    const query = new URLSearchParams({ from: input.from, until: input.until, limit: '25' })
    if (input.cursor) query.set('cursor', input.cursor)
    const value = await this.request<unknown>(`/line/media-sync/collections/${encodeURIComponent(requireOpaqueId(collectionId))}/status?${query}`, { signal: input.signal })
    return requireStatusPage(value, input)
  }

  async listCollections(input: { cursor?: string; limit?: number } = {}) {
    const query = new URLSearchParams()
    if (input.cursor !== undefined) query.set('cursor', input.cursor)
    if (input.limit !== undefined) query.set('limit', String(input.limit))
    return requireMediaSyncCollectionPage(await this.request<unknown>(
      `/line/media-sync/collections${query.size ? `?${query}` : ''}`,
    ))
  }

  async listAllCollections(): Promise<MediaSyncManagedCollection[]> {
    const collections: MediaSyncManagedCollection[] = []
    const cursors = new Set<string>()
    let cursor: string | undefined
    do {
      const page = await this.listCollections({ ...(cursor ? { cursor } : {}), limit: 100 })
      collections.push(...page.collections)
      if (!page.hasMore) break
      if (!page.cursor || cursors.has(page.cursor)) throw new Error('invalid_collection_cursor')
      cursors.add(page.cursor)
      cursor = page.cursor
    } while (cursor)
    return collections
  }

  async listCollectionItems(inputCollectionId: string, input: {
    query?: string
    cursor?: string
    limit?: number
    sort?: 'name' | 'type' | 'size' | 'created' | 'retention'
    direction?: 'asc' | 'desc'
    signal?: AbortSignal
  } = {}): Promise<ManagedMediaPage> {
    const collectionId = requireOpaqueId(inputCollectionId)
    const query = new URLSearchParams()
    if (input.query !== undefined) query.set('q', input.query)
    if (input.cursor !== undefined) query.set('cursor', input.cursor)
    if (input.limit !== undefined) query.set('limit', String(input.limit))
    if (input.sort !== undefined) query.set('sort', input.sort)
    if (input.direction !== undefined) query.set('direction', input.direction)
    return requireManagedMediaPage(await this.request<unknown>(
      `/line/media-sync/collections/${encodeURIComponent(collectionId)}/items${query.size ? `?${query}` : ''}`,
      { signal: input.signal },
    ))
  }

  async updateCollectionRetention(inputCollectionId: string, retentionDays: number, idempotencyKey: string): Promise<ManagedMediaCollection> {
    const collectionId = requireOpaqueId(inputCollectionId)
    if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 365) throw invalidRequest()
    return requireMediaSyncCollection(await this.request<unknown>(
      `/line/media-sync/collections/${encodeURIComponent(collectionId)}/retention`,
      { method: 'PATCH', body: { retentionDays }, idempotencyKey: requireIdempotencyKey(idempotencyKey) },
    ))
  }

  async renameCollectionItem(inputCollectionId: string, inputItemId: string, displayName: string, idempotencyKey: string): Promise<ManagedMediaItem> {
    const collectionId = requireOpaqueId(inputCollectionId)
    const itemId = requireOpaqueId(inputItemId)
    return requireManagedMediaItem(await this.request<unknown>(
      `/line/media-sync/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(itemId)}`,
      { method: 'PATCH', body: { displayName }, idempotencyKey: requireIdempotencyKey(idempotencyKey) },
    ))
  }

  async setCollectionItemsRetention(inputCollectionId: string, itemIds: string[], retentionExempt: boolean, idempotencyKey: string): Promise<void> {
    const collectionId = requireOpaqueId(inputCollectionId)
    if (typeof retentionExempt !== 'boolean') throw invalidRequest()
    await this.request<void>(`/line/media-sync/collections/${encodeURIComponent(collectionId)}/items/retention`, {
      method: 'POST', body: { itemIds: requireItemIds(itemIds), retentionExempt }, idempotencyKey: requireIdempotencyKey(idempotencyKey),
    })
  }

  async deleteCollectionItems(inputCollectionId: string, itemIds: string[], idempotencyKey: string): Promise<{ deleted: number; alreadyRemoved: number }> {
    const collectionId = requireOpaqueId(inputCollectionId)
    return requireDeleteCollectionItemsResult(await this.request<unknown>(
      `/line/media-sync/collections/${encodeURIComponent(collectionId)}/items/delete`,
      { method: 'POST', body: { itemIds: requireItemIds(itemIds) }, idempotencyKey: requireIdempotencyKey(idempotencyKey) },
    ))
  }

  async issueCollectionItemTickets(inputCollectionId: string, itemIds: string[], signal?: AbortSignal): Promise<ManagedContentTicketBatch> {
    const collectionId = requireOpaqueId(inputCollectionId)
    const requestedItemIds = requireItemIds(itemIds)
    return requireManagedContentTicketBatch(await this.request<unknown>(
      `/line/media-sync/collections/${encodeURIComponent(collectionId)}/items/content-tickets`,
      { method: 'POST', body: { itemIds: requestedItemIds }, signal },
    ), requestedItemIds)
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
      const freshToken = token ? await this.refreshAccessToken(token) : null
      if (freshToken) return this.request<T>(path, { ...options, retry: false, accessToken: freshToken })
    }
    if (!response.ok) throw await toError(response)
    if (response.status === 204) return undefined as T
    const text = await response.text()
    if (!text) return undefined as T
    try {
      return JSON.parse(text) as T
    } catch {
      throw invalidResponse()
    }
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
  const code = response.status === 403 ? 'forbidden' : safeErrorCode(data?.error)
  return new ApiError(response.status, response.status === 403 ? 'Forbidden' : response.statusText, code)
}

function requireManagedMediaPage(value: unknown): ManagedMediaPage {
  if (!isExactRecord(value, ['items', 'hasMore'], ['cursor']) || !Array.isArray(value.items) || value.items.length > 100 || typeof value.hasMore !== 'boolean' || (value.cursor !== undefined && !isCursor(value.cursor))) throw invalidResponse()
  const items = value.items.map(parseManagedMediaItem)
  if (items.some((item) => item === undefined)) throw invalidResponse()
  return { items: items as ManagedMediaItem[], ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}), hasMore: value.hasMore }
}

function requireMediaSyncCollectionPage(value: unknown): MediaSyncCollectionPage {
  if (!isExactRecord(value, ['collections', 'hasMore'], ['cursor']) || !Array.isArray(value.collections) || typeof value.hasMore !== 'boolean' || (value.cursor !== undefined && !isCursor(value.cursor))) throw invalidResponse()
  const collections = value.collections.map((managed) => {
    if (!isExactRecord(managed, ['collection', 'acls', 'binding'], ['pendingBinding']) || !Array.isArray(managed.acls)) throw invalidResponse()
    return { ...managed, collection: requireMediaSyncCollection(managed.collection) } as MediaSyncManagedCollection
  })
  return { collections, ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}), hasMore: value.hasMore }
}

function requireManagedMediaItem(value: unknown): ManagedMediaItem {
  const item = parseManagedMediaItem(value)
  if (!item) throw invalidResponse()
  return item
}

function parseManagedMediaItem(value: unknown): ManagedMediaItem | undefined {
  if (!isExactRecord(value, ['id', 'displayName', 'mimeType', 'sizeBytes', 'createdAt', 'retentionExempt']) || !isOpaqueId(value.id) || !isSafeText(value.displayName, 255) || !isSafeText(value.mimeType, 255) || typeof value.sizeBytes !== 'number' || !Number.isSafeInteger(value.sizeBytes) || value.sizeBytes < 0 || !isDate(value.createdAt) || typeof value.retentionExempt !== 'boolean') return undefined
  return value as ManagedMediaItem
}

function requireMediaSyncCollection(value: unknown): ManagedMediaCollection {
  if (!isExactRecord(value, ['id', 'namespace', 'name', 'revision', 'retentionDays', 'createdAt', 'updatedAt'], ['deletedAt']) || !isOpaqueId(value.id) || value.namespace !== 'line.group.media-sync' || !isSafeText(value.name, 255) || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 1 || typeof value.retentionDays !== 'number' || !Number.isSafeInteger(value.retentionDays) || value.retentionDays < 1 || value.retentionDays > 365 || !isDate(value.createdAt) || !isDate(value.updatedAt) || (value.deletedAt !== undefined && !isDate(value.deletedAt))) throw invalidResponse()
  return value as ManagedMediaCollection
}

function requireDeleteCollectionItemsResult(value: unknown): { deleted: number; alreadyRemoved: number } {
  if (!isExactRecord(value, ['deleted', 'alreadyRemoved']) || typeof value.deleted !== 'number' || !Number.isSafeInteger(value.deleted) || value.deleted < 0 || typeof value.alreadyRemoved !== 'number' || !Number.isSafeInteger(value.alreadyRemoved) || value.alreadyRemoved < 0) throw invalidResponse()
  return value as { deleted: number; alreadyRemoved: number }
}

function requireManagedContentTicketBatch(value: unknown, requestedItemIds: string[]): ManagedContentTicketBatch {
  if (!isExactRecord(value, ['tickets', 'unavailableItemIds']) || !Array.isArray(value.tickets) || !Array.isArray(value.unavailableItemIds) || value.tickets.length + value.unavailableItemIds.length > 100) throw invalidResponse()
  const requested = new Set(requestedItemIds)
  const ticketIds = new Set<string>()
  const unavailableIds = new Set<string>()
  const tickets = value.tickets.map((ticket) => parseManagedContentTicket(ticket))
  if (tickets.some((ticket) => !ticket || !requested.has(ticket.itemId) || ticketIds.has(ticket.itemId) || !ticketIds.add(ticket.itemId)) || value.unavailableItemIds.some((itemId) => !isOpaqueId(itemId) || !requested.has(itemId) || unavailableIds.has(itemId) || !unavailableIds.add(itemId)) || [...ticketIds].some((itemId) => unavailableIds.has(itemId))) throw invalidResponse()
  return { tickets: tickets as ManagedContentTicket[], unavailableItemIds: value.unavailableItemIds as string[] }
}

function parseManagedContentTicket(value: unknown): ManagedContentTicket | undefined {
  if (!isExactRecord(value, ['itemId', 'contentUrl', 'expiresAt', 'etag']) || !isOpaqueId(value.itemId) || !isContentTicketUrl(value.contentUrl) || !isFreshTicketExpiry(value.expiresAt) || !isSafeText(value.etag, 1024)) return undefined
  return value as ManagedContentTicket
}

function requireItemIds(value: string[]): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100 || value.some((itemId) => !isOpaqueId(itemId))) throw invalidRequest()
  return value
}

function requireOpaqueId(value: string): string {
  if (!isOpaqueId(value)) throw invalidRequest()
  return value
}

function requireIdempotencyKey(value: string): string {
  if (!isSafeText(value, 255)) throw invalidRequest()
  return value
}

function isOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,255}$/u.test(value)
}

function isCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && isSafeText(value, 2048)
}

function isSafeText(value: unknown, maxBytes: number): value is string {
  return typeof value === 'string' && value.length > 0 && new TextEncoder().encode(value).length <= maxBytes && !/[\p{Cc}\uD800-\uDFFF]/u.test(value)
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))
}

function isFreshTicketExpiry(value: unknown): value is string {
  if (!isDate(value)) return false
  const expiresAt = Date.parse(value)
  return expiresAt > Date.now() && expiresAt <= Date.now() + 5 * 60_000
}

function isContentTicketUrl(value: unknown) {
  if (!isSafeText(value, 4096) || !value.startsWith('/api/assets/content?')) return false
  try {
    const url = new URL(value, 'https://media-sync.invalid')
    const entries = [...url.searchParams.entries()]
    return url.origin === 'https://media-sync.invalid' && url.pathname === '/api/assets/content' && !url.hash && entries.length === 1 && entries[0]?.[0] === 'ticket' && isSafeText(entries[0]?.[1], 4096)
  } catch {
    return false
  }
}

function isExactRecord(value: unknown, requiredKeys: string[], optionalKeys: string[] = []): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  return requiredKeys.every((key) => keys.includes(key)) && keys.every((key) => requiredKeys.includes(key) || optionalKeys.includes(key))
}

function safeErrorCode(value: unknown) {
  return isSafeText(value, 255) ? value : undefined
}

function invalidRequest() {
  return new ApiError(400, 'Invalid media request.', 'invalid_request')
}

function invalidResponse() {
  return new ApiError(502, 'Invalid media response.', 'invalid_response')
}

function requireStatusPage(value: unknown, window: { from: string; until: string }): MediaSyncStatusPage {
  if (!isExactRecord(value, ['from', 'until', 'counts', 'totalReceived', 'lastPublishedAt', 'items', 'hasMore'], ['cursor']) || value.from !== window.from || value.until !== window.until || !isExactRecord(value.counts, [...syncStates]) || !Array.isArray(value.items) || value.items.length > 25 || typeof value.hasMore !== 'boolean' || (value.hasMore ? !isCursor(value.cursor) : value.cursor !== undefined) || (value.lastPublishedAt !== null && !isDate(value.lastPublishedAt))) throw invalidResponse()
  const counts = value.counts
  if (syncStates.some(state => !isNonNegativeInteger(counts[state])) || !isNonNegativeInteger(value.totalReceived) || syncStates.reduce((total, state) => total + Number(counts[state]), 0) !== value.totalReceived) throw invalidResponse()
  const seen = new Set<string>()
  for (const item of value.items) {
    if (!isExactRecord(item, ['workId', 'mediaKind', 'status', 'receivedAt', 'updatedAt', 'failure']) || !isOpaqueId(item.workId) || seen.has(item.workId) || !['image', 'video', 'audio', 'file'].includes(String(item.mediaKind)) || !syncStates.includes(item.status as SyncState) || !isDate(item.receivedAt) || !isDate(item.updatedAt) || (item.failure !== null && !['source_unavailable', 'rejected', 'needs_review', 'temporarily_unavailable'].includes(String(item.failure)))) throw invalidResponse()
    seen.add(item.workId)
  }
  return value as MediaSyncStatusPage
}
function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)
}
function validateBindingStatus(value: unknown): MediaBindingStatus {
  if (!isExactRecord(value, ['binding', 'pendingCode', 'settling', 'blockedManualCount', 'controlsEnabled']) || typeof value.controlsEnabled !== 'boolean' || !isNonNegativeInteger(value.blockedManualCount)) throw invalidResponse()
  if (!isExactRecord(value.settling, ['inFlight', 'uncertain']) || !isNonNegativeInteger(value.settling.inFlight) || !isNonNegativeInteger(value.settling.uncertain)) throw invalidResponse()
  const binding = value.binding
  if (binding !== null && (!isExactRecord(binding, ['id', 'version', 'groupDisplayName', 'boundAt', 'state']) || !isUuid(binding.id) || !isNonNegativeInteger(binding.version) || binding.version < 1 || typeof binding.groupDisplayName !== 'string' || !isDate(binding.boundAt) || !['active', 'paused', 'unbound', 'admission_revoked'].includes(String(binding.state)))) throw invalidResponse()
  const code = value.pendingCode
  if (code !== null && (!isExactRecord(code, ['id', 'expiresAt']) || !isUuid(code.id) || !isDate(code.expiresAt))) throw invalidResponse()
  return value as MediaBindingStatus
}
