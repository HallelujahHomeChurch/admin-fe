import type {DirectoryQuery, QueueQueryParams, MemberDirectoryPage, MembershipQueuePage, BookingQueue, BookingQueueItem, BookingQueueQuery} from './operations-api'
import { MockResourceMedia } from './mock-resource-media'
import { wallTimeToISOString } from './schedule-time'
import { mockBookingSchedule } from './mock-booking-schedule'
import { occurrenceStart, taipeiDate } from './maintenance-occurrences'
import { fromDate, toCalendarDateTime } from '@internationalized/date'
import {mockBroadcastChat} from './mock-broadcast-chat'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import type {BulletinPublicationUpdateInput, RecordingAnalyticsQuery} from '@hallelujahhomechurch/hhc-web-client'
import type {BulletinPublishOptions} from '@hallelujahhomechurch/hhc-web-client'
import {mockStudio} from './mock-studio'
import { createMockEntitlementBatches, mockBatchMembers } from './mock-entitlement-batches'
import {mockBroadcasts} from './mock-broadcasts'
import {createMockBulletinLearning} from './mock-bulletin-learning'
import type {CmsApi} from './cms-api'
import type {StatementNotificationRequest} from '@hallelujahhomechurch/hhc-web-client'
import { mockRecordings } from './mock-recordings'
import {listMockRecordingAnalytics, mockAnalyticsBroadcast, mockAnalyticsRecording} from './mock-recording-analytics'
import { createMockOnlineBulletins } from './mock-online-bulletins'
import { CmsApiError, type TranslationPreview } from './cms-api'
import type {
  BulletinIssue,
  BulletinNotificationPreview,
  BulletinSeries,
  BulletinWatermarkInvestigationRow,
  BulletinEdition,
  BulletinTranslationTargetEdition,
  BulletinStatus,
  CompleteBulletinUploadInput,
  ContentItem,
  ContentModule,
  PublicationContentModule,
  ContentStatus,
  ContentWriteInput,
  PageWriteInput,
  PageContent,
  CreatedBulletinUpload,
  UploadTarget,
  Campaign,
  CampaignInput,
  CampaignSchedule,
  CampaignScheduleInput,
  CampaignTranslationTargetLocale,
  NotificationSummary,
} from './cms-api'
import type { ArchiveImpact, BookingRoster, BookingRosterInput, BookingPolicy, ApprovalMode, AccountReference, ChurchMembership, ChurchUnit, ChurchUnitInput, EntitlementAssignment, EntitlementAssignmentInput, JoinCandidatePage, MemberBatchInput, MemberBatchResult, MemberView, MembershipTransfer, MembershipTransferInput, Meeting, MeetingDetail, MeetingInput, MeetingOccurrenceOverrideInput, OperationsResource, OperationsResourceInput, OperationsStatusAction, OrgMembership, OrgMembershipInput, OrgRoleAssignment, OrgRoleAssignmentInput, OrgUnitBatchInput, OrgUnitDependencies, PublicMeeting, ReservationSettings, ResourceMaintenanceBlock, ResourceMaintenanceInput, ResourceReservation, UnitMemberPage, UnitResponsibility, UnitResponsibilityInput } from './operations-api'
import type { TranslationTargetLocale } from './translation-previews'

const now = new Date().toISOString()
const siteLocales = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'] as const
const emptyDeliverySummary = (total = 0) => ({ total, pending: total, processing: 0, submitted: 0, sent: 0, failed: 0, retryableFailed: 0, suppressed: 0 })
const initialBulletins: BulletinIssue[] = [
  {
    id: 'bulletin-2026-07-13', issueNumber: 1732, issueDate: '2026-07-13', status: 'draft', version: 2, createdAt: now, updatedAt: now,
    createdBy: 'admin-1', updatedBy: 'admin-1',
    versions: [{ id: 'version-1', issueId: 'bulletin-2026-07-13', series: 'general', locale: 'zh-Hant', title: '2026-07-13 週報', subtitle: '', pdfAssetId: 'asset-1', pdfFileName: 'weekly-2026-07-13.pdf', status: 'draft', version: 1, createdAt: now, updatedAt: now }],
  },
  {
    id: 'bulletin-2026-07-06', issueNumber: 1731, issueDate: '2026-07-06', status: 'published', version: 3, publishedAt: now, createdAt: now, updatedAt: now,
    createdBy: 'admin-1', updatedBy: 'admin-1',
    versions: [{ id: 'version-2', issueId: 'bulletin-2026-07-06', series: 'general', locale: 'zh-Hant', title: '2026-07-06 週報', subtitle: '', pdfAssetId: 'asset-2', pdfFileName: 'weekly-2026-07-06.pdf', status: 'published', version: 2, publishedAt: now, createdAt: now, updatedAt: now }],
  },
  {
    id: 'bulletin-2026-06-29', issueNumber: 1730, issueDate: '2026-06-29', status: 'unpublish_failed', version: 4, createdAt: now, updatedAt: now,
    createdBy: 'admin-1', updatedBy: 'admin-1',
    versions: [{ id: 'version-3', issueId: 'bulletin-2026-06-29', series: 'general', locale: 'en', title: '2026-06-29 Weekly', subtitle: '', pdfAssetId: 'asset-3', pdfFileName: 'weekly-2026-06-29.pdf', status: 'unpublish_failed', workflowStatus: 'failed', workflowError: 'Asset grant could not be revoked.', version: 3, createdAt: now, updatedAt: now }],
  },
]

function homePage(): Extract<PageWriteInput, { pageTemplate: 'home.v2' }>['translations'][number]['bodyJson'] {
  return { schemaVersion: 2, template: 'home.v2', data: { heroTitle: 'Welcome home', heroSubtitle: 'Hallelujah Home Church', kingdomJoyDescription: 'Worship videos', aboutDescription: 'A church built around homes.' } }
}

function aboutPage(): Extract<PageContent, { template: 'about.v1' }> {
  return { schemaVersion: 1, template: 'about.v1', data: { heroTitle: 'About', heroSubtitle: 'Hallelujah Home Church', vision: { intro: 'Our vision', imageAlt: 'Church gathering', actionsImageAlt: 'Church actions', sections: [{ eyebrow: 'Vision', title: 'Home', body: 'Meet in homes.' }, { eyebrow: 'Mission', title: 'Church', body: 'Build the church.' }, { eyebrow: 'Values', title: 'Together', cards: [{ title: 'Love', body: 'Love one another.' }] }, { eyebrow: 'Actions', title: 'Go', cards: [{ title: 'Serve', body: 'Serve together.' }] }] }, history: { scripture: [{ lines: ['Believe in the Lord Jesus.'], cite: 'Acts 16:31' }], imageAlt: 'Church history', intro: 'Our story', title: 'History' } } }
}

function legalPage(title: string): Extract<PageContent, { template: 'legal.v1' }> {
  return { schemaVersion: 1, template: 'legal.v1', data: { heroTitle: title, heroSubtitle: '', updatedAtLabel: 'Updated', updatedAt: '2026-08-28', intro: 'Please read this document.', sections: [{ title: 'Overview', body: ['This is the current policy.'] }] } }
}

function fixedPage(pageKey: 'home' | 'about' | 'privacy-policy' | 'terms-of-use', routePath: '/' | '/about' | '/privacy-policy' | '/terms-of-use', content: PageWriteInput['translations'][number]['bodyJson']): ContentItem {
  return { id: `page-${pageKey}`, module: 'pages', status: 'draft', version: 1, isPublished: false, detailLayout: 'top', pageKey, pageTemplate: content.template, routePath, indexable: true, ...(pageKey === 'home' ? { bannerAssetId: 'e8d2f76b736f6bdb742871beb538cbe0', links: { churchYoutube: 'https://www.youtube.com/@HHC', churchFacebook: 'https://www.facebook.com/HHC', musicYoutube: 'https://www.youtube.com/@HHCMusic' }, locations: [{ key: 'taipei', mapHref: 'https://maps.app.goo.gl/fDus6nVswbuhSEAd8', sortOrder: 10, translations: siteLocales.map((locale) => ({ locale, name: '台北哈利路亞家教會', address: '台北市' })) }] } : {}), translations: siteLocales.map((locale) => ({ locale, title: content.data.heroTitle, bodyJson: structuredClone(content) })), createdBy: 'admin-1', updatedBy: 'admin-1', createdAt: now, updatedAt: now }
}

const initialContentItems: ContentItem[] = [
  { id: 'news-1', module: 'news', status: 'draft', version: 1, isPublished: false, slug: 'summer-gathering', displayDate: '2026-07-13', coverAssetId: '', detailLayout: 'top', featured: true, translations: [{ locale: 'zh-Hant', title: '夏季聚會', summary: '一起參與夏季聚會。', body: '活動內容', imageAlt: '夏季聚會' }], createdBy: 'admin-1', updatedBy: 'admin-1', createdAt: now, updatedAt: now },
  { id: 'history-1', module: 'history', status: 'published', version: 2, isPublished: true, publishedVersion: 2, eventDate: '1990-09-02', detailLayout: 'top', translations: [{ locale: 'zh-Hant', title: '教會獻堂', dateLabel: '1990年9月2日', body: '哈利路亞家教會獻堂。' }], createdBy: 'admin-1', updatedBy: 'admin-1', createdAt: now, updatedAt: now },
  { id: 'video-1', module: 'videos', status: 'published', version: 2, isPublished: true, publishedVersion: 2, youtubeVideoId: 'K3ckFWeSQ-k', detailLayout: 'top', homeEligible: true, translations: [{ locale: 'zh-Hant', title: '為祢而闖', imageAlt: '為祢而闖' }], createdBy: 'admin-1', updatedBy: 'admin-1', createdAt: now, updatedAt: now },
  fixedPage('home', '/', homePage()),
  fixedPage('about', '/about', aboutPage()),
  fixedPage('privacy-policy', '/privacy-policy', legalPage('Privacy policy')),
  fixedPage('terms-of-use', '/terms-of-use', legalPage('Terms of use')),
]

