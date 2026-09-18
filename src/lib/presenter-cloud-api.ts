import { recordRequestId } from '../observability'

import { ApiError, type Fetcher } from './api'

export type PresenterCloudQuota = {
  activeBytes: number
  trashBytes: number
  protectedBytes: number
  usedBytes: number
  quotaBytes: number
  overrideBytes: number | null
}

export class PresenterCloudApi {
  private readonly baseUrl: string
  private readonly fetcher: Fetcher
  private readonly getAccessToken: () => string | null
  private readonly refreshAccessToken: (rejectedToken: string) => Promise<string | null>

  constructor(options: {
    baseUrl: string
    fetcher?: Fetcher
    getAccessToken: () => string | null
    refreshAccessToken: (rejectedToken: string) => Promise<string | null>
  }) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '')
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.getAccessToken = options.getAccessToken
    this.refreshAccessToken = options.refreshAccessToken
  }

  getUserQuota(userId: string, signal?: AbortSignal) {
    return this.request(userId, { signal })
  }

  setUserQuota(userId: string, quotaBytes: number | null) {
    if (quotaBytes !== null && (!Number.isSafeInteger(quotaBytes) || quotaBytes <= 0)) throw invalidResponse()
    return this.request(userId, { method: 'PATCH', body: JSON.stringify({ quotaBytes }) })
  }

  private async request(userId: string, options: { method?: string; body?: string; signal?: AbortSignal } = {}): Promise<PresenterCloudQuota> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(userId)) throw invalidResponse()
    let token = this.getAccessToken()
    if (!token) throw new ApiError(401, 'Authentication required', 'AST_UNAUTHORIZED')
    let response = await this.send(userId, token, options)
    recordRequestId(response)
    if (response.status === 401) {
      token = await this.refreshAccessToken(token)
      if (token) {
        response = await this.send(userId, token, options)
        recordRequestId(response)
      }
    }
    if (!response.ok) throw await responseError(response)
    return parsePresenterCloudQuota(await response.json())
  }

  private send(userId: string, token: string, options: { method?: string; body?: string; signal?: AbortSignal }) {
    return this.fetcher(`${this.baseUrl}/api/assets/admin/presenter-cloud/users/${encodeURIComponent(userId)}/quota`, {
      method: options.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
      ...(options.body ? { body: options.body } : {}),
      signal: options.signal,
    })
  }
}

export function parsePresenterCloudQuota(value: unknown): PresenterCloudQuota {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidResponse()
  const record = value as Record<string, unknown>
  const keys = ['activeBytes', 'trashBytes', 'protectedBytes', 'usedBytes', 'quotaBytes', 'overrideBytes']
  if (Object.keys(record).some((key) => !keys.includes(key)) || keys.some((key) => !(key in record))) throw invalidResponse()
  for (const key of keys.slice(0, 5)) {
    const number = record[key]
    if (!Number.isSafeInteger(number) || (number as number) < 0) throw invalidResponse()
  }
  if ((record.quotaBytes as number) <= 0 || (record.overrideBytes !== null && (!Number.isSafeInteger(record.overrideBytes) || (record.overrideBytes as number) <= 0))) throw invalidResponse()
  return record as PresenterCloudQuota
}

async function responseError(response: Response) {
  const payload = await response.json().catch(() => undefined) as { error?: { code?: unknown; message?: unknown; data?: unknown } } | undefined
  const error = payload?.error
  return new ApiError(response.status, typeof error?.message === 'string' ? error.message : response.statusText, typeof error?.code === 'string' ? error.code : undefined, error?.data)
}

function invalidResponse() {
  return new ApiError(502, 'Invalid Presenter cloud response.', 'invalid_response')
}
