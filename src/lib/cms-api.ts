import {
  createHhcWebClient,
  HhcWebApiError,
  type BulletinWatermarkLookup,
  type RecordingWatermarkLookupInput,
  type BulletinWatermarkVersion,
  type BulletinWatermarkInvestigationInput,
  type BulletinWatermarkInvestigation,
  type BulletinWatermarkInvestigationPage,
  type BulletinWatermarkInvestigationRow,
  type BulletinIssue,
  type BulletinPublishOptions,
  type BulletinPublicationUpdateInput,
  type BulletinEdition,
  type BulletinLocale,
  type BulletinSeries,
  type BulletinRevision,
  type BulletinStatus,
  type BulletinTranslationTargetEdition,
  type CompleteBulletinUploadInput,
  type CreateBulletinUploadInput,
  type CustomNotificationSubmission,
  type BulletinNotificationPreview,
  type BulletinNotificationSubmission,
  type StatementNotificationRequest,
  type ContentItem,
  type OperationProgress,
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
  type MemberRecording,
  type AdminRecording as ClientAdminRecording,
  type RecordingProcessingProgress,
  type RecordingAnalyticsQuery,
  type RecordingCoverList,
  type RecordingCoverSelection,
  type RecordingCoverSelectionResult,
  type RecordingSourceInput,
  type RecordingSource,
  type RecordingSourceStatus,
  type RecordingPackageStatus,
  type PageMeta,
  type UploadTarget,
  type AssetStatus,
  type CreateImageUploadInput,
  type CompleteImageUploadInput,
  type HomePageWriteInputV2,
  type HomeBannerUploadInput,
  type HomeBannerCompleteInput,
} from '@hallelujahhomechurch/hhc-web-client'

export type {RecordingWatermarkLookup, RecordingWatermarkLookupInput, RecordingRetentionPolicy, RecordingRetentionPreview, UpdateRecordingRetentionInput} from '@hallelujahhomechurch/hhc-web-client'
export type {LiveCoverSettings,LiveCoverScope,LiveCoverSelection,RecordingCoverUpload} from '@hallelujahhomechurch/hhc-web-client'
import { recordRequestId } from '../observability'

import type { Fetcher } from './api'
import type { CampaignAudienceType, CampaignChannel } from './campaign-contract'
import type { ContentLocale } from '../preferences/preferences'
import type { TranslationTargetLocale } from './translation-previews'
import type { StatementDocument } from '../pages/content/statement-document'

export { HhcWebApiError as CmsApiError }
export type {
  BulletinWatermarkLookup,
  BulletinWatermarkVersion,
  BulletinWatermarkInvestigationInput,
  BulletinWatermarkInvestigation,
  BulletinWatermarkInvestigationPage,
  BulletinWatermarkInvestigationRow,
  BulletinIssue,
  BulletinEdition,
  BulletinLocale,
  BulletinSeries,
  BulletinRevision,
  BulletinStatus,
  BulletinTranslationTargetEdition,
  CompleteBulletinUploadInput,
  CreateBulletinUploadInput,
  CustomNotificationSubmission,
  BulletinNotificationPreview,
  BulletinNotificationSubmission,
  ContentItem,
  OperationProgress,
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
  MemberRecording,
  RecordingProcessingProgress,
  RecordingCoverList,
  RecordingCoverSelection,
  RecordingCoverSelectionResult,
  RecordingSource,
  RecordingSourceInput,
  RecordingSourceStatus,
  RecordingPackageStatus,
}

export type AdminRecording = ClientAdminRecording & { permanentRetention?: boolean }