let bulletins = structuredClone(initialBulletins)
const initialBulletinInvestigations: BulletinWatermarkInvestigationRow[] = [
  {id: 'investigation-matched', requestedIssue: {issueId: 'bulletin-2026-07-13', issueNumber: 1732, issueDate: '2026-07-13'}, actualIssue: {issueId: 'bulletin-2026-07-06', issueNumber: 1731, issueDate: '2026-07-06'}, resolvedLocale: 'zh-Hant', resolvedRevision: 2, status: 'completed', result: 'matched', matchMethod: 'output_sha256', createdAt: '2026-07-13T03:00:00Z', issuedAt: '2026-07-06T01:00:00Z', submittedBy: {id: 'admin-1', available: true, displayName: 'HHC Admin', email: 'admin@alive.org.tw'}, matchedAccount: {id: 'member-1', available: true, displayName: '王小明', email: 'member@example.test', canNavigate: true}},
  {id: 'investigation-inconclusive', requestedIssue: {issueId: 'bulletin-2026-07-13', issueNumber: 1732, issueDate: '2026-07-13'}, resolvedLocale: 'zh-Hant', resolvedRevision: 1, status: 'completed', result: 'inconclusive', reasonCode: 'watermark_inconclusive', createdAt: '2026-07-13T02:00:00Z', submittedBy: {id: 'admin-1', available: true, displayName: 'HHC Admin'}},
  {id: 'investigation-conflict', requestedIssue: {issueId: 'bulletin-2026-07-06', issueNumber: 1731, issueDate: '2026-07-06'}, resolvedLocale: 'zh-Hant', resolvedRevision: 2, status: 'completed', result: 'conflict', reasonCode: 'evidence_conflict', createdAt: '2026-07-13T01:00:00Z', submittedBy: {id: 'admin-1', available: true, displayName: 'HHC Admin'}},
]
let bulletinInvestigations = structuredClone(initialBulletinInvestigations)
let contentItems = structuredClone(initialContentItems)
const initialCampaigns: Campaign[] = [{
  id: '6d387ca2-dfa0-4713-8fa5-490c1c9f8304', version: 1, name: '八月電子報', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [],
  translations: { 'zh-Hant': { subject: '哈利路亞家教會八月電子報', body: '本月消息與聚會資訊。' } },
  status: 'draft', recipientCount: 0, createdBy: 'admin-1', createdAt: now, updatedAt: now,
}]
const initialCampaignSchedules: CampaignSchedule[] = [{
  id: '9ce788da-6cc1-4d5d-9f13-1b193fa7c675', version: 1, name: '每週二消息', scheduleType: 'cron', runAt: null,
  channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [],
  cronExpression: '0 9 * * 2', timezone: 'Asia/Taipei', enabled: true, nextRunAt: now, lastRunAt: null,
  translations: { 'zh-Hant': { subject: '本週消息', body: '本週聚會與服事提醒。' } },
  createdBy: 'admin-1', createdAt: now, updatedAt: now,
}]
let campaigns = structuredClone(initialCampaigns)
let campaignSchedules = structuredClone(initialCampaignSchedules)
function projectUnitPolicy(unit: ChurchUnit): ChurchUnit {
 let configured = unit
 let active = unit.status === 'active'
 let parent = unit.parentId ? churchUnits.find(value => value.id === unit.parentId) : undefined
 while (parent) {
  active &&= parent.status === 'active'
  if (configured.inheritsGrantableEntitlements) configured = parent
  parent = parent.parentId ? churchUnits.find(value => value.id === parent!.parentId) : undefined
 }
 return structuredClone({...unit,effectiveGrantableEntitlementCodes:active ? configured.grantableEntitlementCodes : []})
}
const initialChurchUnits: ChurchUnit[] = [{ inheritsGrantableEntitlements: false, grantableEntitlementCodes: ['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'], effectiveGrantableEntitlementCodes: ['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'], id: 'unit-main', kind: 'church', name: '台北家教會', status: 'active', version: 1, updatedAt: now }]
const initialOperationsResources: OperationsResource[] = [
  { id: 'venue-sanctuary', key: 'sanctuary', name: '台北會堂', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public', approvalMode: 'manual', reservationEnabled: false, status: 'active', version: 1 },
  { id: 'venue-classroom', key: 'classroom', name: '多功能教室', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'internal', approvalMode: 'manual', reservationEnabled: true, status: 'active', version: 1 },
  { id: 'venue-dance', key: 'dance', name: '舞蹈教室', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'internal', approvalMode: 'manual', reservationEnabled: true, status: 'active', version: 1 },
  { id: 'vehicle-demo', key: 'demo-van', name: '小白', kind: 'vehicle', timezone: 'Asia/Taipei', visibility: 'internal', approvalMode: 'automatic', reservationEnabled: true, status: 'active', version: 1 },
]
const initialReservations: ResourceReservation[] = ['合唱團排練', '同工訓練'].map((purpose, index) => ({
  id: `mock-reservation-${index + 1}`, resourceId: 'venue-classroom', requesterUserId: '018f0c1f-18d0-7e81-9f6f-69c456db7003',
  purpose, startsAt: '2030-12-07T02:00:00Z', endsAt: '2030-12-07T04:00:00Z', status: 'requested', version: 1, createdAt: now, updatedAt: now,
}))
initialReservations.push({
  ...initialReservations[0], id:'demo-vehicle-return', resourceId:'vehicle-demo', purpose:'探訪接送', status:'approved',
  startsAt:new Date(Date.now()-2*3600_000).toISOString(), endsAt:new Date(Date.now()+3600_000).toISOString(),
  canReview:true, vehicleReturn:{condition:'issue',note:'左後輪胎壓警示亮起。', returnedAt:new Date(Date.now()-600_000).toISOString()},
})
const initialMaintenance: ResourceMaintenanceBlock[] = ['音響檢修', '地板清潔', '門禁測試', '空調保養', '照明檢查', '設備盤點'].map((reason, index) => ({
  id: `mock-maintenance-${index + 1}`, resourceId: 'venue-sanctuary', reason,
  startsAt: `2030-12-${10 + index}T02:00:00Z`, endsAt: `2030-12-${10 + index}T04:00:00Z`,
  status: 'active', createdBy: 'mock-admin', version: 1, createdAt: now, updatedAt: now,
}))
const initialMeetings: MeetingDetail[] = [{
  id: 'meeting-sunday', key: 'sunday-service', name: '主日聚會', description: '每週主日聚會', churchUnitId: 'unit-main', venueResourceId: 'venue-sanctuary', timezone: 'Asia/Taipei',
  schedule: { type: 'weekly', daysOfWeek: [0], startTime: '09:00' }, additionalVenueResourceIds:['venue-classroom','venue-dance'], durationMinutes: 180, visibility: 'public', status: 'active', version: 1,
  overrides: [], collectionIds: ['collection-1'],
}]
let churchUnits = structuredClone(initialChurchUnits)
let operationsResources = structuredClone(initialOperationsResources)
let resourceReservations = structuredClone(initialReservations)
let resourceMaintenance = structuredClone(initialMaintenance)
const bookingRosters = new Map<string, BookingRoster>()
const rosterKeys = new Map<string, { input: string; result: BookingRoster }>()
const reservationSettings = new Map<string, ReservationSettings>()
const maintenanceKeys = new Map<string, { id: string; input: string }>()
let meetings = structuredClone(initialMeetings)
const newsImageUsages = new Map<string, 'detail' | 'home' | 'inline'>()

export function resetMockCmsApi() {
  bulletins = structuredClone(initialBulletins)
  bulletinInvestigations = structuredClone(initialBulletinInvestigations)
  contentItems = structuredClone(initialContentItems)
  campaigns = structuredClone(initialCampaigns)
  campaignSchedules = structuredClone(initialCampaignSchedules)
  churchUnits = structuredClone(initialChurchUnits)
  operationsResources = structuredClone(initialOperationsResources)
  resourceReservations = structuredClone(initialReservations)
  resourceMaintenance = structuredClone(initialMaintenance)
  bookingRosters.clear()
  rosterKeys.clear()
  reservationSettings.clear()
  maintenanceKeys.clear()
  meetings = structuredClone(initialMeetings)
  newsImageUsages.clear()
}

export class MockCmsApi extends MockResourceMedia {
  broadcastChatSetting = mockBroadcastChat.broadcastChatSetting
  broadcastChatEvents = mockBroadcastChat.broadcastChatEvents
  postBroadcastChat = mockBroadcastChat.postBroadcastChat
  private readonly entitlementBatches = createMockEntitlementBatches(() => churchUnits)
  listEntitlementBatchCandidates = this.entitlementBatches.listEntitlementBatchCandidates
  getEntitlementBatchOptions = this.entitlementBatches.getEntitlementBatchOptions
  previewEntitlementBatch = this.entitlementBatches.previewEntitlementBatch
  getEntitlementBatch = this.entitlementBatches.getEntitlementBatch
  listEntitlementBatchItems = this.entitlementBatches.listEntitlementBatchItems
  confirmEntitlementBatch = this.entitlementBatches.confirmEntitlementBatch
  executeEntitlementBatch = this.entitlementBatches.executeEntitlementBatch
  private readonly learning = createMockBulletinLearning()
  listBulletinLearningRules = this.learning.listBulletinLearningRules
  getBulletinLearningRule = this.learning.getBulletinLearningRule
  setBulletinLearningRuleEnabled = this.learning.setBulletinLearningRuleEnabled
  readonly onlineBulletins = createMockOnlineBulletins(id => structuredClone(findBulletin(id)),async id=>{
    const issue=findBulletin(id),edition=issue.versions.find(value=>value.series==='general'&&value.locale==='zh-Hant')
    if(!edition)throw new Error('not_publishable')
    edition.status='published';edition.workflowStatus=undefined;edition.workflowError=undefined;edition.version++;issue.status='published';issue.version++
  })
  private retentionPolicy = {retentionDays:30,revision:1,activatedAt:null as string|null}
  getRecordingRetentionPolicy: CmsApi['getRecordingRetentionPolicy'] = async () => ({...this.retentionPolicy})
  previewRecordingRetentionPolicy: CmsApi['previewRecordingRetentionPolicy'] = async (retentionDays) => ({previewId:crypto.randomUUID(),retentionDays,revision:this.retentionPolicy.revision,evaluatedAt:new Date().toISOString(),affectedCount:0,affectedBytes:0})
  updateRecordingRetentionPolicy: CmsApi['updateRecordingRetentionPolicy'] = async (input) => {
    if(input.expectedRevision!==this.retentionPolicy.revision)throw new CmsApiError(409,'conflict','Preview again')
    this.retentionPolicy={retentionDays:input.retentionDays,revision:input.expectedRevision+1,activatedAt:new Date().toISOString()}
    return {...this.retentionPolicy}
  }
  readonly legal: CmsApi['legal'] | undefined = undefined
  async getAdminRecordingMetrics(_id:string,_signal?:AbortSignal) {return {currentViewers:0,peakConcurrent:0,liveViews:0,replayViews:0,totalViews:0,uniqueViewers:0,watchSeconds:0,measuredAt:new Date().toISOString(),trackingSince:new Date().toISOString(),metricVersion:'hhc-video-1' as const,status:'not_started' as const}}
  async listAdminRecordingAnalytics(query: RecordingAnalyticsQuery, signal?: AbortSignal) {
    return listMockRecordingAnalytics(query, signal)
  }
  async listRecordingModeration(_id:string,_options?:unknown) {return {items:[],commentsEnabled:true,revision:1}}
  async moderateRecordingComments(_id:string,_input:unknown,_signal?:AbortSignal) {return {updated:true}}
  listStudioSources = mockStudio.listStudioSources
  createStudioSource = mockStudio.createStudioSource
  renameStudioSource = mockStudio.renameStudioSource
  deleteStudioSource = mockStudio.deleteStudioSource
  revealStudioSourceKey = mockStudio.revealStudioSourceKey
  setStudioSourceKey = mockStudio.setStudioSourceKey
  ensureDirectBroadcast = mockStudio.ensureDirectBroadcast
  prepareStudioSource = mockStudio.prepareStudioSource
  getStudioBroadcast: typeof mockStudio.getStudioBroadcast = async (id) => {
    const broadcast = mockAnalyticsBroadcast(id)
    return broadcast ? {broadcast, sourceId: null, mode: 'scheduled'} : mockStudio.getStudioBroadcast(id)
  }
  createStudioSchedule = mockStudio.createStudioSchedule
  assignStudioSource = mockStudio.assignStudioSource
  getBroadcastSource = mockBroadcasts.getBroadcastSource
  setBroadcastSourceStreamKey = mockBroadcasts.setBroadcastSourceStreamKey
  setBroadcastSourceTarget = mockBroadcasts.setBroadcastSourceTarget
  getBroadcastCapabilities = mockBroadcasts.getBroadcastCapabilities
  listBroadcasts = mockBroadcasts.listBroadcasts
  getBroadcastStreamKey = mockBroadcasts.getBroadcastStreamKey
  setBroadcastStreamKey = mockBroadcasts.setBroadcastStreamKey
  getBroadcast = mockBroadcasts.getBroadcast
  createBroadcast = mockBroadcasts.createBroadcast
  updateBroadcast = mockBroadcasts.updateBroadcast
  announceBroadcast = mockBroadcasts.announceBroadcast
  cancelBroadcast = mockBroadcasts.cancelBroadcast
  bindBroadcast = mockBroadcasts.bindBroadcast
  startBroadcast = mockBroadcasts.startBroadcast
  endBroadcast = mockBroadcasts.endBroadcast
  emergencyCloseBroadcast = mockBroadcasts.emergencyCloseBroadcast
  cancelBroadcastCommand = mockBroadcasts.cancelBroadcastCommand
  getBroadcastPreviewAccess = mockBroadcasts.getBroadcastPreviewAccess
  uploadBroadcastCover = mockBroadcasts.uploadBroadcastCover
  getBroadcastCoverUpload = mockBroadcasts.getBroadcastCoverUpload
  getBroadcastCoverContent = mockBroadcasts.getBroadcastCoverContent
  async listRecordings(_signal?:AbortSignal,origin?:'upload'|'live') {
    const [records,{items}]=await Promise.all([mockRecordings.listRecordings(),mockBroadcasts.listBroadcasts()])
    const broadcasts=new Map(items.map(value=>[value.recordingId,value]))
    return records.filter(record=>!origin||(origin==='upload'?!broadcasts.has(record.id):['processing','archived'].includes(broadcasts.get(record.id)?.phase??'')))
  }
  listRecordingCovers = mockRecordings.listRecordingCovers
  getLiveCoverSettings = mockRecordings.getLiveCoverSettings
  setLiveCoverSettings = mockRecordings.setLiveCoverSettings
  uploadLiveCover = mockRecordings.uploadLiveCover
  getLiveCoverUpload = mockRecordings.getLiveCoverUpload
  getLiveCoverContent = mockRecordings.getLiveCoverContent
  uploadRecordingCover = mockRecordings.uploadRecordingCover
  setRecordingCover = mockRecordings.setRecordingCover
  getRecordingCoverContent = mockRecordings.getRecordingCoverContent
  closeRecordingLive = mockRecordings.closeRecordingLive
  cancelRecordingAutoPublish = mockRecordings.cancelRecordingAutoPublish
  getRecording: typeof mockRecordings.getRecording = async (id) => mockAnalyticsRecording(id) ?? mockRecordings.getRecording(id)
  createRecording = mockRecordings.createRecording
  setRecordingPermanentRetention: CmsApi['setRecordingPermanentRetention'] = (id, version, permanent) => mockRecordings.setPermanentRetention(id, version, permanent, this.retentionPolicy.retentionDays)
  updateRecordingTitle = mockRecordings.updateRecordingTitle
  setRecordingExposure = mockRecordings.setRecordingExposure
  publishRecording = mockRecordings.publishRecording
  unpublishRecording = mockRecordings.unpublishRecording
  deleteRecording = mockRecordings.deleteRecording
  createRecordingSource = mockRecordings.createRecordingSource
  getRecordingSource = mockRecordings.getRecordingSource
  signRecordingSource = mockRecordings.signRecordingSource
  completeRecordingSource = mockRecordings.completeRecordingSource
  retryRecordingSource = mockRecordings.retryRecordingSource
  getRecordingPackage = mockRecordings.getRecordingPackage
  async listPublicMeetings(): Promise<PublicMeeting[]> {
    return meetings.filter((item) => item.status === 'active' && item.visibility === 'public').map((item) => ({
      key: item.key, name: item.name, description: item.description, timezone: item.timezone, schedule: structuredClone(item.schedule), durationMinutes: item.durationMinutes,
      nextOccurrence: { occurrenceId: `mock-${item.id}`, meetingKey: item.key, startsAt: '2026-09-06T02:00:00Z', endsAt: '2026-09-06T03:30:00Z', status: 'scheduled' },
    }))
  }
  async listChurchUnits(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) { return churchUnits.filter((item) => params.includeArchived || item.status !== 'archived').map(projectUnitPolicy) }
  async getChurchUnit(id: string) { return projectUnitPolicy(findChurchUnit(id)) }
  async getChurchUnitDependencies(): Promise<OrgUnitDependencies> { return { children: { active: 0, total: 0 }, churchMemberships: { active: 0, total: 0 }, affiliations: { active: 0, total: 0 }, responsibilities: { active: 0, total: 0 }, scopedGrants: { active: 0, total: 0 }, meetings: { active: 0, total: 0 }, resources: { active: 0, total: 0 }, transfers: { active: 0, total: 0 }, canArchive: true, canDelete: true } }
  async getOperationOptions(domain: 'meetings' | 'resources' | 'reservations') { return { orgUnits: structuredClone(churchUnits.filter((item) => item.status !== 'archived')), resources: structuredClone(operationsResources.filter((item) => item.status !== 'archived' && (domain !== 'meetings' || item.kind === 'venue'))) } }
  async createChurchUnit(input: ChurchUnitInput) { const item: ChurchUnit = { ...structuredClone(input), inheritsGrantableEntitlements: Boolean(input.parentId && !input.grantableEntitlementCodes), grantableEntitlementCodes: input.grantableEntitlementCodes ?? ['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'], effectiveGrantableEntitlementCodes: input.grantableEntitlementCodes ?? ['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'], id: crypto.randomUUID(), status: 'active', version: 1, updatedAt: new Date().toISOString() }; churchUnits.push(item); return projectUnitPolicy(item) }
  async updateChurchUnit(id: string, version: number, input: ChurchUnitInput) { const item = findChurchUnit(id); requireVersion(item, version); Object.assign(item, structuredClone(input), { ...(input.grantableEntitlementCodes ? {inheritsGrantableEntitlements:false} : {}), version: item.version + 1, updatedAt: new Date().toISOString() }); return projectUnitPolicy(item) }
  async deleteChurchUnit(id: string, version: number) { const item = findChurchUnit(id); requireVersion(item, version); churchUnits = churchUnits.filter((unit) => unit.id !== id) }
  async createChurchUnitBatch(input: OrgUnitBatchInput) {
    const created: ChurchUnit[] = []
    for (const row of input.items) {
      const item: ChurchUnit = { inheritsGrantableEntitlements: Boolean((row.parentId || row.parentIndex !== undefined) && !row.grantableEntitlementCodes), grantableEntitlementCodes: row.grantableEntitlementCodes ?? ['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'], effectiveGrantableEntitlementCodes: row.grantableEntitlementCodes ?? ['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'], id: crypto.randomUUID(), kind: row.kind, name: row.name, email: row.email, description: row.description, parentId: row.parentId ?? (row.parentIndex === undefined ? undefined : created[row.parentIndex]?.id), status: 'active', version: 1, updatedAt: new Date().toISOString() }
      created.push(item)
    }
    churchUnits.push(...created)
    return created.map(projectUnitPolicy)
  }
  async listChurchUnitMemberCandidates(): Promise<MemberView[]> { return [] }
  async listChurchUnitAccountCandidates(_id: string, _q: string, page = 1): Promise<JoinCandidatePage> { return { items: [], page } }
  async listCurrentUnitMembers(_id: string, page = 1): Promise<UnitMemberPage> { return { items: [], page } }
  async admitChurchUnitMembers(_id: string, _accountUserIds: string[], _key: string): Promise<MemberBatchResult[]> { return [] }
  async setChurchUnitStatus(id: string, version: number, action: OperationsStatusAction) { const item = findChurchUnit(id); requireVersion(item, version); item.status = statusForAction(action); item.version++; item.updatedAt = new Date().toISOString(); return structuredClone(item) }
  async listOperationsResources(params: { includeArchived?: boolean; signal?: AbortSignal } = {}) { return structuredClone(operationsResources.filter((item) => params.includeArchived || item.status !== 'archived')) }
  async getOperationsResource(id: string) {return structuredClone(findOperationsResource(id))}
  async updateOperationsResource(id: string, version: number, input: OperationsResourceInput) {
    const resource = findOperationsResource(id)
    requireOperationVersion(resource,version)
    Object.assign(resource, structuredClone(input), {version:version+1})
    if (input.capacity === null) delete resource.capacity
    const policy = reservationSettings.get(id)
    if (policy) reservationSettings.set(id,{...policy,version:resource.version})
    return structuredClone(resource)
  }
  async createOperationsResource(input: OperationsResourceInput) {
    const {initialBookingPolicy, capacity, ...fields} = input
    const item: OperationsResource = {...structuredClone(fields), id: crypto.randomUUID(), approvalMode: initialBookingPolicy === 'designated_vehicle' ? 'automatic':'manual', reservationEnabled: false, status: 'active', version: 1}
    if (capacity != null) item.capacity = capacity
    operationsResources.push(item)
    if (initialBookingPolicy === 'designated_vehicle') {
      reservationSettings.set(item.id, {...mockResourceSettings(item), audience: 'designated', approvalMode: 'automatic'})
    }
    return structuredClone(item)
  }
  async getBookingQueue(query: BookingQueueQuery): Promise<BookingQueue> {
    // Synthetic staff fixtures only. Pilot commands are deliberately absent.
    const now = new Date()
    const today = taipeiDate(now).toDate('Asia/Taipei').valueOf()
    const rows: BookingQueueItem[] = []
    for (const reservation of resourceReservations) {
      const {id,resourceId,status,startsAt,endsAt,version,vehicleReturn,pendingReschedule} = reservation
      const resource = findOperationsResource(resourceId)
      if (query.kind && query.kind !== resource.kind || query.resourceId && query.resourceId !== resourceId) continue
      const issue = vehicleReturn?.condition === 'issue' && !vehicleReturn.resolvedAt
      const review = (status === 'requested' || pendingReschedule) && Date.parse(startsAt) > now.valueOf()
      const canRelease = vehicleReturn && !vehicleReturn.releasedAt && Date.parse(endsAt) > now.valueOf()
      rows.push({reservationId:id,resourceId,status,startsAt,endsAt,version,kind:resource.kind,resourceName:resource.name,
        reasons:issue ? ['vehicle_issue'] : review ? [pendingReschedule ? 'change_requested' : 'requested'] : [],
        reviewDeadline:review ? startsAt : undefined,
        availableActions:issue ? ['resolve_return'] : review ? ['approve','reject'] : canRelease ? ['release_return'] :
          status === 'approved' && !vehicleReturn ? ['cancel'] : []})
    }
    rows.sort((a,b) => Date.parse(a.startsAt)-Date.parse(b.startsAt))
    const attention = rows.filter(item => item.reasons.length)
    const changes = rows.filter(item => item.reasons.includes('change_requested'))
    const view = query.view === 'all' ? rows : query.view === 'changes' ? changes : attention
    const start = Number(query.cursor ?? 0)
    const end = start + query.limit
    return {asOf:now.toISOString(),items:view.slice(start,end),nextCursor:end < view.length ? String(end) : undefined,
      counts:{today:rows.filter(item => item.status === 'approved' && Date.parse(item.startsAt) < today + 86400000 && Date.parse(item.endsAt) > today).length,
        urgent:rows.filter(item => item.reasons.includes('vehicle_issue')).length, notificationFailures:0,
        attention:attention.length,changes:changes.length,all:rows.length}}
  }
  async listResourceReservations({ resourceId, status, affectedBy }: { affectedBy?: string; resourceId?: string; status?: ResourceReservation['status']; signal?: AbortSignal } = {}) {
    if (affectedBy) return []
    return resourceReservations.filter(item => (!resourceId || item.resourceId === resourceId) && (!status || item.status === status || status === 'requested' && item.pendingReschedule))
      .map(mockReviewProjection)
  }
  async getArchiveImpact(id: string, _signal?: AbortSignal): Promise<ArchiveImpact> {
    return {items:[
      ...meetings.filter(item => item.status === 'active' && [item.venueResourceId,...item.additionalVenueResourceIds ?? []].includes(id)).map(item => ({kind:'meeting' as const,sourceId:item.id,status:'scheduled' as const})),
      ...resourceReservations.filter(item => item.resourceId === id && Date.parse(item.endsAt)>Date.now() && (item.status === 'requested'||item.status === 'approved')).map(item => ({kind:'reservation' as const,sourceId:item.id,status:item.status as 'requested'|'approved'})),
    ]}
  }
  async listResourceSchedule(id: string, from: string, to: string, _signal?: AbortSignal) {
    return mockBookingSchedule(id, from, to, meetings, resourceReservations, resourceMaintenance)
  }
  async finishReturnAction(id: string, action: 'resolve-return'|'release-return') {
    const item = findMockOperationItem(resourceReservations,id)
    const result = item.vehicleReturn
    if (!result) throw new OperationsApiError(409,'no_return')
    if (action === 'resolve-return') result.resolvedAt ??= new Date().toISOString()
    else if (!result.releasedAt) {
      result.releasedAt = new Date().toISOString()
      result.originalEndsAt = item.endsAt
      item.endsAt = result.releasedAt
    }
    return structuredClone(item)
  }
  async getReturnPhoto(_id: string, _signal?: AbortSignal): Promise<Blob> { throw new OperationsApiError(404, 'photo_not_found') }
  async getResourceReservation(id: string) { return mockReviewProjection(findMockOperationItem(resourceReservations, id)) }
  async approveResourceReservation(id: string, version: number) { return transitionMockReservation(id, version, 'approved') }
  async rejectResourceReservation(id: string, version: number) { return transitionMockReservation(id, version, 'rejected') }
  async cancelResourceReservation(id: string, version: number) { return transitionMockReservation(id, version, 'cancelled') }
  async listBookingRosters() {
    return {
      items: [...bookingRosters.values()].map(({ id, name, version, memberCount }) => ({ id, name, version, memberCount })),
      resources: operationsResources.filter(item => item.status === 'active' && mockResourceSettings(item).audience === 'designated')
        .map(({ id, name }) => ({ id, name })),
    }
  }

  async getBookingRoster(id: string) {
    const roster = bookingRosters.get(id)
    if (!roster) throw new OperationsApiError(404, 'not_found')
    return structuredClone(roster)
  }

  async findBookingRosterMembers(q: string) {
    if (q.trim().length < 2) return []
    return mockBatchMembers.filter(member => member.id === q || member.account.displayName.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 30).map(member => ({ id: member.id, displayName: member.account.displayName }))
  }

  async createBookingRoster(input: BookingRosterInput, key: string) {
    const replay = rosterKeys.get(key)
    if (replay) {
      if (replay.input !== JSON.stringify(input)) throw new OperationsApiError(409, 'idempotency_conflict')
      return structuredClone(replay.result)
    }
    const result = saveMockRoster(crypto.randomUUID(), 1, input)
    rosterKeys.set(key, { input: JSON.stringify(input), result })
    return structuredClone(result)
  }

  async updateBookingRoster(id: string, version: number, input: BookingRosterInput) {
    const current = bookingRosters.get(id)
    if (!current) throw new OperationsApiError(404, 'not_found')
    requireOperationVersion(current, version)
    return structuredClone(saveMockRoster(id, version + 1, input, current))
  }

  async getResourceReservationSettings(resourceId: string, _signal?: AbortSignal, search?: string): Promise<ReservationSettings> {
    const settings = mockResourceSettings(findMockOperationItem(operationsResources, resourceId))
    const selected = mockBatchMembers.filter(member => settings.designatedMemberIds?.includes(member.id))
    const project = (member: typeof mockBatchMembers[number]) => ({id: member.id, displayName: member.account.displayName})
    const candidates = search && mockBatchMembers.filter(member => member.id === search || member.account.displayName.toLowerCase().includes(search.toLowerCase())).slice(0,30).map(project)
    const rosters = [...bookingRosters.values()].filter(item => item.resourceIds.includes(resourceId)).map(({ id, name }) => ({ id, name }))
    return structuredClone({...settings, churchOptions:churchUnits.filter(item => item.kind === 'church' && item.status === 'active').map(({id,name}) => ({id,name})), bookingRosters: rosters, bookingRosterIds: rosters.map(item => item.id), designatedMembers: selected.map(project), ...(candidates ? {candidates} : {})})
  }
  async updateResourceReservationSettings(resourceId: string, version: number, enabled: boolean, approvalMode?: ApprovalMode, policy?: BookingPolicy): Promise<ReservationSettings> {
    const resource = findMockOperationItem(operationsResources, resourceId)
    const previous = mockResourceSettings(resource)
    requireOperationVersion(previous, version)
    const next = { ...previous, ...policy, resourceId, enabled, approvalMode: approvalMode ?? previous.approvalMode, version: version + 1 }
    resource.version = next.version
    reservationSettings.set(resourceId, next)
    resource.approvalMode = next.approvalMode
    resource.reservationEnabled = enabled
    return this.getResourceReservationSettings(resourceId)
  }
  async listResourceMaintenanceBlocks(resourceId?: string) {
    return structuredClone(resourceMaintenance.filter((item) => !resourceId || item.resourceId === resourceId))
  }
  async createResourceMaintenanceBlock(input: ResourceMaintenanceInput, key: string): Promise<ResourceMaintenanceBlock> {
    findMockOperationItem(operationsResources, input.resourceId)
    const replay = maintenanceKeys.get(key)
    const fingerprint = JSON.stringify(input)
    if (replay) {
      if (replay.input !== fingerprint) throw new OperationsApiError(409, 'resource_time_conflict')
      return structuredClone(findMockOperationItem(resourceMaintenance, replay.id))
    }
    const duration = Date.parse(input.endsAt) - Date.parse(input.startsAt)
    const day = 24 * 60 * 60 * 1000
    if (!Number.isFinite(duration) || duration <= 0 || (input.recurrence === 'weekly' ? duration >= day : duration > 366 * day)) {
      throw new OperationsApiError(400, 'invalid_request')
    }
    checkMockBusyTime(input)
    const timestamp = new Date().toISOString()
    const block: ResourceMaintenanceBlock = { ...input, id: crypto.randomUUID(), status: 'active', createdBy: 'mock-admin', createdAt: timestamp, updatedAt: timestamp, version: 1 }
    resourceMaintenance.push(block)
    maintenanceKeys.set(key, { id: block.id, input: fingerprint })
    return structuredClone(block)
  }
  async getResourceMaintenanceBlock(id: string) {
    return structuredClone(findMockOperationItem(resourceMaintenance, id))
  }
  async releaseMaintenanceOccurrence(id: string, version: number, date: string) {
    const block = findMockOperationItem(resourceMaintenance, id)
    requireOperationVersion(block, version)
    const start = occurrenceStart(block.startsAt, date)
    if (block.status !== 'active' || block.recurrence !== 'weekly' || !start || start.getTime() <= Date.now()) {
      throw new OperationsApiError(400, 'invalid_request')
    }
    if (!block.excludedDates?.includes(date)) {
      block.excludedDates = [...(block.excludedDates ?? []), date].sort()
      block.version++
      block.updatedAt = new Date().toISOString()
    }
    return structuredClone(block)
  }
  async cancelResourceMaintenanceBlock(id: string, version: number) {
    const block = findMockOperationItem(resourceMaintenance, id)
    requireOperationVersion(block, version)
    if (block.status !== 'active') throw new OperationsApiError(400, 'invalid_request')
    const timestamp = new Date().toISOString()
    Object.assign(block, { status: 'cancelled', cancelledBy: 'mock-admin', cancelledAt: timestamp, updatedAt: timestamp, version: version + 1 })
    return structuredClone(block)
  }
  async listOrgRoleAssignments(): Promise<OrgRoleAssignment[]> { return [] }
  async createOrgRoleAssignment(_input: OrgRoleAssignmentInput, _key: string): Promise<OrgRoleAssignment> { throw new Error('Mock assignment creation is unavailable') }
  async revokeOrgRoleAssignment(_id: string, _version: number): Promise<OrgRoleAssignment> { throw new Error('Assignment not found') }
  async listUnitResponsibilities(): Promise<UnitResponsibility[]> { return [] }
  async createUnitResponsibility(_input: UnitResponsibilityInput, _key: string): Promise<UnitResponsibility> { throw new Error('Mock responsibility creation is unavailable') }
  async revokeUnitResponsibility(_id: string, _version: number): Promise<UnitResponsibility> { throw new Error('Responsibility not found') }
  async resolveMembershipAccount(_email: string, _churchOrgUnitId: string): Promise<AccountReference> { throw new Error('Account not found') }
  async listMemberDirectory({ q, page = 1, limit = 50, sort, direction }: DirectoryQuery): Promise<MemberDirectoryPage> {
    const search = q?.trim().toLowerCase() ?? ''
    const rows = mockBatchMembers.filter(({ account }) => [account.displayName, account.email].some(value => value.toLowerCase().includes(search)))
    if (sort === 'email' || sort === 'displayName') rows.sort((a, b) => a.account[sort].localeCompare(b.account[sort]) * (direction === 'desc' ? -1 : 1))
    return { items: structuredClone(rows.slice((page - 1) * limit, page * limit)), page, nextPage: rows.length > page * limit ? page + 1 : undefined }
  }
  async listMembershipRequestQueue({ page = 1 }: QueueQueryParams): Promise<MembershipQueuePage> {
    return { page, items: [] }
  }
  async listMembers(params: { q?: string; page?: number; limit?: number; orgUnitId?: string; signal?: AbortSignal } = {}): Promise<MemberView[]> {
    if (!params.q) return []
    const values = mockBatchMembers.filter(member => member.account.displayName.toLocaleLowerCase().includes(params.q!.toLocaleLowerCase()))
    const start = ((params.page ?? 1) - 1) * (params.limit ?? 50)
    return structuredClone(values.slice(start, start + (params.limit ?? 50)))
  }
  async listEffectiveVerifiedMemberAccountIDs(): Promise<{ accountUserIds: string[] }> { return { accountUserIds: [] } }
  async getMember(_id: string): Promise<MemberView> { throw new Error('Member not found') }
  async createMemberBatch(_input: MemberBatchInput, _key: string): Promise<MemberBatchResult[]> { return [] }
  async listMembershipRequests(): Promise<ChurchMembership[]> { return [] }
  async createMembershipRequest(_email: string, _churchId: string, _orgUnitId: string, _key: string): Promise<MemberBatchResult[]> { return [] }
  async listChurchMemberships(): Promise<ChurchMembership[]> { return [] }
  async transitionChurchMembership(_id: string, _version: number, _action: 'approve' | 'reject' | 'cancel'): Promise<ChurchMembership> { throw new Error('Membership not found') }
  async listMembershipTransfers(): Promise<MembershipTransfer[]> { return [] }
  async createMembershipTransfer(_input: MembershipTransferInput, _key: string): Promise<MembershipTransfer> { throw new Error('Mock transfer creation is unavailable') }
  async transitionMembershipTransfer(_id: string, _version: number, _action: 'approve-source' | 'approve-target' | 'reject' | 'cancel' | 'complete'): Promise<MembershipTransfer> { throw new Error('Transfer not found') }
  async listOrgMemberships(): Promise<OrgMembership[]> { return [] }
  async createOrgMembership(_input: OrgMembershipInput, _key: string): Promise<OrgMembership> { throw new Error('Mock affiliation creation is unavailable') }
  async removeOrgMembership(_id: string, _version: number): Promise<OrgMembership> { throw new Error('Affiliation not found') }
  async listEntitlementAssignments(): Promise<EntitlementAssignment[]> { return [] }
  async createEntitlementAssignment(_input: EntitlementAssignmentInput, _key: string): Promise<EntitlementAssignment> { throw new Error('Mock entitlement creation is unavailable') }
  async revokeEntitlementAssignment(_id: string, _version: number): Promise<EntitlementAssignment> { throw new Error('Entitlement not found') }
  async setOperationsResourceStatus(id: string, version: number, action: OperationsStatusAction) { const item = findOperationsResource(id); requireVersion(item, version); item.status = statusForAction(action); item.version++; return structuredClone(item) }
  async listMeetingBindingSummaries(_signal?: AbortSignal) { return structuredClone(meetings.map(({ overrides: _overrides, ...item }) => item)) }
  async listMeetings(params: { includeArchived?: boolean; signal?: AbortSignal } = {}): Promise<Meeting[]> { return structuredClone(meetings.filter((item) => params.includeArchived || item.status !== 'archived').map(({ overrides: _overrides, collectionIds: _collectionIds, ...item }) => item)) }
  async getMeeting(id: string, _signal?: AbortSignal) { return structuredClone(findMeeting(id)) }
  async createMeeting(input: MeetingInput) { const item: MeetingDetail = { ...structuredClone(input), id: crypto.randomUUID(), status: 'active', version: 1, overrides: [], collectionIds: [] }; meetings.unshift(item); return structuredClone(item) }
  async updateMeeting(id: string, version: number, input: MeetingInput) { const item = findMeeting(id); requireVersion(item, version); Object.assign(item, structuredClone(input), { version: item.version + 1 }); return structuredClone(item) }
  async setMeetingStatus(id: string, version: number, action: OperationsStatusAction) { const item = findMeeting(id); requireVersion(item, version); item.status = statusForAction(action); item.version++; return structuredClone(item) }
  async putMeetingOccurrenceOverride(id: string, date: string, version: number, input: MeetingOccurrenceOverrideInput) {
    const item = findMeeting(id)
    requireVersion(item, version)
    const previous = item.overrides.find(value => value.occurrenceDate === date)
    const override = {...structuredClone(input), meetingId:id, occurrenceDate:date, version:(previous?.version ?? 0) + 1}
    if (input.additionalVenueResourceIds === undefined && previous?.additionalVenueResourceIds) override.additionalVenueResourceIds = previous.additionalVenueResourceIds
    if (!override.cancelled) {
      const startsAt = override.startsAt || item.schedule.startsAt || wallTimeToISOString(date,item.schedule.startTime!,item.timezone)
      const endsAt = new Date(Date.parse(startsAt)+(override.durationMinutes ?? item.durationMinutes)*60_000).toISOString()
      const venues = [override.venueResourceId || item.venueResourceId,...override.additionalVenueResourceIds ?? item.additionalVenueResourceIds ?? []]
      for (const resourceId of venues) {
        const conflicts = mockBookingSchedule(resourceId, startsAt, endsAt, meetings, resourceReservations, resourceMaintenance).items
        if (conflicts.some(entry => entry.kind !== 'meeting' || entry.sourceId !== id || entry.occurrenceDate !== date)) {
          throw Object.assign(new OperationsApiError(409,'conflict'), {resourceId,startsAt,endsAt})
        }
      }
    }
    item.overrides = [...item.overrides.filter(value => value.occurrenceDate !== date),override]
    item.version++
    return structuredClone(override)
  }
  async deleteMeetingOccurrenceOverride(id: string, date: string, version: number) { const item = findMeeting(id); requireVersion(item, version); item.overrides = item.overrides.filter((value) => value.occurrenceDate !== date); item.version++; return structuredClone(item) }
  async replaceMeetingCollectionBindings(id: string, version: number, collectionIds: string[]) { const item = findMeeting(id); requireVersion(item, version); item.collectionIds = [...collectionIds]; item.version++; return structuredClone(item) }
  async listCampaigns(page = 1, perPage = 20, query = '', _signal?: AbortSignal, bulletinIssueId?: string) {
    const normalized = query.trim().toLocaleLowerCase()
    const source = bulletinIssueId ? campaigns.filter(item => item.source?.issueId === bulletinIssueId) : campaigns
    const filtered = normalized ? source.filter((item) => `${item.name} ${Object.values(item.translations).map((value) => `${value.subject} ${value.body}`).join(' ')}`.toLocaleLowerCase().includes(normalized)) : source
    return { items: structuredClone(filtered.slice((page - 1) * perPage, page * perPage)), page, perPage, total: filtered.length }
  }
  async listNotificationSummaries(page = 1, perPage = 20, query = '') {
    const normalized = query.trim().toLocaleLowerCase()
    const items: NotificationSummary[] = campaigns.filter((item) => !normalized || item.name.toLocaleLowerCase().includes(normalized)).map((item) => ({
      key: `campaign:${item.id}`,
      primaryCampaignId: item.id,
      name: item.name,
      channels: [{ campaignId: item.id, channel: item.channel ?? 'email', status: item.status, deliverySummary: item.deliverySummary ?? emptyDeliverySummary(item.recipientCount) }],
      status: item.status,
      deliverySummary: item.deliverySummary ?? emptyDeliverySummary(item.recipientCount),
      updatedAt: item.updatedAt,
    }))
    return { items: structuredClone(items.slice((page - 1) * perPage, page * perPage)), page, perPage, total: items.length }
  }
  async getCampaign(id: string) { return structuredClone(findCampaign(id)) }
  async previewCampaignTranslation(id: string, version: number, targetLocale: CampaignTranslationTargetLocale, replaceExisting: boolean): Promise<TranslationPreview> {
    return previewCampaignSource(findCampaign(id), version, targetLocale, replaceExisting)
  }
  async createCampaign(input: CampaignInput) { const item: Campaign = { ...structuredClone(input), id: crypto.randomUUID(), version: 1, status: 'draft', recipientCount: 0, createdBy: 'admin-1', createdAt: now, updatedAt: now }; campaigns.unshift(item); return structuredClone(item) }
  async updateCampaign(id: string, input: CampaignInput) { const item = findCampaign(id); if (item.status !== 'draft') throw new Error('conflict'); Object.assign(item, structuredClone(input), { version: (item.version ?? 0) + 1, updatedAt: now }); return structuredClone(item) }
  async deleteCampaign(id: string) { findCampaign(id); campaigns = campaigns.filter((value) => value.id !== id) }
  async sendCampaign(id: string) { const item = findCampaign(id); if (item.status !== 'draft') throw new Error('conflict'); Object.assign(item, { status: 'queued' as const, recipientCount: 12, queuedAt: now, updatedAt: now }); return structuredClone(item) }
  async listCampaignDeliveries(id: string, page = 1, perPage = 20) { const item = findCampaign(id); const sent = item.status === 'completed' ? item.recipientCount : 0; const failed = item.status === 'failed' || item.status === 'completed_with_failures' ? 1 : 0; return { items: [], page, perPage, total: sent + failed, campaignStatus: item.status, summary: { total: sent + failed, pending: 0, processing: 0, submitted: 0, sent, failed, retryableFailed: failed, suppressed: 0 } } }
  async retryFailedCampaignDeliveries(id: string) { const item = findCampaign(id); Object.assign(item, { status: 'queued' as const, updatedAt: now }); return structuredClone(item) }
  async listCampaignSchedules() { return structuredClone(campaignSchedules) }
  async getCampaignSchedule(id: string) { return structuredClone(findCampaignSchedule(id)) }
  async previewCampaignScheduleTranslation(id: string, version: number, targetLocale: CampaignTranslationTargetLocale, replaceExisting: boolean): Promise<TranslationPreview> {
    return previewCampaignSource(findCampaignSchedule(id), version, targetLocale, replaceExisting)
  }
  async createCampaignSchedule(input: Omit<CampaignScheduleInput, 'enabled'>) { const item: CampaignSchedule = { ...structuredClone(input), id: crypto.randomUUID(), version: 1, enabled: true, nextRunAt: input.runAt ?? now, lastRunAt: null, createdBy: 'admin-1', createdAt: now, updatedAt: now }; campaignSchedules.unshift(item); return structuredClone(item) }
  async updateCampaignSchedule(id: string, input: CampaignScheduleInput) { const item = findCampaignSchedule(id); Object.assign(item, structuredClone(input), { version: (item.version ?? 0) + 1, nextRunAt: input.enabled ? input.runAt ?? now : null, updatedAt: now }); return structuredClone(item) }
  async deleteCampaignSchedule(id: string) { findCampaignSchedule(id); campaignSchedules = campaignSchedules.filter((value) => value.id !== id) }
  async listBulletinWatermarkVersions(_issueId: string, _signal?: AbortSignal): Promise<import('./cms-api').BulletinWatermarkVersion[]> { return [] }
  async listBulletinWatermarkInvestigations(params: {cursor?: string; limit?: number; signal?: AbortSignal} = {}): Promise<import('./cms-api').BulletinWatermarkInvestigationPage> {
    const start = params.cursor ? Math.max(0, bulletinInvestigations.findIndex((item) => item.id === params.cursor) + 1) : 0
    const limit = params.limit ?? 50
    const items = bulletinInvestigations.slice(start, start + limit)
    return {items: structuredClone(items), nextCursor: start + limit < bulletinInvestigations.length ? items.at(-1)?.id : undefined}
  }
  async createBulletinWatermarkInvestigation(input: import('./cms-api').BulletinWatermarkInvestigationInput, _files: Blob[], _key: string, _signal?: AbortSignal): Promise<{id: string}> {
    const issue = findBulletin(input.issueId)
    const id = crypto.randomUUID()
    bulletinInvestigations.unshift({id, requestedIssue: {issueId: issue.id, issueNumber: issue.issueNumber, issueDate: issue.issueDate}, resolvedLocale: 'zh-Hant', resolvedRevision: 1, status: 'queued', createdAt: new Date().toISOString(), submittedBy: {id: 'admin-1', available: true, displayName: 'HHC Admin', email: 'admin@alive.org.tw'}})
    return {id}
  }
  async getBulletinWatermarkInvestigation(_id: string, _signal?: AbortSignal): Promise<import('./cms-api').BulletinWatermarkInvestigation> { throw new CmsApiError(404, 'not_found', 'No synthetic investigation') }
  async lookupBulletinWatermark(_code: string, _signal?: AbortSignal): Promise<import('./cms-api').BulletinWatermarkLookup> { throw new CmsApiError(404, 'watermark_not_found', 'No synthetic issuance record') }
  async lookupRecordingWatermark(_input: import('./cms-api').RecordingWatermarkLookupInput, _signal?: AbortSignal): Promise<import('./cms-api').RecordingWatermarkLookup> { throw new CmsApiError(404, 'watermark_not_found', 'No synthetic issuance record') }
  async listBulletins(params: { page?: number; pageSize?: number; status?: BulletinStatus; query?: string; signal?: AbortSignal } = {}) {
    const query = params.query?.toLocaleLowerCase()
    const filtered = bulletins.filter((item) => (!params.status || item.status === params.status) && (!query || String(item.issueNumber).includes(query) || item.versions.some((version) => `${version.title} ${version.subtitle}`.toLocaleLowerCase().includes(query))))
    const page = params.page ?? 1
    const pageSize = params.pageSize ?? 20
    const start = (page - 1) * pageSize
    return { data: structuredClone(filtered.slice(start, start + pageSize)), meta: { page, pageSize, total: filtered.length } }
  }
  async getBulletin(id: string) {
    const issue=findBulletin(id)
    if((issue.issueNumber??0)>=1739){
      const readEdition=async(contentLocale:'zh-Hant'|'zh-Hans')=>{
        try{return await this.onlineBulletins.getOnlineBulletinState({issueId:id,series:'general',contentLocale})}
        catch(error){if(error instanceof Error&&'status' in error&&error.status===404)return null;throw error}
      }
      const [source,target]=await Promise.all([readEdition('zh-Hant'),readEdition('zh-Hans')])
      const channels={pdf:issue.versions.some(v=>v.series==='general'&&v.locale==='zh-Hant'&&v.status==='published'),traditional:Boolean(source?.publishedRevision),simplified:Boolean(target?.publishedRevision)}
      const anyPublished=Object.values(channels).some(Boolean),newDraft=issue.versions.some(v=>v.series==='general'&&v.locale==='zh-Hant'&&v.status==='draft')
      issue.publicationOutcome={commandToken:'a'.repeat(64),status:Object.values(channels).every(Boolean)?'published':source?.automation?.autoPublish?'preparing':anyPublished&&!newDraft?'published':'draft',availability:channels,current:channels,...(!source?.automation?.autoPublish&&(!anyPublished||newDraft)&&!Object.values(channels).every(Boolean)&&issue.versions.some(v=>v.pdfAssetId)?{nextAction:'publish' as const}:{})}
      issue.deletion=Object.values(channels).some(Boolean)?{allowed:false,reason:'published'}:{allowed:true}
    }
    return structuredClone(issue)
  }
  async previewBulletinNotification(id: string, series: BulletinSeries): Promise<BulletinNotificationPreview> {
    const issue = findBulletin(id)
    const versions = issue.versions.filter((item) => item.series === series && item.status === 'published')
    if (!versions.length) throw new CmsApiError(409, 'bulletin_series_not_published', 'The bulletin series is not published.')
    const translations = Object.fromEntries(versions.map((item) => [item.locale, { subject: `${item.title} 已發布`, body: item.subtitle || item.title, clickBehavior: 'url' as const, actionUrl: `/${item.locale}/literature-ministry` }]))
    return { name: `${series === 'general' ? 'Weekly bulletin' : 'Children weekly bulletin'} ${issue.issueNumber ?? ''}`.trim(), series, hasPreviousNotification: false, notifications: [{ channel: 'email', audienceType: 'bulletin_members', translations }, { channel: 'web_push', audienceType: 'bulletin_members', translations }] }
  }
  async submitBulletinNotification(id: string, series: BulletinSeries, _key: string) {
    findBulletin(id)
    return { issueId: id, series, notificationGeneration: 1 }
  }
  async submitCustomNotifications() {}
  async previewBulletinTranslation(id: string, version: number, targetLocale: BulletinTranslationTargetEdition, replaceExisting: boolean): Promise<TranslationPreview> {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new CmsApiError(412, 'version_mismatch', 'Translation preview unavailable.')
    if (issue.versions.some((item) => item.series === 'general' && item.locale === targetLocale) && !replaceExisting) throw new CmsApiError(409, 'translation_exists', 'Translation preview unavailable.')
    const source = issue.versions.find((item) => item.series === 'general' && item.locale === 'zh-Hant')
    if (!source) throw new CmsApiError(409, 'translation_source_missing', 'Translation preview unavailable.')
    return { sourceLocale: 'zh-Hant', targetLocale, sourceVersion: version, translation: { title: `${source.title} (${targetLocale})`, subtitle: source.subtitle } }
  }
  async createBulletin(issueNumber: number, issueDate: string) {
    const existing = bulletins.find((item) => item.issueDate === issueDate)
    if (existing) return structuredClone(existing)
    const issue: BulletinIssue = { id: `bulletin-${issueDate}`, issueNumber, issueDate, status: 'draft', version: 1, createdBy: 'admin-1', updatedBy: 'admin-1', createdAt: now, updatedAt: now, versions: [] }
    bulletins.unshift(issue)
    return structuredClone(issue)
  }
  async updateBulletinPublication(id:string, version:number, input:BulletinPublicationUpdateInput, _key:string, _signal?:AbortSignal) {
    const issue=findBulletin(id)
    if(issue.version!==version)throw new Error('version_conflict')
    if(input.action==='publish'&&(await this.getBulletin(id)).publicationOutcome?.nextAction!=='publish')throw new CmsApiError(409,'state_changed','No new draft to publish.')
    if(input.metadata){
      Object.assign(issue,{issueNumber:input.metadata.issueNumber,issueDate:input.metadata.issueDate})
      const source=issue.versions.find(v=>v.series==='general'&&v.locale==='zh-Hant')
      if(source)Object.assign(source,{title:input.metadata.title,subtitle:input.metadata.subtitle})
    }
    issue.version++
    const selector={issueId:id,series:'general',contentLocale:'zh-Hant'} as const
    const state=await this.onlineBulletins.getOnlineBulletinState(selector)
    await this.onlineBulletins.startOnlineBulletinExtraction(selector,state.version,{canonicalVersion:issue.version,retry:false,autoPublish:true,notifySubscribers:false})
    const current=await this.getBulletin(id)
    return {issue:current,outcome:current.publicationOutcome!}
  }
  async updateBulletin(id: string, version: number, issueNumber: number, issueDate: string) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    Object.assign(issue, { issueNumber, issueDate, version: issue.version + 1, updatedAt: now })
    return structuredClone(issue)
  }
  async createBulletinUpload(id: string, input: BulletinEdition, _key: string, _signal?: AbortSignal): Promise<CreatedBulletinUpload> {
    findBulletin(id)
    return { asset: { id: `asset-${id}-${input.series}-${input.locale}` }, uploadTarget: { url: 'mock://upload', method: 'PUT', headers: {}, expiresAt: now } }
  }
  async uploadFile(_target: UploadTarget, _file: File) {}
  async completeBulletinUpload(id: string, assetId: string, version: number, input: CompleteBulletinUploadInput, _signal?: AbortSignal) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    const existing = issue.versions.find((item) => item.series === input.series && item.locale === input.locale)
    const next = { id: existing?.id ?? `version-${assetId}`, issueId: id, series: input.series, locale: input.locale, title: input.title, subtitle: input.subtitle, pdfAssetId: assetId, pdfFileName: input.fileName, status: 'draft' as const, version: (existing?.version ?? 0) + 1, createdAt: existing?.createdAt ?? now, updatedAt: now }
    issue.versions = [...issue.versions.filter((item) => item.series !== input.series || item.locale !== input.locale), next]
    issue.status = 'draft'
    issue.version++
    if(input.series==='general'&&input.locale==='zh-Hant'&&(issue.issueNumber??0)>=1739){
      const selector={issueId:id,series:'general',contentLocale:'zh-Hant'} as const
      const state=await this.onlineBulletins.getOnlineBulletinState(selector)
      await this.onlineBulletins.startOnlineBulletinExtraction(selector,state.version,{canonicalVersion:issue.version,retry:false,autoPublish:input.autoPublish??false,notifySubscribers:false})
    }
    return structuredClone(issue)
  }
  async updateBulletinVersion(id: string, edition: BulletinEdition, version: number, title: string, subtitle: string) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    const localized = issue.versions.find((item) => item.series === edition.series && item.locale === edition.locale)
    if (!localized) throw new Error('not_found')
    localized.title = title
    localized.subtitle = subtitle
    localized.version++
    issue.version++
    issue.status = 'draft'
    return structuredClone(issue)
  }
  async deleteBulletinVersion(id: string, edition: BulletinEdition, version: number) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    issue.versions = issue.versions.filter((item) => item.series !== edition.series || item.locale !== edition.locale)
    issue.version++
    issue.status = 'draft'
    return structuredClone(issue)
  }
  async getBulletinAssetStatus(_id: string, assetId: string) { return { id: assetId, uploadStatus: 'completed' as const, scanStatus: 'clean' as const, processingStatus: 'not_required' as const, retryable: false } }
  async retryBulletinAssetScan(_id: string, assetId: string) { return { id: assetId, uploadStatus: 'completed' as const, scanStatus: 'pending' as const, processingStatus: 'not_required' as const, retryable: false } }
  async publishBulletin(id: string, version: number, edition: BulletinEdition, _options?:BulletinPublishOptions) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    const localized = issue.versions.find((item) => item.series === edition.series && item.locale === edition.locale)
    if (!localized) throw new Error('not_publishable')
    if(_options?.onlinePublication==='pdf_only')await this.onlineBulletins.cancelPendingAutomaticPublication(id,_options.onlineVersion)
    if(_options?.onlinePublication==='pdf_only'&&localized.status==='published'){
      // Synthetic completed outcome only; production verifies historical workflow proof transactionally.
      issue.version++
      return {id:`workflow-${id}-${edition.series}-${edition.locale}`,status:'completed'}
    }
    issue.version++
    issue.status = 'publishing'
    localized.status = 'publishing'
    localized.workflowStatus = 'waiting_asset_scan'
    return { id: `workflow-${id}-${edition.series}-${edition.locale}`, status: 'waiting_asset_scan' }
  }
  async unpublishBulletin(id: string, version: number, edition: BulletinEdition, options?:{unpublishOnline:true;onlineVersion:number}) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    if(options?.unpublishOnline) await this.onlineBulletins.unpublishOnlineBulletin({issueId:id,series:'general',contentLocale:'zh-Hant'},options.onlineVersion,{canonicalVersion:version})
    const localized = issue.versions.find((item) => item.series === edition.series && item.locale === edition.locale)
    if (!localized) throw new Error('not_publishable')
    localized.status = 'unpublishing'
    localized.workflowStatus = 'revoke_pending'
    issue.version++
    issue.status = 'unpublishing'
    return structuredClone(issue)
  }
  async deleteBulletin(id: string, version: number) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    if (issue.status !== 'draft' && issue.status !== 'unpublished') throw new Error('not_deletable')
    bulletins = bulletins.filter((item) => item.id !== id)
  }
  async listBulletinRevisions(id: string) {
    const issue = findBulletin(id)
    return [{ version: issue.version, snapshot: structuredClone(issue), createdBy: issue.updatedBy, createdAt: issue.updatedAt }]
  }
  async restoreBulletinRevision(id: string, _revision: number, version: number) {
    const issue = findBulletin(id)
    if (issue.version !== version) throw new Error('version_conflict')
    issue.version++
    issue.status = 'draft'
    return structuredClone(issue)
  }
  async listContent(module: ContentModule, params: {
    kind?: 'general' | 'statement'
    page?: number
    pageSize?: number
    query?: string
    status?: ContentStatus
    sort?: 'updatedAt' | 'displayDate' | 'eventDate' | 'title' | 'languages' | 'status' | 'youtubeVideoId' | 'homeEligible'
    direction?: 'asc' | 'desc'
  } = {}) {
    const query = params.query?.toLocaleLowerCase()
    const filtered = contentItems.filter((item) =>
      item.module === module && (!params.kind || (item.kind ?? 'general') === params.kind) &&
      (!params.status || item.status === params.status) &&
      (!query || item.translations.some((translation) =>
        [translation.title, translation.summary, translation.body].some((value) => value?.toLocaleLowerCase().includes(query)),
      )),
    )
    const page = params.page ?? 1
    const pageSize = params.pageSize ?? 20
    return { data: structuredClone(filtered.slice((page - 1) * pageSize, page * pageSize)), meta: { page, pageSize, total: filtered.length } }
  }
  async getContent(module: ContentModule, id: string) { return structuredClone(findContent(module, id)) }
  async previewContentTranslation(module: ContentModule, id: string, version: number, targetLocale: TranslationTargetLocale, replaceExisting: boolean, fields?: Record<string, string>): Promise<TranslationPreview> {
    const item = findContent(module, id)
    if (item.version !== version) throw new CmsApiError(412, 'version_mismatch', 'Translation preview unavailable.')
    if (item.translations.some((value) => value.locale === targetLocale) && !replaceExisting) throw new CmsApiError(409, 'translation_exists', 'Translation preview unavailable.')
    const source = item.translations.find((value) => value.locale === 'zh-Hant')
    if (!source) throw new CmsApiError(409, 'translation_source_missing', 'Translation preview unavailable.')
    const translation: Record<string, string> = module === 'pages' && fields
      ? Object.fromEntries(Object.entries(fields).map(([path, value]) => [path, `${value} (${targetLocale})`]))
      : module === 'news'
      ? { title: `${source.title} (${targetLocale})`, body: source.body ?? '', imageAlt: source.imageAlt ?? '' }
      : module === 'history' ? { title: `${source.title} (${targetLocale})`, body: source.body ?? '' } : { title: `${source.title} (${targetLocale})` }
    return { sourceLocale: 'zh-Hant', targetLocale, sourceVersion: version, translation }
  }
  async createContent(module: Exclude<ContentModule, 'locations' | 'pages'>, input: ContentWriteInput) {
    const item = { ...structuredClone(input), slug: input.slug || `${module}-${crypto.randomUUID()}`, id: `${module}-${crypto.randomUUID()}`, module, status: 'draft', version: 1, isPublished: false, createdBy: 'admin-1', updatedBy: 'admin-1', createdAt: now, updatedAt: now } as ContentItem
    contentItems.unshift(item)
    bumpParentPage(module)
    return structuredClone(item)
  }
  async updateContent(module: Exclude<ContentModule, 'locations' | 'pages'>, id: string, version: number, input: ContentWriteInput) {
    const item = findContent(module, id)
    if (item.version !== version) throw new Error('precondition_failed')
    Object.assign(item, structuredClone(input), { status: 'draft', version: item.version + 1, updatedAt: now })
    bumpParentPage(module)
    return structuredClone(item)
  }
  async updatePage(id: string, version: number, input: PageWriteInput) { const item = findContent('pages', id); if (item.version !== version) throw new Error('precondition_failed'); const next = structuredClone(input); Object.assign(item, next, { translations: next.translations.map((translation) => ({ ...translation, title: translation.bodyJson.data.heroTitle })), status: 'draft', version: item.version + 1, updatedAt: now }); return structuredClone(item) }
  async publishContent(module: PublicationContentModule, id: string, version: number, _notification?: StatementNotificationRequest) {
    const item = await this.changeContentStatus(module, id, version, 'published')
    return item
  }
  async endStatementPopup(id: string, version: number) {
    const item = findContent('news', id)
    if (item.version !== version || item.status !== 'published') throw new Error('draft_changes_present')
    item.popupEndsAt = new Date().toISOString()
    return this.changeContentStatus('news', id, version, 'published')
  }
  async unpublishContent(module: PublicationContentModule, id: string, version: number) { return this.changeContentStatus(module, id, version, 'unpublished') }
  async deleteContent(module: Exclude<ContentModule, 'pages'>, id: string, version: number) {
    const item = findContent(module, id)
    if (item.version !== version) throw new Error('precondition_failed')
    if ((module === 'history' || module === 'videos') && item.isPublished) Object.assign(item, { status: 'pending_removal' as const, version: item.version + 1, updatedAt: now })
    else contentItems = contentItems.filter((value) => value.id !== id)
    bumpParentPage(module)
  }
  async listContentRevisions(module: ContentModule, id: string) { const item = findContent(module, id); return [{ version: item.version, snapshot: structuredClone(item), createdBy: item.updatedBy, createdAt: item.updatedAt }] }
  async restoreContentRevision(module: PublicationContentModule, id: string, _revision: number, version: number) { return this.changeContentStatus(module, id, version, 'draft') }
  async createNewsCoverUpload(id: string, input: { usage?: 'detail' | 'home' | 'inline' }) { findContent('news', id); const usage = input.usage ?? 'detail'; const assetId = `${usage}-cover-${id}`; newsImageUsages.set(assetId, usage); return { asset: { id: assetId }, uploadTarget: { url: 'mock://upload', method: 'PUT', headers: {}, expiresAt: now } } }
  async completeNewsCoverUpload(id: string, assetId: string, version: number) { const item = findContent('news', id); if (item.version !== version) throw new Error('precondition_failed'); if (newsImageUsages.get(assetId) === 'home') item.homeCoverAssetId = assetId; else if (newsImageUsages.get(assetId) === 'detail') item.coverAssetId = assetId; item.version++; item.status = 'draft'; return structuredClone(item) }
  async previewStatementInlineImage(id: string, assetId: string) { findContent('news', id); if (newsImageUsages.get(assetId) !== 'inline') throw new Error('Image not found.'); return new Blob(['mock image'], { type: 'image/png' }) }
  async getNewsCoverStatus(_id: string, assetId: string) { return { id: assetId, uploadStatus: 'completed' as const, scanStatus: 'clean' as const, processingStatus: 'ready' as const, retryable: false } }
  async retryNewsCoverScan(_id: string, assetId: string) { return { id: assetId, uploadStatus: 'completed' as const, scanStatus: 'pending' as const, processingStatus: 'pending' as const, retryable: false } }
  async createHomeBannerUpload(id: string) { findContent('pages', id); return { asset: { id: `banner-${id}` }, uploadTarget: { url: 'mock://upload', method: 'PUT' as const, headers: {}, expiresAt: now } } }
  async completeHomeBannerUpload(id: string, assetId: string, version: number) { const item = findContent('pages', id); if (item.version !== version) throw new Error('precondition_failed'); item.bannerAssetId = assetId; item.version++; item.status = 'draft'; return structuredClone(item) }
  async getHomeBannerStatus(_id: string, assetId: string) { return { id: assetId, uploadStatus: 'completed' as const, scanStatus: 'clean' as const, processingStatus: 'not_required' as const, retryable: false } }
  async retryHomeBannerScan(_id: string, assetId: string) { return { id: assetId, uploadStatus: 'completed' as const, scanStatus: 'pending' as const, processingStatus: 'not_required' as const, retryable: false } }
  private async changeContentStatus(module: PublicationContentModule, id: string, version: number, status: ContentStatus) {
    const item = findContent(module, id)
    if (item.version !== version) throw new Error('precondition_failed')
    if (item.kind === 'statement' && status === 'published') {item.publishedPopupStartsAt = item.popupStartsAt; item.publishedPopupEndsAt = item.popupEndsAt}
    item.status = status
    item.version++
    item.isPublished = status === 'published' ? true : status === 'unpublished' ? false : item.isPublished
    item.publishedVersion = item.isPublished ? item.version : undefined
    item.updatedAt = now
    if (module === 'pages' && status === 'published' && (item.pageKey === 'home' || item.pageKey === 'about')) publishGroup(item.pageKey)
    return structuredClone(item)
  }
}

