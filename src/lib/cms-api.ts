import {
  createHhcWebClient,
  HhcWebApiError,
  type BulletinAccess,
  type BulletinWatermarkLookup,
  type BulletinWatermarkVersion,
  type BulletinWatermarkInvestigationInput,
  type BulletinWatermarkInvestigation,
  type BulletinWatermarkInvestigationPage,
  type BulletinWatermarkInvestigationRow,
  type BulletinIssue,
  type BulletinLocale,
  type BulletinRevision,
  type BulletinStatus,
  type BulletinTranslationTargetEdition,
  type CompleteBulletinUploadInput,
  type StatementNotificationRequest,
  type ContentItem,
  type ContentModule,
  type PublicationContentModule,
  type PageGroupManifest,
  type ContentRevision,
  type ContentStatus,
  type ContentWriteInput,
  type PageContent,
  type PageWriteInput,
  type CreatedBulletinUpload,
  type HhcWebClient,
  type PageMeta,
  type UploadTarget,
  type AssetStatus,
  type CreateImageUploadInput,
  type CompleteImageUploadInput,
  type HomePageWriteInputV2,
  type HomeBannerUploadInput,
  type HomeBannerCompleteInput,
  type ChurchUnit,
  type ChurchUnitInput,
  type Meeting,
  type MeetingDetail,
  type MeetingInput,
  type MeetingOccurrenceOverrideInput,
  type OperationsResource,
  type OperationsResourceInput,
  type OperationsStatusAction,
  type PublicMeeting,
} from '@hallelujahhomechurch/hhc-web-client'
import { recordRequestId } from '../observability'

import type { Fetcher } from './api'
import type { CampaignAudienceType, CampaignChannel } from './campaign-contract'
import { isBulletinEdition, type ContentLocale } from '../preferences/preferences'
import type { TranslationTargetLocale } from './translation-previews'

export { HhcWebApiError as CmsApiError }
export type {
  BulletinWatermarkLookup,
  BulletinWatermarkVersion,
  BulletinWatermarkInvestigationInput,
  BulletinWatermarkInvestigation,
  BulletinWatermarkInvestigationPage,
  BulletinWatermarkInvestigationRow,
  BulletinAccess,
  BulletinIssue,
  BulletinLocale,
  BulletinRevision,
  BulletinStatus,
  BulletinTranslationTargetEdition,
  CompleteBulletinUploadInput,
  ContentItem,
  ContentModule,
  PublicationContentModule,
  PageGroupManifest,
  ContentRevision,
  ContentStatus,
  ContentWriteInput,
  PageContent,
  PageWriteInput,
  CreatedBulletinUpload,
  PageMeta,
  UploadTarget,
  AssetStatus,
  CreateImageUploadInput,
  CompleteImageUploadInput,
  HomePageWriteInputV2,
  HomeBannerUploadInput,
  HomeBannerCompleteInput,
  ChurchUnit,
  ChurchUnitInput,
  Meeting,
  MeetingDetail,
  MeetingInput,
  MeetingOccurrenceOverrideInput,
  OperationsResource,
  OperationsResourceInput,
  OperationsStatusAction,
  PublicMeeting,
}

export type CampaignStatus = 'draft' | 'queued' | 'sending' | 'completed' | 'completed_with_failures' | 'failed'
export type CampaignClickBehavior = 'home' | 'url' | 'dismiss'
export type CampaignDeliverySummary = { total: number; pending: number; processing: number; submitted: number; sent: number; failed: number; suppressed: number }
export type CampaignDelivery = { recipientId: string; userId?: string; channel: CampaignChannel; locale: string; status: string; attemptCount: number; failureCode?: string; updatedAt: string }
export type CampaignDeliveryPage = { items: CampaignDelivery[]; page: number; perPage: number; total: number; summary: CampaignDeliverySummary; campaignStatus?: CampaignStatus }
export type CampaignTranslation = { subject: string; body: string; clickBehavior?: CampaignClickBehavior; actionUrl?: string }
export type Campaign = {
  id: string
  version?: number
  name: string
  source?: {kind: string; issueId?: string; notificationGeneration?: number}
  channel?: CampaignChannel
  audienceType?: CampaignAudienceType
  roleId?: string
  userIds?: string[]
  translations: Record<string, CampaignTranslation>
  status: CampaignStatus
  recipientCount: number
  createdBy: string
  createdAt: string
  updatedAt: string
  queuedAt?: string | null
  deliverySummary?: CampaignDeliverySummary
}
export type CampaignInput = {
  name: string
  channel: CampaignChannel
  audienceType: CampaignAudienceType
  roleId: string
  userIds: string[]
  translations: Record<string, CampaignTranslation>
}
export type CampaignPage = { items: Campaign[]; page: number; perPage: number; total: number }
export type CampaignSchedule = {
  id: string
  version?: number
  name: string
  channel?: CampaignChannel
  audienceType?: CampaignAudienceType
  roleId?: string
  userIds?: string[]
  scheduleType: 'once' | 'cron'
  runAt?: string | null
  cronExpression: string
  timezone: string
  translations: Record<string, CampaignTranslation>
  enabled: boolean
  nextRunAt?: string | null
  lastRunAt?: string | null
  createdBy: string
  createdAt: string
  updatedAt: string
}
export type CampaignScheduleInput = Omit<CampaignSchedule, 'id' | 'channel' | 'audienceType' | 'roleId' | 'userIds' | 'createdBy' | 'createdAt' | 'updatedAt' | 'nextRunAt' | 'lastRunAt'> & {
  channel: CampaignChannel
  audienceType: CampaignAudienceType
  roleId: string
  userIds: string[]
}