export type CampaignStatus = 'draft' | 'queued' | 'sending' | 'completed' | 'completed_with_failures' | 'failed' | 'cancelled'
export type CampaignClickBehavior = 'home' | 'url' | 'dismiss'
export type CampaignDeliverySummary = { total: number; pending: number; processing: number; submitted: number; sent: number; failed: number; retryableFailed: number; suppressed: number }
export type CampaignDelivery = { recipientId: string; userId?: string; displayName?: string; accountAvailable?: boolean; channel: CampaignChannel; locale: string; status: string; attemptCount: number; generationAttemptCount: number; attemptCountKnown: boolean; failureCode?: string; updatedAt: string }
export type CampaignDeliveryPage = { items: CampaignDelivery[]; page: number; perPage: number; total: number; summary: CampaignDeliverySummary; campaignStatus?: CampaignStatus }
export type CampaignTranslation = { subject: string; body: string; clickBehavior?: CampaignClickBehavior; actionUrl?: string }
export type Campaign = {
  id: string
  version?: number
  name: string
  source?: { kind: 'bulletin'; issueId: string; notificationGeneration: number }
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
export type NotificationSummary = { key: string; primaryCampaignId: string; name: string; channels: Array<{ campaignId: string; channel: CampaignChannel; status: CampaignStatus; deliverySummary: CampaignDeliverySummary }>; status: CampaignStatus | 'partial_failure'; deliverySummary: CampaignDeliverySummary; updatedAt: string }
export type NotificationSummaryPage = { items: NotificationSummary[]; page: number; perPage: number; total: number }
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
  bodyJson?: StatementDocument
  sourceHash?: string
  retryAfterSeconds?: number
}
export type CampaignTranslationTargetLocale = 'en' | 'ja' | 'ko'

export class CmsApi {
  readonly legal: Pick<HhcWebClient, 'getLegalDraft' | 'saveLegalDraft' | 'publishLegalDraft' | 'getPublicPage'>
  private readonly client: HhcWebClient
  private readonly baseUrl: string
  private readonly fetcher: typeof fetch
  private readonly getAccessToken: () => string | null

  get onlineBulletins() { return this.client }