function bumpParentPage(module: ContentModule) {
  const pageKey = module === 'videos' ? 'home' : module === 'history' ? 'about' : null
  if (!pageKey) return
  const page = findContent('pages', `page-${pageKey}`)
  Object.assign(page, { status: 'draft' as const, version: page.version + 1, updatedAt: now })
}

function publishGroup(pageKey: 'home' | 'about') {
  const module = pageKey === 'home' ? 'videos' : 'history'
  for (const child of contentItems.filter((item) => item.module === module)) {
    child.version++
    child.updatedAt = now
    if (child.status === 'pending_removal') {
      child.status = 'unpublished'
      child.isPublished = false
      child.publishedVersion = undefined
    } else if (child.status !== 'unpublished') {
      child.status = 'published'
      child.isPublished = true
      child.publishedVersion = child.version
    }
  }
}

function findBulletin(id: string) {
  const issue = bulletins.find((item) => item.id === id)
  if (!issue) throw new Error('Bulletin not found')
  return issue
}
function findContent(module: ContentModule, id: string) {
  const item = contentItems.find((value) => value.module === module && value.id === id)
  if (!item) throw new Error('Content not found')
  return item
}
function findCampaign(id: string) { const item = campaigns.find((value) => value.id === id); if (!item) throw new Error('Campaign not found'); return item }
function findCampaignSchedule(id: string) { const item = campaignSchedules.find((value) => value.id === id); if (!item) throw new Error('Schedule not found'); return item }
function findChurchUnit(id: string) { const item = churchUnits.find((value) => value.id === id); if (!item) throw new Error('Church unit not found'); return item }
function findOperationsResource(id: string) { const item = operationsResources.find((value) => value.id === id); if (!item) throw new Error('Operations resource not found'); return item }
function findMockOperationItem<T extends { id: string }>(items: readonly T[], id: string) {
  const item = items.find((candidate) => candidate.id === id)
  if (!item) throw new OperationsApiError(404, 'not_found')
  return item
}
function saveMockRoster(id: string, version: number, input: BookingRosterInput, previous?: BookingRoster): BookingRoster {
  const resourceIds = input.resourceIds ?? previous?.resourceIds ?? []
  const resources = resourceIds.map(resourceId => {
    const resource = findOperationsResource(resourceId)
    if (!previous?.resourceIds.includes(resourceId) && (resource.status !== 'active' || mockResourceSettings(resource).audience !== 'designated')) {
      throw new OperationsApiError(409, 'resource_ineligible')
    }
    return { id: resource.id, name: resource.name }
  })
  const members = input.memberIds.map(memberId => {
    const member = findMockOperationItem(mockBatchMembers, memberId)
    return { id: member.id, displayName: member.account.displayName }
  })
  const roster = { id, version, name: input.name, members, memberIds: [...input.memberIds], memberCount: members.length, resources, resourceIds: [...resourceIds] }
  bookingRosters.set(id, roster)
  return roster
}

