import { beforeEach, describe, expect, it } from 'vitest'

import type { ContentWriteInput, PageWriteInput } from './cms-api'
import { MockCmsApi, resetMockCmsApi } from './mock-cms-api'

describe('MockCmsApi booking facilities', () => {
  beforeEach(resetMockCmsApi)

  it('omits cleared capacity on reads and keeps it on unrelated edits', async () => {
    const api = new MockCmsApi()
    const room = { key: 'room-a', name: 'Room A', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public' } as const
    const created = await api.createOperationsResource({ ...room, capacity: null })
    expect(created).not.toHaveProperty('capacity')
    const saved = await api.updateOperationsResource(created.id, created.version, { ...room, capacity: 20 })
    const edited = await api.updateOperationsResource(saved.id, saved.version, { ...room, locationLabel: '2F' })
    expect(edited.capacity).toBe(20)
    await api.updateOperationsResource(edited.id, edited.version, { ...room, capacity: null })
    expect(await api.getOperationsResource(edited.id)).not.toHaveProperty('capacity')
  })
})

describe('MockCmsApi fixed pages', () => {
  beforeEach(resetMockCmsApi)

  it('returns issue availability when a manual upload has no online editions',async()=>{
    const api=new MockCmsApi(),issue=await api.createBulletin(1749,'2099-01-18')
    await api.completeBulletinUpload(issue.id,'private-source',issue.version,{series:'general',locale:'zh-Hant',title:'Synthetic',subtitle:'',fileName:'synthetic.pdf',mimeType:'application/pdf',sizeBytes:100,checksumSha256:'a'.repeat(64),autoPublish:false,notifySubscribers:false})
    expect((await api.getBulletin(issue.id)).publicationOutcome?.availability).toEqual({pdf:false,traditional:false,simplified:false})
  })

  it('models PDF-only plan cancellation on a published PDF without requeueing its publication',async()=>{
    const api=new MockCmsApi(),issue=await api.createBulletin(1749,'2099-01-18')
    await api.completeBulletinUpload(issue.id,'synthetic-published-source',issue.version,{series:'general',locale:'zh-Hant',title:'Synthetic',subtitle:'',fileName:'synthetic.pdf',mimeType:'application/pdf',sizeBytes:100,checksumSha256:'a'.repeat(64),autoPublish:true,notifySubscribers:false})
    const before=await api.getBulletin(issue.id),selector={issueId:issue.id,series:'general',contentLocale:'zh-Hant'} as const,online=await api.onlineBulletins.getOnlineBulletinState(selector)
    expect(before.versions[0]?.status).toBe('published')
    const outcome=await api.publishBulletin(issue.id,before.version,{series:'general',locale:'zh-Hant'},{notifySubscribers:false,onlinePublication:'pdf_only',onlineVersion:online.version})
    const after=await api.getBulletin(issue.id),current=await api.onlineBulletins.getOnlineBulletinState(selector)
    expect(outcome.status).toBe('completed')
    expect(after.version).toBe(before.version+1)
    expect(after.status).toBe('published')
    expect(after.versions).toEqual(before.versions)
    expect(current.publishedRevision).toBe(online.publishedRevision)
    expect(current.automation?.autoPublish).toBe(false)
  })

  it('keeps inline statement images separate from news covers', async () => {
    const api = new MockCmsApi()
    const before = await api.getContent('news', 'news-1')
    const upload = await api.createNewsCoverUpload(before.id, { usage: 'inline' })
    const after = await api.completeNewsCoverUpload(before.id, upload.asset.id, before.version)

    expect(after.coverAssetId).toBe(before.coverAssetId)
    expect(after.homeCoverAssetId).toBe(before.homeCoverAssetId)
    expect(await api.previewStatementInlineImage(before.id, upload.asset.id)).toBeInstanceOf(Blob)
  })

  it('returns backend-shaped translation titles after updating a page', async () => {
    const api = new MockCmsApi()
    const item = await api.getContent('pages', 'page-home')
    const translations = item.translations.map(({ locale, bodyJson }) => ({
      locale, bodyJson: homeBody(bodyJson, `Changed ${locale}`),
    })) satisfies Extract<PageWriteInput, { pageTemplate: 'home.v2' }>['translations']

    const updated = await api.updatePage(item.id, item.version, {
      pageKey: 'home', pageTemplate: 'home.v2', routePath: '/', indexable: true, bannerAssetId: item.bannerAssetId,
      links: item.links!, locations: item.locations!, translations,
    })

    expect(updated.translations).toHaveLength(5)
    for (const translation of updated.translations) {
      if (!translation.bodyJson || !('data' in translation.bodyJson)) throw new Error('Expected page content')
      expect(translation.title).toBe(translation.bodyJson?.data.heroTitle)
    }
  })

  it('keeps published group children pending until Page publication and lets PUT cancel removal', async () => {
    const api = new MockCmsApi()
    const page = await api.getContent('pages', 'page-about')
    const history = await api.getContent('history', 'history-1')

    await api.deleteContent('history', history.id, history.version)
    const pending = await api.getContent('history', history.id)
    expect(pending.status).toBe('pending_removal')
    expect((await api.getContent('pages', page.id)).version).toBe(page.version + 1)

    const draft = await api.updateContent('history', pending.id, pending.version, contentInput(pending))
    expect(draft.status).toBe('draft')
    await api.deleteContent('history', draft.id, draft.version)

    const currentPage = await api.getContent('pages', page.id)
    await api.publishContent('pages', currentPage.id, currentPage.version)
    expect(await api.getContent('history', history.id)).toMatchObject({ status: 'unpublished', isPublished: false })
  })

  it('models meeting bindings, occurrence overrides, and optimistic versions', async () => {
    const api = new MockCmsApi()
    const [meeting] = await api.listMeetings()

    const updated = await api.updateMeeting(meeting.id, meeting.version, { key: meeting.key, name: 'Updated meeting', churchUnitId: meeting.churchUnitId, venueResourceId: meeting.venueResourceId, timezone: meeting.timezone, schedule: meeting.schedule, durationMinutes: meeting.durationMinutes, visibility: meeting.visibility })
    await api.replaceMeetingCollectionBindings(updated.id, updated.version, ['collection-2'])
    const current = await api.getMeeting(updated.id)
    await api.putMeetingOccurrenceOverride(current.id, '2026-09-06', current.version, { cancelled: true, reason: 'Typhoon' })

    const overridden = await api.getMeeting(current.id)
    expect(overridden.collectionIds).toEqual(['collection-2'])
    expect(overridden.overrides).toEqual([expect.objectContaining({ occurrenceDate: '2026-09-06', cancelled: true })])
    await expect(api.updateMeeting(current.id, 1, { key: current.key, name: current.name, churchUnitId: current.churchUnitId, venueResourceId: current.venueResourceId, timezone: current.timezone, schedule: current.schedule, durationMinutes: current.durationMinutes, visibility: current.visibility })).rejects.toMatchObject({ status: 412 })
  })

  it('provides representative bulletin investigation outcomes and queues new work', async () => {
    const api = new MockCmsApi()
    const initial = await api.listBulletinWatermarkInvestigations({limit: 2})

    expect(initial.items.map((item) => item.result)).toEqual(['matched', 'inconclusive'])
    expect(initial.nextCursor).toBe('investigation-inconclusive')

    const created = await api.createBulletinWatermarkInvestigation({issueId: 'bulletin-2026-07-13'}, [new File(['pdf'], 'weekly.pdf', {type: 'application/pdf'})], 'key-1')
    const current = await api.listBulletinWatermarkInvestigations()
    expect(current.items[0]).toMatchObject({id: created.id, status: 'queued', requestedIssue: {issueId: 'bulletin-2026-07-13'}})
  })
})

function contentInput(item: Awaited<ReturnType<MockCmsApi['getContent']>>): ContentWriteInput {
  return {
    eventDate: item.eventDate,
    detailLayout: item.detailLayout,
    translations: item.translations.map(({ locale, title, summary, body, dateLabel, imageAlt }) => ({ locale, title, summary, body, dateLabel, imageAlt })),
  }
}

function homeBody(bodyJson: Awaited<ReturnType<MockCmsApi['getContent']>>['translations'][number]['bodyJson'], heroTitle: string) {
  if (!bodyJson || !('template' in bodyJson) || bodyJson.template !== 'home.v2') throw new Error('Expected Home content')
  return { ...bodyJson, data: { ...bodyJson.data, heroTitle } }
}

describe('MockCmsApi weekly maintenance', () => {
  beforeEach(resetMockCmsApi)

  it('blocks later occurrences until the selected series is cancelled', async () => {
    const api = new MockCmsApi()
    const input = { resourceId: 'venue-classroom', reason: 'Synthetic', startsAt: '2099-01-02T15:30:00Z', endsAt: '2099-01-02T17:00:00Z', recurrence: 'weekly' } as const
    const weekly = await api.createResourceMaintenanceBlock(input, 'weekly')
    const nextWeek = { resourceId: input.resourceId, reason: 'Next week', startsAt: '2099-01-09T16:00:00Z', endsAt: '2099-01-09T16:15:00Z' }
    await expect(api.createResourceMaintenanceBlock(nextWeek, 'future')).rejects.toMatchObject({status: 409})
    await expect(api.createResourceMaintenanceBlock({...nextWeek, recurrence: 'weekly'}, 'second')).rejects.toMatchObject({status: 409})
    await api.createResourceMaintenanceBlock({...nextWeek, startsAt: input.endsAt, endsAt: '2099-01-02T18:00:00Z', recurrence:'weekly'}, 'adjacent')
    const opened = await api.releaseMaintenanceOccurrence(weekly.id, weekly.version, '2099-01-09')
    expect(opened.excludedDates).toEqual(['2099-01-09'])
    expect(await api.createResourceMaintenanceBlock(nextWeek, 'future')).toMatchObject(nextWeek)
    const later = {...nextWeek, startsAt:'2099-01-16T16:00:00Z', endsAt:'2099-01-16T16:15:00Z'}
    await expect(api.createResourceMaintenanceBlock(later, 'later')).rejects.toMatchObject({status: 409})
    await api.cancelResourceMaintenanceBlock(weekly.id, opened.version)
    expect(await api.createResourceMaintenanceBlock(later, 'later')).toMatchObject(later)
  })
})

it('projects the same newly occupied time slot in reservation details and the review queue', async () => {
  resetMockCmsApi()
  const api = new MockCmsApi()
  const [first, second] = await api.listResourceReservations({ status: 'requested' })
  await api.approveResourceReservation(first.id, first.version)
  expect(await api.getResourceReservation(second.id)).toMatchObject({ hasConflict: true })
  expect((await api.listResourceReservations()).find(item => item.id === second.id)).toMatchObject({ hasConflict: true })
})

it('keeps the mock queue scoped, redacted and consistent with vehicle decisions', async () => {
  resetMockCmsApi()
  const api = new MockCmsApi()
  const page = await api.getBookingQueue({view:'attention',limit:1,kind:'vehicle'})
  expect(page.items).toHaveLength(1)
  expect(page.items[0].reasons).toContain('vehicle_issue')
  expect(page.items[0]).not.toHaveProperty('purpose')
  expect(page.items[0].availableActions).not.toContain('release_return')
  await api.finishReturnAction(page.items[0].reservationId,'resolve-return')
  expect((await api.getBookingQueue({view:'attention',limit:1,kind:'vehicle'})).items).toEqual([])
  resetMockCmsApi()
})