  constructor(options: {
    baseUrl: string
    fetcher?: Fetcher
    getAccessToken: () => string | null
    refreshAccessToken?: (rejectedToken: string) => Promise<string | null>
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

      const rejectedToken = request.headers.get('Authorization')?.replace(/^Bearer\s+/u, '')
      if (!rejectedToken) return response
      const token = await options.refreshAccessToken(rejectedToken)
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
    this.legal = {getLegalDraft: this.client.getLegalDraft, saveLegalDraft: this.client.saveLegalDraft, publishLegalDraft: this.client.publishLegalDraft, getPublicPage: this.client.getPublicPage}
  }

  async broadcastChatSetting(room: string | null, signal: AbortSignal, enabled?: boolean) {
    const path = room === null ? '/admin/broadcast-defaults/chat' : `/admin/broadcasts/${encodeURIComponent(room)}/chat`
    const result = await this.request<{enabled: boolean}>(path, {
      signal, cache: 'no-store', redirect: 'error',
      ...(enabled === undefined ? {} : {method: 'PUT', body: JSON.stringify({enabled})}),
    })
    if (typeof result?.enabled !== 'boolean') throw new Error('Invalid chat setting')
    return result.enabled
  }

  broadcastChatEvents(room: string, cursor: string, signal: AbortSignal) {
    const headers = new Headers({Accept: 'text/event-stream'})
    const token = this.getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (cursor) headers.set('Last-Event-ID', cursor)
    return this.fetcher(new Request(`${this.baseUrl}/admin/broadcasts/${encodeURIComponent(room)}/chat/events`, {
      headers, signal, cache: 'no-store', redirect: 'error',
    }))
  }

  postBroadcastChat(room: string, text: string, clientMessageId: string, signal: AbortSignal) {
    return this.request<unknown>(`/admin/broadcasts/${encodeURIComponent(room)}/chat/messages`, {
      method: 'POST', body: JSON.stringify({text, clientMessageId}), signal, cache: 'no-store', redirect: 'error',
    })
  }

  listBulletinWatermarkVersions(issueId: string, signal?: AbortSignal) { return this.client.listBulletinWatermarkVersions(issueId, signal) }
  listBulletinLearningRules(cursor?:string,signal?:AbortSignal) {return this.client.listBulletinLearningRules(cursor,signal)}
  getBulletinLearningRule(signature:string,signal?:AbortSignal) {return this.client.getBulletinLearningRule(signature,signal)}
  setBulletinLearningRuleEnabled(signature:string,version:number,enabled:boolean,signal?:AbortSignal) {return this.client.setBulletinLearningRuleEnabled(signature,version,enabled,signal)}
  listRecordings(signal?: AbortSignal, origin?: 'upload'|'live') { return this.client.listAdminRecordings(signal, origin) }
  getRecordingRetentionPolicy(signal?:AbortSignal) {return this.client.getRecordingRetentionPolicy(signal)}
  previewRecordingRetentionPolicy(days:number,signal?:AbortSignal) {return this.client.previewRecordingRetentionPolicy(days,signal)}
  updateRecordingRetentionPolicy(input:import('@hallelujahhomechurch/hhc-web-client').UpdateRecordingRetentionInput,key:string,signal?:AbortSignal) {return this.client.updateRecordingRetentionPolicy(input,key,signal)}
  lookupRecordingWatermark(input: RecordingWatermarkLookupInput, signal?: AbortSignal) { return this.client.lookupRecordingWatermark(input, signal) }
  uploadBroadcastCover(id:string,blob:Blob,key:string,signal?:AbortSignal) {return this.client.uploadBroadcastCover(id,blob,key,signal)}
  getBroadcastCoverUpload(id:string,uploadId:string,signal?:AbortSignal) {return this.client.getBroadcastCoverUpload(id,uploadId,signal)}
  getBroadcastCoverContent(id:string,uploadId?:string,signal?:AbortSignal) {return this.client.getBroadcastCoverContent(id,uploadId,signal)}
  getBroadcastCapabilities(signal?:AbortSignal) {return this.client.getBroadcastCapabilities(signal)}
  listBroadcasts(options:Parameters<HhcWebClient['listBroadcasts']>[0]={}) {return this.client.listBroadcasts(options)}
  getAdminRecordingMetrics(id:string,signal?:AbortSignal) {return this.client.getAdminRecordingMetrics(id,signal)}
  listAdminRecordingAnalytics(query: RecordingAnalyticsQuery, signal?: AbortSignal) {
    return this.client.listAdminRecordingAnalytics(query, signal)
  }
  listRecordingModeration(id:string,options:Parameters<HhcWebClient['listRecordingModeration']>[1]={}) {return this.client.listRecordingModeration(id,options)}
  moderateRecordingComments(id:string,input:Parameters<HhcWebClient['moderateRecordingComments']>[1],signal?:AbortSignal) {return this.client.moderateRecordingComments(id,input,signal)}
  assignStudioSource(id:string,input:Parameters<HhcWebClient['assignStudioSource']>[1],signal?:AbortSignal) {return this.client.assignStudioSource(id,input,signal)}
  listStudioSources(signal?:AbortSignal) {return this.client.listStudioSources(signal)}
  createStudioSource(input:Parameters<HhcWebClient['createStudioSource']>[0],signal?:AbortSignal) {return this.client.createStudioSource(input,signal)}
  renameStudioSource(id:string,input:Parameters<HhcWebClient['renameStudioSource']>[1],signal?:AbortSignal) {return this.client.renameStudioSource(id,input,signal)}
  deleteStudioSource(id:string,input:Parameters<HhcWebClient['deleteStudioSource']>[1],signal?:AbortSignal) {return this.client.deleteStudioSource(id,input,signal)}
  revealStudioSourceKey(id:string,signal?:AbortSignal) {return this.client.revealStudioSourceKey(id,signal)}
  setStudioSourceKey(id:string,input:Parameters<HhcWebClient['setStudioSourceKey']>[1],signal?:AbortSignal) {return this.client.setStudioSourceKey(id,input,signal)}
  ensureDirectBroadcast(id:string,input:Parameters<HhcWebClient['ensureDirectBroadcast']>[1],signal?:AbortSignal) {return this.client.ensureDirectBroadcast(id,input,signal)}
  prepareStudioSource(id:string,input:Parameters<HhcWebClient['prepareStudioSource']>[1],signal?:AbortSignal) {return this.client.prepareStudioSource(id,input,signal)}
  getStudioBroadcast(id:string,signal?:AbortSignal) {return this.client.getStudioBroadcast(id,signal)}
  createStudioSchedule(input:Parameters<HhcWebClient['createStudioSchedule']>[0],signal?:AbortSignal) {return this.client.createStudioSchedule(input,signal)}
  getBroadcastSource(signal?:AbortSignal) {return this.client.getBroadcastSource(signal)}
  setBroadcastSourceStreamKey(input:Parameters<HhcWebClient['setBroadcastSourceStreamKey']>[0],signal?:AbortSignal) {return this.client.setBroadcastSourceStreamKey(input,signal)}
  setBroadcastSourceTarget(input:Parameters<HhcWebClient['setBroadcastSourceTarget']>[0],signal?:AbortSignal) {return this.client.setBroadcastSourceTarget(input,signal)}
  getBroadcastStreamKey(id:string,signal?:AbortSignal) {return this.client.getBroadcastStreamKey(id,signal)}
  setBroadcastStreamKey(id:string,input:Parameters<HhcWebClient['setBroadcastStreamKey']>[1],signal?:AbortSignal) {return this.client.setBroadcastStreamKey(id,input,signal)}
  getBroadcast(id:string,signal?:AbortSignal) {return this.client.getBroadcast(id,signal)}
  createBroadcast(input:Parameters<HhcWebClient['createBroadcast']>[0],signal?:AbortSignal) {return this.client.createBroadcast(input,signal)}
  updateBroadcast(id:string,input:Parameters<HhcWebClient['updateBroadcast']>[1],signal?:AbortSignal) {return this.client.updateBroadcast(id,input,signal)}
  announceBroadcast(id:string,input:Parameters<HhcWebClient['announceBroadcast']>[1],signal?:AbortSignal) {return this.client.announceBroadcast(id,input,signal)}
  cancelBroadcast(id:string,input:Parameters<HhcWebClient['cancelBroadcast']>[1],signal?:AbortSignal) {return this.client.cancelBroadcast(id,input,signal)}
  bindBroadcast(id:string,input:Parameters<HhcWebClient['bindBroadcast']>[1],signal?:AbortSignal) {return this.client.bindBroadcast(id,input,signal)}
  startBroadcast(id:string,input:Parameters<HhcWebClient['startBroadcast']>[1],signal?:AbortSignal) {return this.client.startBroadcast(id,input,signal)}
  endBroadcast(id:string,input:Parameters<HhcWebClient['endBroadcast']>[1],signal?:AbortSignal) {return this.client.endBroadcast(id,input,signal)}
  emergencyCloseBroadcast(id:string,input:Parameters<HhcWebClient['emergencyCloseBroadcast']>[1],signal?:AbortSignal) {return this.client.emergencyCloseBroadcast(id,input,signal)}
  getBroadcastPreviewAccess(id:string,input:Parameters<HhcWebClient['getBroadcastPreviewAccess']>[1],signal?:AbortSignal) {return this.client.getBroadcastPreviewAccess(id,input,signal)}
  cancelBroadcastCommand(id:string,commandId:string,input:Parameters<HhcWebClient['cancelBroadcastCommand']>[2],signal?:AbortSignal) {return this.client.cancelBroadcastCommand(id,commandId,input,signal)}
  listRecordingCovers(id:string,signal?:AbortSignal) {return this.client.listRecordingCovers(id,signal)}
  getLiveCoverSettings(scope:import('@hallelujahhomechurch/hhc-web-client').LiveCoverScope,signal?:AbortSignal) {return this.client.getLiveCoverSettings(scope,signal)}
  setLiveCoverSettings(scope:import('@hallelujahhomechurch/hhc-web-client').LiveCoverScope,revision:number,selection:import('@hallelujahhomechurch/hhc-web-client').LiveCoverSelection,key:string,signal?:AbortSignal) {return this.client.setLiveCoverSettings(scope,revision,selection,key,signal)}
  uploadLiveCover(scope:import('@hallelujahhomechurch/hhc-web-client').LiveCoverScope,blob:Blob,key:string,signal?:AbortSignal) {return this.client.uploadLiveCover(scope,blob,key,signal)}
  getLiveCoverUpload(scope:import('@hallelujahhomechurch/hhc-web-client').LiveCoverScope,uploadId:string,signal?:AbortSignal) {return this.client.getLiveCoverUpload(scope,uploadId,signal)}
  getLiveCoverContent(scope:import('@hallelujahhomechurch/hhc-web-client').LiveCoverScope,uploadId?:string,signal?:AbortSignal) {return this.client.getLiveCoverContent(scope,uploadId,signal)}
  uploadRecordingCover(id:string,blob:Blob,key:string,signal?:AbortSignal) {return this.client.uploadRecordingCover(id,blob,key,signal)}
  setRecordingCover(id:string,version:number,selection:RecordingCoverSelection,key:string,signal?:AbortSignal) {return this.client.setRecordingCover(id,version,selection,key,signal)}
  getRecordingCoverContent(id:string,coverId:string,signal?:AbortSignal) {return this.client.getRecordingCoverContent(id,coverId,signal)}
  closeRecordingLive(id:string,captureId:string,key:string,signal?:AbortSignal) {return this.client.closeRecordingLive(id,captureId,key,signal)}
  cancelRecordingAutoPublish(id:string,captureId:string,key:string,signal?:AbortSignal) {return this.client.cancelRecordingAutoPublish(id,captureId,key,signal)}
  getRecording(id: string, signal?: AbortSignal) { return this.client.getAdminRecording(id, signal) }
  createRecording(title: string, key: string) { return this.client.createAdminRecording(title, key) }
  async setRecordingPermanentRetention(id: string, version: number, permanentRetention: boolean) {
    const value = await this.request<AdminRecording>(`/admin/recordings/${encodeURIComponent(id)}`, {
      method: 'PATCH', headers: {'If-Match': `"${version}"`}, body: JSON.stringify({permanentRetention}),
      cache: 'no-store', redirect: 'error',
    })
    if (value?.id !== id || value.permanentRetention !== permanentRetention) {
      throw new Error('Recording retention change was not acknowledged')
    }
    return value
  }
  updateRecordingTitle(id: string, version: number, title: string, description?:string) { return this.client.updateAdminRecordingTitle(id, version, title, description) }
  setRecordingExposure(id: string, version: number, featured: boolean, hidden: boolean) { return this.client.setAdminRecordingExposure(id, version, featured, hidden) }
  publishRecording(id: string, version: number) { return this.client.publishAdminRecording(id, version) }
  unpublishRecording(id: string, version: number) { return this.client.unpublishAdminRecording(id, version) }
  deleteRecording(id: string, version: number) { return this.request<void>(`/admin/recordings/${encodeURIComponent(id)}`, {method:'DELETE',headers:{'If-Match':`"${version}"`}}) }
  createRecordingSource(id: string, input: RecordingSourceInput, key: string, signal?: AbortSignal) { return this.client.createAdminRecordingSource(id, input, key, signal) }
  getRecordingSource(id: string, sourceID: string, options: {cursor?: number; limit?: number; signal?: AbortSignal} = {}) { return this.client.getAdminRecordingSource(id, sourceID, options) }
  signRecordingSource(id: string, sourceID: string, numbers: number[], signal?: AbortSignal) { return this.client.signAdminRecordingSource(id, sourceID, numbers, signal) }
  completeRecordingSource(id: string, sourceID: string, signal?: AbortSignal) { return this.client.completeAdminRecordingSource(id, sourceID, signal) }
  retryRecordingSource(id: string, sourceID: string, signal?: AbortSignal) { return this.client.retryAdminRecordingSource(id, sourceID, signal) }
  getRecordingPackage(id: string, packageID: string, signal?: AbortSignal) { return this.client.getAdminRecordingPackage(id, packageID, signal) }
  createBulletinWatermarkInvestigation(input: BulletinWatermarkInvestigationInput, files: Blob[], key: string, signal?: AbortSignal) { return this.client.createBulletinWatermarkInvestigation(input, files, key, signal) }
  getBulletinWatermarkInvestigation(id: string, signal?: AbortSignal) { return this.client.getBulletinWatermarkInvestigation(id, signal) }
  listBulletinWatermarkInvestigations(params: {cursor?: string; limit?: number; sort?: 'submitted' | 'requested' | 'actual' | 'status' | 'operator' | 'account' | 'issued'; direction?: 'asc' | 'desc'; signal?: AbortSignal} = {}) { return this.client.listAllBulletinWatermarkInvestigations(params as never) }
  lookupBulletinWatermark(code: string, signal?: AbortSignal) { return this.client.lookupBulletinWatermark(code, signal) }

  listBulletins(params: { page?: number; pageSize?: number; status?: BulletinStatus; query?: string; sort?: 'issueNumber' | 'date' | 'title' | 'languages' | 'status' | 'updated'; direction?: 'asc' | 'desc'; signal?: AbortSignal } = {}) {
    return this.client.listAdminBulletins(params)
  }

  getBulletin(id: string, signal?: AbortSignal) {
    return this.client.getAdminBulletin(id, signal)
  }

  updateBulletinPublication(id: string, version: number, input: BulletinPublicationUpdateInput, key: string, signal?: AbortSignal) {
    return this.client.updateBulletinPublication(id, version, input, key, signal)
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
    input: CreateBulletinUploadInput,
    idempotencyKey: string,
    signal?: AbortSignal,
  ) {
    return this.client.createBulletinUpload(id, input, idempotencyKey, signal)
  }

  completeBulletinUpload(id: string, assetId: string, version: number, input: CompleteBulletinUploadInput, signal?: AbortSignal) {
    return this.client.completeBulletinUpload(id, assetId, version, input, signal)
  }

  updateBulletinVersion(id: string, edition: BulletinEdition, version: number, title: string, subtitle: string) {
    return this.client.updateBulletinVersion(id, edition, version, title, subtitle)
  }

  deleteBulletinVersion(id: string, edition: BulletinEdition, version: number) {
    return this.client.deleteBulletinVersion(id, edition, version)
  }

  publishBulletin(id: string, version: number, edition: BulletinEdition, options:BulletinPublishOptions={notifySubscribers:false}) {
    return this.client.publishBulletin(id, version, edition, options)
  }

  unpublishBulletin(id: string, version: number, edition: BulletinEdition, options?:{unpublishOnline:true;onlineVersion:number}) {
    return this.client.unpublishBulletin(id, version, edition,options)
  }

  previewBulletinNotification(id: string, series: BulletinSeries, signal?: AbortSignal) { return this.client.previewBulletinNotification(id, series, signal) }
  submitBulletinNotification(id: string, series: BulletinSeries, key: string, signal?: AbortSignal) { return this.client.submitBulletinNotification(id, series, key, signal) }
  submitCustomNotifications(input: CustomNotificationSubmission, key: string, signal?: AbortSignal) { return this.client.submitCustomNotifications(input, key, signal) }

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
    sort?: 'updatedAt' | 'displayDate' | 'eventDate' | 'title' | 'languages' | 'status' | 'youtubeVideoId' | 'homeEligible'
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
  unpublishContent(module: PublicationContentModule, id: string, version: number) { return this.client.unpublishContent(module, id, version) }
  deleteContent(module: Exclude<ContentModule, 'pages'>, id: string, version: number) { return this.client.deleteContent(module, id, version) }
  async listContentRevisions(module: ContentModule, id: string) { return (await this.client.listContentRevisions(module, id)) ?? [] }
  restoreContentRevision(module: PublicationContentModule, id: string, revision: number, version: number) { return this.client.restoreContentRevision(module, id, revision, version) }
  createNewsCoverUpload(id: string, input: CreateImageUploadInput, key: string) { return this.client.createNewsCoverUpload(id, input, key) }
  completeNewsCoverUpload(id: string, assetId: string, version: number, input: CompleteImageUploadInput) { return this.client.completeNewsCoverUpload(id, assetId, version, input) }
  getNewsCoverStatus(id: string, assetId: string, signal?: AbortSignal) { return this.client.getNewsCoverStatus(id, assetId, signal) }
  retryNewsCoverScan(id: string, assetId: string) { return this.client.retryNewsCoverScan(id, assetId) }
  previewStatementInlineImage(id: string, assetId: string, signal?: AbortSignal) { return this.client.previewStatementInlineImage(id, assetId, signal) }
  createHomeBannerUpload(id: string, input: HomeBannerUploadInput, key: string, signal?: AbortSignal) { return this.client.createHomeBannerUpload(id, input, key, signal) }
  completeHomeBannerUpload(id: string, assetId: string, version: number, input: HomeBannerCompleteInput, signal?: AbortSignal) { return this.client.completeHomeBannerUpload(id, assetId, version, input, signal) }
  getHomeBannerStatus(id: string, assetId: string, signal?: AbortSignal) { return this.client.getHomeBannerStatus(id, assetId, signal) }
  retryHomeBannerScan(id: string, assetId: string) { return this.client.retryHomeBannerScan(id, assetId) }

  previewContentTranslation(module: ContentModule, id: string, version: number, targetLocale: TranslationTargetLocale, replaceExisting: boolean, fields?: Record<string, string>) {
    return this.previewTranslation(`/admin/content/${module}/${encodeURIComponent(id)}/translation-previews/${targetLocale}`, version, targetLocale, replaceExisting, fields)
  }

  async previewBulletinTranslation(id: string, version: number, targetLocale: BulletinTranslationTargetEdition, replaceExisting: boolean) {
    const requestedLocale: string = targetLocale
    if (requestedLocale !== 'zh-Hans' && requestedLocale !== 'en') throw new HhcWebApiError(400, 'invalid_translation_request', 'Translation preview unavailable.')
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

  listCampaigns(page = 1, perPage = 20, query = '', signal?: AbortSignal, bulletinIssueId?: string, sort?: string, direction?: 'asc' | 'desc') {
    const params = new URLSearchParams({ page: String(page), perPage: String(perPage) })
    if (query.trim()) params.set('q', query.trim())
    if (bulletinIssueId) params.set('bulletinIssueId', bulletinIssueId)
    if (sort) params.set('sort', sort)
    if (direction) params.set('direction', direction)
    return this.request<CampaignPage>(`/admin/campaigns?${params}`, { signal })
  }
  listNotificationSummaries(page = 1, perPage = 20, query = '', signal?: AbortSignal, sort?: string, direction?: 'asc' | 'desc') {
    const params = new URLSearchParams({ page: String(page), perPage: String(perPage) })
    if (query.trim()) params.set('q', query.trim())
    if (sort) params.set('sort', sort)
    if (direction) params.set('direction', direction)
    return this.request<NotificationSummaryPage>(`/admin/notification-summaries?${params}`, { signal })
  }
  getCampaign(id: string) { return this.request<Campaign>(`/admin/campaigns/${id}`) }
  createCampaign(input: CampaignInput) { return this.request<Campaign>('/admin/campaigns', { method: 'POST', body: JSON.stringify(input) }) }
  updateCampaign(id: string, input: CampaignInput) { return this.request<Campaign>(`/admin/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(input) }) }
  deleteCampaign(id: string) { return this.request<void>(`/admin/campaigns/${id}`, { method: 'DELETE' }) }
  sendCampaign(id: string) { return this.request<Campaign>(`/admin/campaigns/${id}/send`, { method: 'POST' }) }
  listCampaignDeliveries(id: string, page = 1, perPage = 20, sort?: string, direction?: 'asc' | 'desc') { const params = new URLSearchParams({ page: String(page), perPage: String(perPage) }); if (sort) params.set('sort', sort); if (direction) params.set('direction', direction); return this.request<CampaignDeliveryPage>(`/admin/campaigns/${id}/deliveries?${params}`) }
  retryFailedCampaignDeliveries(id: string) { return this.request<Campaign>(`/admin/campaigns/${id}/retry-failed`, { method: 'POST' }) }
  listCampaignSchedules() { return this.request<CampaignSchedule[]>('/admin/campaign-schedules') }
  getCampaignSchedule(id: string) { return this.request<CampaignSchedule>(`/admin/campaign-schedules/${id}`) }
  createCampaignSchedule(input: Omit<CampaignScheduleInput, 'enabled'>) { return this.request<CampaignSchedule>('/admin/campaign-schedules', { method: 'POST', body: JSON.stringify(input) }) }
  updateCampaignSchedule(id: string, input: CampaignScheduleInput) { return this.request<CampaignSchedule>(`/admin/campaign-schedules/${id}`, { method: 'PUT', body: JSON.stringify(input) }) }
  deleteCampaignSchedule(id: string) { return this.request<void>(`/admin/campaign-schedules/${id}`, { method: 'DELETE' }) }

  suggestConsoleTask(codes: readonly string[], signal: AbortSignal) {
    if (new URL(this.baseUrl).origin !== globalThis.location.origin) throw new Error('assistant_origin')
    return this.request<unknown>('/admin/staff-assistant/suggest', {
      method: 'POST', body: JSON.stringify(codes), signal, cache: 'no-store', redirect: 'error',
    })
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers)
    headers.set('Accept', 'application/json')
    if (init.body) headers.set('Content-Type', 'application/json')
    const token = this.getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    const response = await this.fetcher(new Request(`${this.baseUrl}${path}`, { ...init, headers }))
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as {error?: {code?:string;message?:string}} | null
      const error = new HhcWebApiError(response.status, payload?.error?.code ?? 'request_failed', payload?.error?.message ?? `Request failed with status ${response.status}`)
      const retryAfter = response.headers.get('Retry-After')?.trim()
      if (response.status === 429 && retryAfter) {
        const seconds = /^\d+$/.test(retryAfter) ? Number(retryAfter) : (Date.parse(retryAfter) - Date.now()) / 1000
        if (Number.isFinite(seconds)) Object.assign(error, { retryAfterSeconds: Math.max(0, Math.ceil(seconds)) })
      }
      throw error
    }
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
  const { sourceLocale, targetLocale, sourceVersion, translation, retryAfterSeconds, bodyJson, sourceHash } = data as Record<string, unknown>
  if (sourceLocale !== 'zh-Hant' || !['zh-Hans', 'en', 'ja', 'ko'].includes(String(targetLocale)) || typeof sourceVersion !== 'number' || !translation || typeof translation !== 'object') return null
  if (Object.values(translation).some((value) => typeof value !== 'string')) return null
  if (retryAfterSeconds !== undefined && (!Number.isInteger(retryAfterSeconds) || Number(retryAfterSeconds) < 0)) return null
  if (bodyJson !== undefined && (!bodyJson || typeof bodyJson !== 'object' || (bodyJson as {schemaVersion?: unknown}).schemaVersion !== 1)) return null
  if (sourceHash !== undefined && (typeof sourceHash !== 'string' || !/^[0-9a-f]{64}$/u.test(sourceHash))) return null
  return { sourceLocale, targetLocale: targetLocale as TranslationTargetLocale, sourceVersion, translation: translation as Record<string, string>, ...(bodyJson === undefined ? {} : {bodyJson: bodyJson as StatementDocument}), ...(sourceHash === undefined ? {} : {sourceHash}), ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds: Number(retryAfterSeconds) }) }
}