function mockResourceSettings(resource: OperationsResource): ReservationSettings {
  return reservationSettings.get(resource.id) ?? { resourceId: resource.id, enabled: resource.reservationEnabled ?? false, approvalMode: resource.approvalMode, version: resource.version, audience: resource.kind === 'vehicle' ? 'designated':'members', designatedMemberIds: [], nonmemberLimit: 2 }
}
function requireOperationVersion(item: { version: number }, version: number) {
  if (item.version !== version) throw new OperationsApiError(412, 'version_mismatch')
}
type MockInterval = Pick<ResourceMaintenanceBlock, 'resourceId' | 'startsAt' | 'endsAt' | 'recurrence' | 'excludedDates'>

function mockIntervalsOverlap(left: MockInterval, right: MockInterval) {
  if (left.resourceId !== right.resourceId) return false
  if (left.recurrence !== 'weekly' && right.recurrence !== 'weekly') {
    return Date.parse(left.startsAt) < Date.parse(right.endsAt) && Date.parse(right.startsAt) < Date.parse(left.endsAt)
  }
  // Finite exceptions cannot remove the overlap of two repeating series.
  // For two weekly rules, test the later rule's first occurrence against the earlier series.
  const leftIsSeries = left.recurrence === 'weekly' &&
    (right.recurrence !== 'weekly' || Date.parse(left.startsAt) <= Date.parse(right.startsAt))
  const [series, window] = leftIsSeries ? [left, right] : [right, left]
  // Map each Taipei wall time to a uniform calendar axis for whole-week arithmetic.
  const civil = (value: string) => toCalendarDateTime(fromDate(new Date(value), 'Asia/Taipei')).toDate('UTC').getTime()
  const first = civil(series.startsAt)
  const duration = civil(series.endsAt) - first
  const windowStart = civil(window.startsAt)
  const windowEnd = civil(window.endsAt)
  const week = 7 * 24 * 60 * 60 * 1000
  const firstWeek = Math.max(0, Math.floor((windowStart - first) / week))
  for (let offset = firstWeek; first + offset * week < windowEnd; offset++) {
    const occurrenceEnd = first + offset * week + duration
    const date = taipeiDate(new Date(series.startsAt)).add({ weeks: offset }).toString()
    if (occurrenceEnd > windowStart && (window.recurrence === 'weekly' || !series.excludedDates?.includes(date))) return true
  }
  return false
}