export type TranslationPreview = {
  sourceLocale: 'zh-Hant'
  targetLocale: ContentLocale
  sourceVersion: number
  translation: Record<string, string>
  retryAfterSeconds?: number
}
export type CampaignTranslationTargetLocale = 'en' | 'ja' | 'ko'

export class CmsApi {
  private readonly client: HhcWebClient
  private readonly baseUrl: string
  private readonly fetcher: typeof fetch
  private readonly getAccessToken: () => string | null

  constructor(options: {
    baseUrl: string
    fetcher?: Fetcher
    getAccessToken: () => string | null
    refreshAccessToken?: () => Promise<string | null>
  }) {
    const rawFetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await rawFetcher(input, init)
      recordRequestId(response)
      return response
    }
    const apiBaseUrl = new URL(options.baseUrl.replace(/\/$/, ''), globalThis.location?.origin ?? 'http://localhost').toString()
    const authorizedFetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      if (!request.url.startsWith(`${apiBaseUrl}/`) || !options.refreshAccessToken) return fetcher(request)

      const retryRequest = request.clone()
      const response = await fetcher(request)
      if (response.status !== 401) return response

      const token = await options.refreshAccessToken()
      if (!token) return response
      const headers = new Headers(retryRequest.headers)
      headers.set('Authorization', `Bearer ${token}`)
      return fetcher(new Request(retryRequest, { headers }))
    }
    this.baseUrl = apiBaseUrl.replace(/\/$/, '')
    this.fetcher = authorizedFetcher as typeof fetch
    this.getAccessToken = options.getAccessToken
    this.client = createHhcWebClient({
      baseUrl: options.baseUrl,
      fetcher: this.fetcher,
      getAccessToken: options.getAccessToken,
    })
  }

  listBulletinWatermarkVersions(issueId: string, signal?: AbortSignal) { return this.client.listBulletinWatermarkVersions(issueId, signal) }
  createBulletinWatermarkInvestigation(input: BulletinWatermarkInvestigationInput, files: Blob[], key: string, signal?: AbortSignal) { return this.client.createBulletinWatermarkInvestigation(input, files, key, signal) }
  getBulletinWatermarkInvestigation(id: string, signal?: AbortSignal) { return this.client.getBulletinWatermarkInvestigation(id, signal) }
  listBulletinWatermarkInvestigations(issueId: string, params: {cursor?: string; limit?: number; signal?: AbortSignal} = {}) { return this.client.listBulletinWatermarkInvestigations(issueId, params) }
  lookupBulletinWatermark(code: string, signal?: AbortSignal) { return this.client.lookupBulletinWatermark(code, signal) }
  activateBulletinMembership(version: number, key: string, signal?: AbortSignal) { return this.client.activateBulletinMembership(version, key, signal) }
  getAdminBulletinAccess(signal?: AbortSignal) { return this.client.getAdminBulletinAccess(signal) }
  setBulletinAccess(enabled: boolean, version: number, key: string, signal?: AbortSignal) { return this.client.setBulletinAccess(enabled, version, key, signal) }
  retryBulletinAccess(version: number, key: string, signal?: AbortSignal) { return this.client.retryBulletinAccess(version, key, signal) }

  listBulletins(params: { page?: number; pageSize?: number; status?: BulletinStatus; query?: string; signal?: AbortSignal } = {}) {
    return this.client.listAdminBulletins(params)
  }

  getBulletin(id: string, signal?: AbortSignal) {
    return this.client.getAdminBulletin(id, signal)
  }

  updateBulletin(id: string, version: number, issueNumber: number, issueDate: string) {
    return this.client.updateBulletin(id, version, issueNumber, issueDate)
  }

  getBulletinAssetStatus(id: string, assetId: string, signal?: AbortSignal) {
    return this.client.getBulletinAssetStatus(id, assetId, signal)
  }

  retryBulletinAssetScan(id: string, assetId: string) {
    return this.client.retryBulletinAssetScan(id, assetId)
  }

  createBulletin(issueNumber: number, issueDate: string, idempotencyKey: string) {
    return this.client.createBulletin(issueNumber, issueDate, idempotencyKey)
  }

  createBulletinUpload(
    id: string,
    input: { locale: BulletinLocale; fileName: string; mimeType: 'application/pdf'; sizeBytes: number },
    idempotencyKey: string,
    signal?: AbortSignal,
  ) {
    return this.client.createBulletinUpload(id, input, idempotencyKey, signal)
  }

  completeBulletinUpload(id: string, assetId: string, version: number, input: CompleteBulletinUploadInput, signal?: AbortSignal) {
    return this.client.completeBulletinUpload(id, assetId, version, input, signal)
  }

  updateBulletinVersion(id: string, locale: BulletinLocale, version: number, title: string, subtitle: string) {
    return this.client.updateBulletinVersion(id, locale, version, title, subtitle)
  }

  deleteBulletinVersion(id: string, locale: BulletinLocale, version: number) {
    return this.client.deleteBulletinVersion(id, locale, version)
  }

  publishBulletin(id: string, version: number, locale: BulletinLocale, options?: { notifySubscribers?: boolean }) {
    return this.client.publishBulletin(id, version, locale, { notifySubscribers: options?.notifySubscribers ?? false })
  }

  unpublishBulletin(id: string, version: number, locale: BulletinLocale) {
    return this.client.unpublishBulletin(id, version, locale)
  }

  deleteBulletin(id: string, version: number) {
    return this.client.deleteBulletin(id, version)
  }

  listBulletinRevisions(id: string) {
    return this.client.listBulletinRevisions(id)
  }

  restoreBulletinRevision(id: string, revision: number, version: number) {
    return this.client.restoreBulletinRevision(id, revision, version)
  }

  uploadFile(target: UploadTarget, file: File, signal?: AbortSignal) {
    return this.client.uploadFile(target, file, signal)
  }

  listContent(module: ContentModule, params: {
    kind?: 'general' | 'statement'
    page?: number
    pageSize?: number
    query?: string
    status?: ContentStatus
    sort?: 'updatedAt' | 'displayDate' | 'eventDate'
    direction?: 'asc' | 'desc'
    signal?: AbortSignal
  } = {}) {
    return this.client.listContent(module, params)
  }
  getContent(module: ContentModule, id: string, signal?: AbortSignal) { return this.client.getContent(module, id, signal) }
  createContent(module: Exclude<ContentModule, 'pages'>, input: ContentWriteInput, key: string) { return this.client.createContent(module, input, key) }
  updateContent(module: ContentModule, id: string, version: number, input: ContentWriteInput) { return this.client.updateContent(module, id, version, input) }
  updatePage(id: string, version: number, input: PageWriteInput) { return this.client.updatePage(id, version, input) }
  publishContent(module: PublicationContentModule, id: string, version: number, notification?: StatementNotificationRequest) { return this.client.publishContent(module, id, version, notification) }
  endStatementPopup(id: string, version: number) { return this.client.endStatementPopup(id, version) }
  listStatementNotifications(id: string) { return this.client.listStatementNotifications(id) }
  previewStatementNotification(id: string, input: StatementNotificationRequest) { return this.client.previewStatementNotification(id, input) }
  requestStatementNotification(id: string, version: number, publishedVersion: number, input: StatementNotificationRequest) { return this.client.requestStatementNotification(id, version, publishedVersion, input) }
  unpublishContent(module: PublicationContentModule, id: string, version: number) { return this.client.unpublishContent(module, id, version) }
  deleteContent(module: Exclude<ContentModule, 'pages'>, id: string, version: number) { return this.client.deleteContent(module, id, version) }
  async listContentRevisions(module: ContentModule, id: string) { return (await this.client.listContentRevisions(module, id)) ?? [] }
  restoreContentRevision(module: PublicationContentModule, id: string, revision: number, version: number) { return this.client.restoreContentRevision(module, id, revision, version) }
  createNewsCoverUpload(id: string, input: CreateImageUploadInput, key: string) { return this.client.createNewsCoverUpload(id, input, key) }
  completeNewsCoverUpload(id: string, assetId: string, version: number, input: CompleteImageUploadInput) { return this.client.completeNewsCoverUpload(id, assetId, version, input) }
  getNewsCoverStatus(id: string, assetId: string, signal?: AbortSignal) { return this.client.getNewsCoverStatus(id, assetId, signal) }
  retryNewsCoverScan(id: string, assetId: string) { return this.client.retryNewsCoverScan(id, assetId) }
  createHomeBannerUpload(id: string, input: HomeBannerUploadInput, key: string, signal?: AbortSignal) { return this.client.createHomeBannerUpload(id, input, key, signal) }
  completeHomeBannerUpload(id: string, assetId: string, version: number, input: HomeBannerCompleteInput, signal?: AbortSignal) { return this.client.completeHomeBannerUpload(id, assetId, version, input, signal) }
  getHomeBannerStatus(id: string, assetId: string, signal?: AbortSignal) { return this.client.getHomeBannerStatus(id, assetId, signal) }
  retryHomeBannerScan(id: string, assetId: string) { return this.client.retryHomeBannerScan(id, assetId) }

  listPublicMeetings(signal?: AbortSignal) { return this.client.listPublicMeetings(signal) }
  listChurchUnits(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) { return this.client.listChurchUnits(params) }
  createChurchUnit(input: ChurchUnitInput, key: string) { return this.client.createChurchUnit(input, key) }
  setChurchUnitStatus(id: string, version: number, action: OperationsStatusAction) { return this.client.setChurchUnitStatus(id, version, action) }
  listOperationsResources(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) { return this.client.listOperationsResources(params) }
  createOperationsResource(input: OperationsResourceInput, key: string) { return this.client.createOperationsResource(input, key) }
  setOperationsResourceStatus(id: string, version: number, action: OperationsStatusAction) { return this.client.setOperationsResourceStatus(id, version, action) }
  listMeetings(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) { return this.client.listMeetings(params) }
  getMeeting(id: string, signal?: AbortSignal) { return this.client.getMeeting(id, signal) }
  createMeeting(input: MeetingInput, key: string) { return this.client.createMeeting(input, key) }
  updateMeeting(id: string, version: number, input: MeetingInput) { return this.client.updateMeeting(id, version, input) }
  setMeetingStatus(id: string, version: number, action: OperationsStatusAction) { return this.client.setMeetingStatus(id, version, action) }
  putMeetingOccurrenceOverride(id: string, date: string, version: number, input: MeetingOccurrenceOverrideInput) { return this.client.putMeetingOccurrenceOverride(id, date, version, input) }
  deleteMeetingOccurrenceOverride(id: string, date: string, version: number) { return this.client.deleteMeetingOccurrenceOverride(id, date, version) }
  replaceMeetingCollectionBindings(id: string, version: number, collectionIds: string[]) { return this.client.replaceMeetingCollectionBindings(id, version, collectionIds) }

  previewContentTranslation(module: ContentModule, id: string, version: number, targetLocale: TranslationTargetLocale, replaceExisting: boolean, fields?: Record<string, string>) {
    return this.previewTranslation(`/admin/content/${module}/${encodeURIComponent(id)}/translation-previews/${targetLocale}`, version, targetLocale, replaceExisting, fields)
  }

  async previewBulletinTranslation(id: string, version: number, targetLocale: BulletinTranslationTargetEdition, replaceExisting: boolean) {
    const requestedLocale: string = targetLocale
    if (!isBulletinEdition(requestedLocale) || requestedLocale === 'zh-Hant') throw new HhcWebApiError(400, 'invalid_translation_request', 'Translation preview unavailable.')
    return this.previewTranslation(`/admin/bulletins/${encodeURIComponent(id)}/translation-previews/${targetLocale}`, version, targetLocale, replaceExisting)
  }

  previewCampaignTranslation(id: string, version: number, targetLocale: CampaignTranslationTargetLocale, replaceExisting: boolean) {
    return this.previewTranslation(`/admin/campaigns/${encodeURIComponent(id)}/translation-previews/${targetLocale}`, version, targetLocale, replaceExisting)
  }

  previewCampaignScheduleTranslation(id: string, version: number, targetLocale: CampaignTranslationTargetLocale, replaceExisting: boolean) {
    return this.previewTranslation(`/admin/campaign-schedules/${encodeURIComponent(id)}/translation-previews/${targetLocale}`, version, targetLocale, replaceExisting)
  }

  private async previewTranslation(path: string, version: number, targetLocale: TranslationTargetLocale, replaceExisting: boolean, fields?: Record<string, string>): Promise<TranslationPreview> {
    const headers = new Headers({ Accept: 'application/json', 'Content-Type': 'application/json', 'If-Match': `"${version}"` })
    const token = this.getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    const response = await this.fetcher(new Request(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sourceLocale: 'zh-Hant', replaceExisting, ...(fields ? { fields } : {}) }),
    }))
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const code = readErrorCode(payload) ?? 'translation_preview_failed'
      const error = new HhcWebApiError(response.status, code, 'Translation preview unavailable.')
      const retryAfterSeconds = Number(response.headers.get('Retry-After'))
      if (response.status === 429 && Number.isInteger(retryAfterSeconds) && retryAfterSeconds > 0) Object.assign(error, { retryAfterSeconds })
      throw error
    }
    const data = readTranslationPreview(payload)
    if (!data || data.targetLocale !== targetLocale) throw new HhcWebApiError(response.status, 'invalid_response', 'Translation preview unavailable.')
    return data
  }

  listCampaigns(page = 1, perPage = 20, query = '', signal?: AbortSignal, bulletinIssueId?: string) {
    const params = new URLSearchParams({ page: String(page), perPage: String(perPage) })
    if (query.trim()) params.set('q', query.trim())
    if (bulletinIssueId) params.set('bulletinIssueId', bulletinIssueId)
    return this.request<CampaignPage>(`/admin/campaigns?${params}`, { signal })
  }
  getCampaign(id: string) { return this.request<Campaign>(`/admin/campaigns/${id}`) }
  createCampaign(input: CampaignInput) { return this.request<Campaign>('/admin/campaigns', { method: 'POST', body: JSON.stringify(input) }) }
  updateCampaign(id: string, input: CampaignInput) { return this.request<Campaign>(`/admin/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(input) }) }
  deleteCampaign(id: string) { return this.request<void>(`/admin/campaigns/${id}`, { method: 'DELETE' }) }
  sendCampaign(id: string) { return this.request<Campaign>(`/admin/campaigns/${id}/send`, { method: 'POST' }) }
  listCampaignDeliveries(id: string, page = 1, perPage = 20) { return this.request<CampaignDeliveryPage>(`/admin/campaigns/${id}/deliveries?page=${page}&perPage=${perPage}`) }
  retryFailedCampaignDeliveries(id: string) { return this.request<Campaign>(`/admin/campaigns/${id}/retry-failed`, { method: 'POST' }) }
  listCampaignSchedules() { return this.request<CampaignSchedule[]>('/admin/campaign-schedules') }
  getCampaignSchedule(id: string) { return this.request<CampaignSchedule>(`/admin/campaign-schedules/${id}`) }
  createCampaignSchedule(input: Omit<CampaignScheduleInput, 'enabled'>) { return this.request<CampaignSchedule>('/admin/campaign-schedules', { method: 'POST', body: JSON.stringify(input) }) }
  updateCampaignSchedule(id: string, input: CampaignScheduleInput) { return this.request<CampaignSchedule>(`/admin/campaign-schedules/${id}`, { method: 'PUT', body: JSON.stringify(input) }) }
  deleteCampaignSchedule(id: string) { return this.request<void>(`/admin/campaign-schedules/${id}`, { method: 'DELETE' }) }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers)
    headers.set('Accept', 'application/json')
    if (init.body) headers.set('Content-Type', 'application/json')
    const token = this.getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    const response = await this.fetcher(new Request(`${this.baseUrl}${path}`, { ...init, headers }))
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`)
    if (response.status === 204) return undefined as T
    const payload = await response.json() as { data: T }
    return payload.data
  }
}

function readErrorCode(payload: unknown) {
  if (!payload || typeof payload !== 'object' || !('error' in payload)) return undefined
  const error = payload.error
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}

function readTranslationPreview(payload: unknown): TranslationPreview | null {
  if (!payload || typeof payload !== 'object' || !('data' in payload)) return null
  const data = payload.data
  if (!data || typeof data !== 'object') return null
  const { sourceLocale, targetLocale, sourceVersion, translation, retryAfterSeconds } = data as Record<string, unknown>
  if (sourceLocale !== 'zh-Hant' || !['zh-Hans', 'en', 'ja', 'ko'].includes(String(targetLocale)) || typeof sourceVersion !== 'number' || !translation || typeof translation !== 'object') return null
  if (Object.values(translation).some((value) => typeof value !== 'string')) return null
  if (retryAfterSeconds !== undefined && (!Number.isInteger(retryAfterSeconds) || Number(retryAfterSeconds) < 1)) return null
  return { sourceLocale, targetLocale: targetLocale as TranslationTargetLocale, sourceVersion, translation: translation as Record<string, string>, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds: Number(retryAfterSeconds) }) }
}
