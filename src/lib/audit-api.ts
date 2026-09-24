import { recordRequestId } from '../observability'

import type { Fetcher } from './api'

export type AuditEvent = {
  schemaVersion: 1
  eventId: string
  occurredAt: string
  requestId: string
  traceId?: string
  sourceService: string
  actorType: 'user' | 'service' | 'anonymous'
  actorId: string
  action: string
  category: string
  resourceOwnerService: string
  resourceType: string
  resourceId: string
  outcome: 'success' | 'failure' | 'denied'
  severity: 'info' | 'warning' | 'critical'
  metadataClassification: 'internal' | 'sensitive'
  retentionClass: string
  metadata: Record<string, unknown>
  actorDisplayName?: string
  actorAvailable?: boolean
}

export type AuditEventPage = { events: AuditEvent[]; nextCursor?: string }

export type AuditEventQuery = {
  from: string
  to: string
  actorId?: string
  action?: string
  outcome?: AuditEvent['outcome']
  resourceType?: string
  resourceId?: string
  sourceService?: string
  q?: string
  cursor?: string
  limit?: number
  sort?: 'time' | 'action' | 'actor' | 'resource' | 'outcome' | 'source'
  direction?: 'asc' | 'desc'
  signal?: AbortSignal
}

export class AuditApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(status: number, code?: string) {
    super(code ?? `Audit request failed (${status})`)
    this.name = 'AuditApiError'
    this.status = status
    this.code = code
  }
}

export class AuditApi {
  private readonly baseUrl: string
  private readonly fetcher: Fetcher
  private readonly getAccessToken: () => string | null | Promise<string | null>
  private readonly refreshAfterUnauthorized?: (rejectedToken: string) => Promise<string | null>

  constructor(options: {
    baseUrl?: string
    fetcher?: Fetcher
    getAccessToken: () => string | null | Promise<string | null>
    refreshAfterUnauthorized?: (rejectedToken: string) => Promise<string | null>
  }) {
    this.baseUrl = new URL(options.baseUrl || '/', globalThis.location?.origin ?? 'http://localhost').origin
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.getAccessToken = options.getAccessToken
    this.refreshAfterUnauthorized = options.refreshAfterUnauthorized
  }

  listEvents(query: AuditEventQuery) {
    const { signal, ...values } = query
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({ ...values, limit: values.limit ?? 50 })) {
      if (value !== undefined && value !== '') params.set(key, String(value))
    }
    return this.request<AuditEventPage>(`/api/admin/audit/events?${params}`, signal)
  }

  getEvent(eventId: string, signal?: AbortSignal) {
    return this.request<AuditEvent>(`/api/admin/audit/events/${encodeURIComponent(eventId)}`, signal)
  }

  private async request<T>(path: string, signal?: AbortSignal): Promise<T> {
    const token = await this.getAccessToken()
    const makeRequest = (accessToken: string | null) => new Request(new URL(path, this.baseUrl), {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      signal,
    })
    let response = await this.fetcher(makeRequest(token))
    recordRequestId(response)
    if (response.status === 401 && token && this.refreshAfterUnauthorized) {
      const refreshed = await this.refreshAfterUnauthorized(token)
      if (refreshed) {
        response = await this.fetcher(makeRequest(refreshed))
        recordRequestId(response)
      }
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string }
      throw new AuditApiError(response.status, body.error)
    }
    return response.json() as Promise<T>
  }
}

export class MockAuditApi {
  listEvents(): Promise<AuditEventPage> { return Promise.resolve({ events: [] }) }
  getEvent(): Promise<AuditEvent> { return Promise.reject(new AuditApiError(404, 'not_found')) }
}