function mockReviewProjection(item: ResourceReservation) {
  const pending = item.status === 'requested' || Boolean(item.pendingReschedule)
  return structuredClone({ ...item, canReview:item.canReview ?? true, hasConflict: pending && mockTimeOccupied({ ...item, ...item.pendingReschedule }, item.id) })
}
function mockTimeOccupied(input: MockInterval, skipID = '') {
  return resourceReservations.some(item => item.id !== skipID && item.status === 'approved' && mockIntervalsOverlap(input, item))
    || resourceMaintenance.some(item => item.status === 'active' && mockIntervalsOverlap(input, item))
}
function checkMockBusyTime(input: MockInterval, skipID = '') {
  if (mockTimeOccupied(input, skipID)) {
    throw new OperationsApiError(409, 'resource_time_conflict')
  }
}
function transitionMockReservation(id: string, version: number, status: 'approved' | 'rejected' | 'cancelled') {
  const reservation = findMockOperationItem(resourceReservations, id)
  requireOperationVersion(reservation, version)
  if (reservation.status !== 'requested' && !(reservation.status === 'approved' && (status === 'cancelled' || reservation.pendingReschedule))) {
    throw new OperationsApiError(400, 'invalid_request')
  }
  const proposed = reservation.pendingReschedule
  if (status === 'approved') {
    checkMockBusyTime({...reservation,...proposed}, reservation.id)
    if (proposed) Object.assign(reservation, proposed)
  }
  delete reservation.pendingReschedule
  if (proposed && status === 'rejected') status = 'approved'
  const updatedAt = new Date().toISOString()
  Object.assign(reservation, { status, version: version + 1, updatedAt })
  if (status !== 'cancelled') Object.assign(reservation, { decidedBy: 'mock-admin', decidedAt: updatedAt })
  return structuredClone(reservation)
}
function findMeeting(id: string) { const item = meetings.find((value) => value.id === id); if (!item) throw new Error('Meeting not found'); return item }
function requireVersion(item: { version: number }, version: number) { if (item.version !== version) throw new CmsApiError(412, 'version_mismatch', 'The item changed.') }
function statusForAction(action: OperationsStatusAction) { return action === 'pause' ? 'paused' as const : action === 'archive' ? 'archived' as const : 'active' as const }
function previewCampaignSource(item: Campaign | CampaignSchedule, version: number, targetLocale: CampaignTranslationTargetLocale, replaceExisting: boolean): TranslationPreview {
  if (item.version !== version) throw new CmsApiError(412, 'version_mismatch', 'Translation preview unavailable.')
  if (item.translations[targetLocale] && !replaceExisting) throw new CmsApiError(409, 'translation_exists', 'Translation preview unavailable.')
  const source = item.translations['zh-Hant']
  if (!source) throw new CmsApiError(409, 'translation_source_missing', 'Translation preview unavailable.')
  return { sourceLocale: 'zh-Hant', targetLocale, sourceVersion: version, translation: { subject: `${source.subject} (${targetLocale})`, body: source.body } }
}
