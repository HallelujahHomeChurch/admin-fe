import {
  createHhcWebClient,
  HhcWebApiError,
  type BulletinIssue,
  type BulletinLocale,
  type BulletinStatus,
  type CompleteBulletinUploadInput,
  type ContentItem,
  type ContentModule,
  type ContentRevision,
  type ContentStatus,
  type ContentWriteInput,
  type CreatedBulletinUpload,
  type HhcWebClient,
  type PageMeta,
  type UploadTarget,
  type AssetStatus,
  type CreateImageUploadInput,
  type CompleteImageUploadInput,
} from '@hallelujahhomechurch/hhc-web-client'

import type { Fetcher } from './api'

export { HhcWebApiError as CmsApiError }
export type {
  BulletinIssue,
  BulletinLocale,
  BulletinStatus,
  CompleteBulletinUploadInput,
  ContentItem,
  ContentModule,
  ContentRevision,
  ContentStatus,
  ContentWriteInput,
  CreatedBulletinUpload,
  PageMeta,
  UploadTarget,
  AssetStatus,
  CreateImageUploadInput,
  CompleteImageUploadInput,
}

export class CmsApi {
  private readonly client: HhcWebClient

  constructor(options: {
    baseUrl: string
    fetcher?: Fetcher
    getAccessToken: () => string | null
    refreshAccessToken?: () => Promise<string | null>
  }) {
    const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    const apiBaseUrl = new URL(options.baseUrl.replace(/\/$/, ''), globalThis.location?.origin ?? 'http://localhost').toString()
    this.client = createHhcWebClient({
      baseUrl: options.baseUrl,
      fetcher: (async (input, init) => {
        const request = input instanceof Request ? input : new Request(input, init)
        if (!request.url.startsWith(`${apiBaseUrl}/`) || !options.refreshAccessToken) {
          return fetcher(request)
        }

        const retryRequest = request.clone()
        const response = await fetcher(request)
        if (response.status !== 401) return response

        const token = await options.refreshAccessToken()
        if (!token) return response
        const headers = new Headers(retryRequest.headers)
        headers.set('Authorization', `Bearer ${token}`)
        return fetcher(new Request(retryRequest, { headers }))
      }) as typeof fetch,
      getAccessToken: options.getAccessToken,
    })
  }

  listBulletins(params: { page?: number; pageSize?: number; status?: BulletinStatus; signal?: AbortSignal } = {}) {
    return this.client.listAdminBulletins(params)
  }

  getBulletin(id: string, signal?: AbortSignal) {
    return this.client.getAdminBulletin(id, signal)
  }

  getBulletinAssetStatus(id: string, assetId: string, signal?: AbortSignal) {
    return this.client.getBulletinAssetStatus(id, assetId, signal)
  }

  retryBulletinAssetScan(id: string, assetId: string) {
    return this.client.retryBulletinAssetScan(id, assetId)
  }

  createBulletin(issueDate: string, idempotencyKey: string) {
    return this.client.createBulletin(issueDate, idempotencyKey)
  }

  createBulletinUpload(
    id: string,
    input: { locale: BulletinLocale; fileName: string; mimeType: 'application/pdf'; sizeBytes: number },
    idempotencyKey: string,
  ) {
    return this.client.createBulletinUpload(id, input, idempotencyKey)
  }

  completeBulletinUpload(id: string, assetId: string, version: number, input: CompleteBulletinUploadInput) {
    return this.client.completeBulletinUpload(id, assetId, version, input)
  }

  publishBulletin(id: string, version: number, locale: BulletinLocale) {
    return this.client.publishBulletin(id, version, locale)
  }

  unpublishBulletin(id: string, version: number, locale: BulletinLocale) {
    return this.client.unpublishBulletin(id, version, locale)
  }

  archiveBulletin(id: string, version: number) {
    return this.client.archiveBulletin(id, version)
  }

  restoreBulletin(id: string, version: number) {
    return this.client.restoreBulletin(id, version)
  }

  uploadFile(target: UploadTarget, file: File, signal?: AbortSignal) {
    return this.client.uploadFile(target, file, signal)
  }

  listContent(module: ContentModule, params: {
    page?: number
    pageSize?: number
    query?: string
    status?: ContentStatus
    sort?: 'updatedAt' | 'displayDate' | 'sortOrder'
    direction?: 'asc' | 'desc'
    signal?: AbortSignal
  } = {}) {
    return this.client.listContent(module, params)
  }
  getContent(module: ContentModule, id: string, signal?: AbortSignal) { return this.client.getContent(module, id, signal) }
  createContent(module: ContentModule, input: ContentWriteInput, key: string) { return this.client.createContent(module, input, key) }
  updateContent(module: ContentModule, id: string, version: number, input: ContentWriteInput) { return this.client.updateContent(module, id, version, input) }
  publishContent(module: ContentModule, id: string, version: number) { return this.client.publishContent(module, id, version) }
  unpublishContent(module: ContentModule, id: string, version: number) { return this.client.unpublishContent(module, id, version) }
  archiveContent(module: ContentModule, id: string, version: number) { return this.client.archiveContent(module, id, version) }
  restoreArchivedContent(module: ContentModule, id: string, version: number) { return this.client.restoreArchivedContent(module, id, version) }
  listContentRevisions(module: ContentModule, id: string) { return this.client.listContentRevisions(module, id) }
  restoreContentRevision(module: ContentModule, id: string, revision: number, version: number) { return this.client.restoreContentRevision(module, id, revision, version) }
  createNewsCoverUpload(id: string, input: CreateImageUploadInput, key: string) { return this.client.createNewsCoverUpload(id, input, key) }
  completeNewsCoverUpload(id: string, assetId: string, version: number, input: CompleteImageUploadInput) { return this.client.completeNewsCoverUpload(id, assetId, version, input) }
  getNewsCoverStatus(id: string, assetId: string, signal?: AbortSignal) { return this.client.getNewsCoverStatus(id, assetId, signal) }
  retryNewsCoverScan(id: string, assetId: string) { return this.client.retryNewsCoverScan(id, assetId) }
}
