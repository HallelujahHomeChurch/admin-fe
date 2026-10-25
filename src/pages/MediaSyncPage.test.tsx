import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'

import { MediaSyncPage } from './MediaSyncPage'
import { AppLayout } from '../components/AppLayout'
import { MediaSyncApi } from '../lib/media-sync-api'

let currentAccessToken = 'access-token'
const getAccessToken = () => currentAccessToken
const refreshAccessToken = vi.fn(async () => {
  currentAccessToken = 'fresh-token'
  return currentAccessToken
})
const operationsApi = {
  listMeetingBindingSummaries: vi.fn().mockResolvedValue([]),
  listPublicMeetings: vi.fn().mockResolvedValue([]),
  getMeeting: vi.fn(),
}
const role = {
  id: '018f0000-0000-7000-8000-000000000002',
  type: 'role' as const,
  displayName: 'Worship Team',
}

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({
    operationsApi,
    getAccessToken,
    refreshAccessToken,
    logout: vi.fn(),
    profile: {
      id: 'admin-1',
      email: 'admin@example.test',
      first_name: 'Admin',
      last_name: 'User',
      permissions: ['*'],
    },
    operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'test' } },
  }),
}))

vi.mock('../auth/runtime-config', () => ({
  readRuntimeConfig: () => ({
    accountApiBaseUrl: '/api/account/v1',
    accountSiteUrl: 'https://account.example.test',
    hhcWebApiBaseUrl: '/api',
    publicSiteUrl: 'https://www.example.test',
  }),
}))

vi.mock('../preferences/locale-context', () => ({
  useLocale: () => ({
    locale: 'zh-Hant',
    messages: new Proxy({ retentionPeriod: '{days} 天', retentionRemaining: '剩餘 {days} 天', permanentRetention: '永久' }, {
      get: (target, key) => target[key as keyof typeof target] ?? String(key),
    }),
  }),
}))

describe('MediaSyncPage', () => {
  beforeEach(() => {
    currentAccessToken = 'access-token'
    refreshAccessToken.mockClear()
    operationsApi.listMeetingBindingSummaries.mockReset().mockResolvedValue([])
    operationsApi.listPublicMeetings.mockReset().mockResolvedValue([])
    operationsApi.getMeeting.mockReset()
    vi.spyOn(MediaSyncApi.prototype, 'bindingStatus').mockResolvedValue({ binding: null, pendingCode: null, settling: { inFlight: 0, uncertain: 0 }, blockedManualCount: 0, controlsEnabled: false })
    vi.spyOn(MediaSyncApi.prototype, 'listCollectionItems').mockResolvedValue({ items: [], hasMore: false })
    vi.spyOn(MediaSyncApi.prototype, 'collectionStatus').mockImplementation(async (_id, input) => ({ from: input.from, until: input.until, counts: { received: 0, processing: 0, awaiting_scan: 0, published: 0, failed: 0, cancelled: 0, tombstoned: 0 }, totalReceived: 0, lastPublishedAt: null, items: [], hasMore: false }))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  it.each(['create', 'rename'] as const)('guards duplicate %s submissions and retries the exact uncertain intent', async kind => {
    vi.spyOn(MediaSyncApi.prototype, 'listAllCollections').mockResolvedValue(kind === 'create' ? [] : [managedCollection([])])
    const write = kind === 'create'
      ? vi.spyOn(MediaSyncApi.prototype, 'createCollection')
      : vi.spyOn(MediaSyncApi.prototype, 'renameCollection')
    write.mockRejectedValueOnce(new Error('acknowledgement lost')).mockResolvedValue(collection('collection-1', 'Saved'))
    renderPage(kind === 'create' ? '/operations/media-sync' : '/operations/media-sync/collection-1')
    await userEvent.click(await screen.findByRole('button', {name: kind === 'create' ? 'createFirstMediaCollection' : 'rename'}))
    const input = screen.getByLabelText('mediaCollectionName')
    await userEvent.clear(input)
    await userEvent.type(input, 'Saved')
    const form = input.closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(write).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('alert')).toHaveTextContent('saveMediaSyncError')
    await userEvent.click(screen.getByRole('button', {name: 'save'}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1]).toEqual(write.mock.calls[0])
  })

  it('does not let a completed cancelled create close a replacement dialog', async () => {
    const list = vi.spyOn(MediaSyncApi.prototype, 'listAllCollections').mockResolvedValue([])
    let resolveCreate!: (value: ReturnType<typeof collection>) => void
    const write = vi.spyOn(MediaSyncApi.prototype, 'createCollection').mockImplementation(() => new Promise(resolve => { resolveCreate = resolve }))
    renderPage()
    await userEvent.click(await screen.findByRole('button', {name: 'createFirstMediaCollection'}))
    await userEvent.type(screen.getByLabelText('mediaCollectionName'), 'First')
    await userEvent.click(screen.getByRole('button', {name: 'save'}))
    expect(screen.getByLabelText('mediaCollectionName')).toBeDisabled()
    await userEvent.click(screen.getByRole('button', {name: 'cancel'}))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'discardChanges'}))
    await userEvent.click(screen.getByRole('button', {name: 'createFirstMediaCollection'}))
    await act(async () => resolveCreate(collection('collection-1', 'First')))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('mediaCollectionName')).toHaveValue('')
    expect(screen.getByLabelText('mediaCollectionName')).toBeEnabled()
    expect(write).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('loads collections and opens the focused collection creation flow', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ collections: [{ collection: {
        id: 'collection-1', namespace: 'line.group.media-sync', name: 'Sunday media', revision: 1,
        retentionDays: 14,
        createdAt: '2026-08-16T00:00:00.000Z', updatedAt: '2026-08-16T00:00:00.000Z',
      }, acls: [], binding: null }], hasMore: false }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)

    renderPage()
    expect(await screen.findByText('Sunday media')).toBeInTheDocument()
    expect(screen.queryByText('mediaSyncDescription')).not.toBeInTheDocument()
    const createButton = screen.getByRole('button', { name: 'createMediaCollection' })
    const toolbar = createButton.closest('.list-toolbar')
    expect(toolbar?.firstElementChild?.tagName).toBe('SPAN')
    expect(toolbar?.lastElementChild).toBe(createButton)
    await userEvent.click(createButton)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('mediaCollectionName')).toBeInTheDocument()
  })

  it('uses the refreshed token for the next independent request', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const token = new Headers(init?.headers).get('Authorization')
      if (token === 'Bearer access-token') return new Response(null, { status: 401 })
      return json({ collections: [{
        collection: collection('collection-1', 'Sunday media'), acls: [], binding: null,
      }], hasMore: false })
    })
    vi.stubGlobal('fetch', fetcher)

    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'manageMediaCollection Sunday media' }))
    await screen.findByRole('heading', { name: 'Sunday media', level: 1 })

    expect(refreshAccessToken).toHaveBeenCalledOnce()
    expect(fetcher.mock.calls.map(([, init]) => new Headers(init?.headers).get('Authorization'))).toEqual([
      'Bearer access-token',
      'Bearer fresh-token',
      'Bearer fresh-token',
    ])
  })

  it('shows compact linked meetings and one collection quick sync window', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ collections: [{ collection: collection('collection-1', 'Sunday media'), acls: [], binding: null }], hasMore: false })))
    operationsApi.listMeetingBindingSummaries.mockResolvedValue([{ id: 'meeting-1', key: 'sunday', name: 'Sunday Service', status: 'active', version: 1, collectionIds: ['collection-1'], nextOccurrence: { startsAt: '2026-09-06T02:00:00Z', endsAt: '2026-09-06T03:00:00Z', status: 'scheduled' } }])
    operationsApi.getMeeting.mockResolvedValue({ id: 'meeting-1', key: 'sunday', name: 'Sunday Service', collectionIds: ['collection-1'], status: 'active', nextOccurrence: { startsAt: '2026-09-06T02:00:00Z', endsAt: '2026-09-06T04:00:00Z', status: 'scheduled' } })
    operationsApi.listPublicMeetings.mockResolvedValue([{ key: 'sunday', nextOccurrence: { startsAt: '2026-09-06T02:00:00Z' } }])

    renderPage('/operations/media-sync/collection-1')

    const card = (await screen.findByRole('heading', { name: 'linkedMeetings' })).closest('.media-sync-card') as HTMLElement
    expect(await within(card).findByRole('button', { name: 'remove Sunday Service' })).toBeInTheDocument()
    expect(within(card).queryByRole('link')).not.toBeInTheDocument()
    expect(within(card).queryByRole('searchbox')).not.toBeInTheDocument()
    expect(within(card).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(card).toHaveTextContent('mediaSyncQuickWindow')
    expect(operationsApi.listPublicMeetings).not.toHaveBeenCalled()
    expect(card).toHaveTextContent('2026')
  })

  it('loads every collection cursor page into one management list', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        collections: [{ collection: { ...collection('collection-1', 'First folder') }, acls: [], binding: null }],
        cursor: 'next',
        hasMore: true,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        collections: [{ collection: { ...collection('collection-2', 'Second folder') }, acls: [], binding: null }],
        hasMore: false,
      }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)

    renderPage()

    expect(await screen.findByText('First folder')).toBeInTheDocument()
    expect(screen.getByText('Second folder')).toBeInTheDocument()
    expect(fetcher.mock.calls.map(([input]) => String(input))).toEqual([
      '/api/line/media-sync/collections?limit=100',
      '/api/line/media-sync/collections?cursor=next&limit=100',
    ])
  })

  it.each([
    ['missing', [
      { collections: [{ collection: collection('collection-1', 'First folder'), acls: [], binding: null }], hasMore: true },
    ]],
    ['repeated', [
      { collections: [], cursor: 'same', hasMore: true },
      { collections: [], cursor: 'same', hasMore: true },
    ]],
  ] as const)('fails closed on a %s collection cursor', async (_kind, pages) => {
    const fetcher = vi.fn()
    for (const page of pages) fetcher.mockResolvedValueOnce(new Response(JSON.stringify(page), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)

    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('loadMediaSyncError')
    expect(fetcher).toHaveBeenCalledTimes(pages.length)
    expect(screen.queryByText('First folder')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows an actionable empty state instead of a blank table', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ collections: [], hasMore: false })))

    renderPage()

    expect(await screen.findByText('noMediaCollections')).toBeInTheDocument()
    expect(screen.getByText('noMediaCollectionsDescription')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'createFirstMediaCollection' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('filters the management list from the route search and exposes one clear manage action', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({
      collections: [
        { collection: collection('collection-1', 'Sunday media'), acls: [], binding: null },
        { collection: collection('collection-2', 'Youth media'), acls: [], binding: null },
      ],
      hasMore: false,
    })))

    renderPage('/operations/media-sync?q=Youth')

    expect(await screen.findByText('Youth media')).toBeInTheDocument()
    expect(screen.queryByText('Sunday media')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'manageMediaCollection Youth media' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'issueBindingCode Youth media' })).not.toBeInTheDocument()
  })

  it('separates status and group name for unbound, pending, and bound collections', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({
      collections: [
        { collection: collection('collection-1', 'Unbound'), acls: [], binding: null, pendingBinding: null },
        {
          collection: collection('collection-2', 'Pending'),
          acls: [],
          binding: null,
          pendingBinding: { expiresAt: '2026-08-16T01:00:00.000Z' },
        },
        {
          collection: collection('collection-3', 'Bound'),
          acls: [],
          binding: { groupId: 'group-1', groupDisplayName: 'Sunday group', boundAt: '2026-08-16T00:30:00.000Z' },
          pendingBinding: null,
        },
      ],
      hasMore: false,
    })))

    renderPage()

    const table = await screen.findByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'mediaSyncStatus' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'mediaSyncGroupName' })).toBeInTheDocument()
    const rows = within(table).getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('mediaSyncUnbound')).toBeInTheDocument()
    expect(within(rows[0]).getAllByRole('cell')[2]).toBeEmptyDOMElement()
    expect(within(rows[1]).getByText('mediaSyncPending')).toBeInTheDocument()
    expect(within(rows[1]).getAllByRole('cell')[2]).toBeEmptyDOMElement()
    expect(within(rows[2]).getByText('mediaSyncBound')).toBeInTheDocument()
    expect(within(rows[2]).getAllByRole('cell')[2]).toHaveTextContent('Sunday group')
  })

  it('uses the detail header search q to load matching media without a local search field', async () => {
    const listItems = vi.spyOn(MediaSyncApi.prototype, 'listCollectionItems').mockResolvedValue({ items: [], hasMore: false })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ collections: [{
      collection: collection('collection-1', 'Sunday media'), acls: [], binding: null,
    }], hasMore: false })))

    renderPage('/operations/media-sync/collection-1', true)

    await screen.findByRole('heading', { name: 'Sunday media', level: 1 })
    await userEvent.click(screen.getByRole('button', { name: 'searchMediaLibrary' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'searchMediaLibrary' }), 'choir')

    await waitFor(() => expect(listItems).toHaveBeenLastCalledWith('collection-1', {
      query: 'choir', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal),
    }), { timeout: 2_000 })
    expect(screen.queryAllByRole('searchbox', { name: 'searchMediaLibrary' })).toHaveLength(1)
  })

  it('groups binding and access configuration into equal cards with retention and removable ACL chips', async () => {
    vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockResolvedValue({
      subjects: [{
        id: 'user-1',
        type: 'user',
        displayName: 'A very long reader name that must not widen the access card',
        email: 'reader@example.com',
      }],
      page: 1,
      perPage: 6,
      hasMore: false,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ collections: [{
      collection: collection('collection-1', 'Sunday media'),
      acls: [{
        id: 'acl-1', collectionId: 'collection-1', subjectType: 'role', subjectId: 'media_sync_user',
        permission: 'read', createdAt: '2026-08-16T00:00:00.000Z',
      }, {
        id: 'acl-2', collectionId: 'collection-1', subjectType: 'user', subjectId: 'user-1',
        permission: 'read', createdAt: '2026-08-16T00:00:00.000Z',
      }],
      binding: { groupId: 'group-1', groupDisplayName: 'Sunday group', boundAt: '2026-08-16T00:30:00.000Z' },
    }], hasMore: false })))

    renderPage('/operations/media-sync/collection-1')

    expect(await screen.findByRole('heading', { name: 'Sunday media', level: 1 })).toBeInTheDocument()
    expect(screen.getAllByText('mediaSyncBound')).toHaveLength(1)
    const bindingCard = screen.getByRole('heading', { name: 'mediaSyncBinding', level: 2 }).closest('.media-sync-card') as HTMLElement
    const aclCard = screen.getByRole('heading', { name: 'mediaSyncAcl', level: 2 }).closest('.media-sync-card') as HTMLElement
    expect(bindingCard).toHaveClass('media-sync-binding-card')
    expect(aclCard).toHaveClass('media-sync-acl-card')
    expect(bindingCard?.parentElement).toHaveClass('media-sync-config-grid')
    expect(within(bindingCard).getByRole('spinbutton', { name: 'retentionDays' })).toHaveValue(14)
    const retentionSection = within(bindingCard)
      .getByRole('spinbutton', { name: 'retentionDays' })
      .closest('.media-sync-retention-section')
    expect(retentionSection).toHaveClass('media-sync-retention-section--bound')
    expect(within(bindingCard).getByText('retentionCleanupPolicy')).toBeInTheDocument()
    const aclList = within(aclCard).getByRole('list')
    expect(aclList.closest('.media-sync-acl-chips')).not.toBeNull()
    const userChip = await within(aclList).findByRole('listitem', {
      name: 'mediaSyncUsers A very long reader name that must not widen the access card',
    })
    expect(within(aclCard).getByRole('button', { name: 'revoke Media Sync User' })).toBeInTheDocument()
    const roleChip = within(aclList).getByRole('listitem', { name: 'mediaSyncRoles Media Sync User' })
    expect(roleChip.querySelector('.lucide-shield-check')).not.toBeNull()
    expect(userChip.querySelector('.lucide-user')).not.toBeNull()
    expect(within(userChip).getByTitle('A very long reader name that must not widen the access card'))
      .toHaveClass('media-sync-acl-chip-name')
    expect(within(userChip).getByText('A very long reader name that must not widen the access card'))
      .toBeInTheDocument()
    expect(within(userChip).queryByText('reader@example.com')).not.toBeInTheDocument()
    expect(screen.queryByText('mediaSyncDescription')).not.toBeInTheDocument()
    const danger = screen.getByRole('heading', { name: 'deleteMediaCollection', level: 2 }).closest('.user-settings-danger') as HTMLElement
    expect(danger).toHaveTextContent('deleteMediaCollectionDescription')
    expect(screen.queryByRole('button', { name: 'unbindMediaSync' })).not.toBeInTheDocument()
    const subjectPicker = screen.getByRole('button', { name: /mediaSyncSearchSubjects/ })
    expect(subjectPicker).toHaveTextContent('mediaSyncSelectSubject')
    expect(subjectPicker.closest('.media-sync-subject-picker')).not.toBeNull()
    expect(screen.queryByRole('searchbox', { name: 'mediaSyncSearchSubjects' })).not.toBeInTheDocument()
    const actions = document.querySelector('.media-sync-detail > .editor-page-header .editor-header-actions')
    expect(actions).toHaveClass('editor-header-actions')
    expect(actions).not.toContainElement(screen.getByRole('button', { name: 'deleteMediaCollection' }))
    expect(danger).toContainElement(screen.getByRole('button', { name: 'deleteMediaCollection' }))
    await userEvent.click(screen.getByRole('button', { name: 'deleteMediaCollection' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('deleteMediaCollectionDescription')
  })

  it.each([
    ['unbound', null, null, false],
    ['pending', null, { expiresAt: '2026-08-16T01:00:00.000Z' }, false],
    ['bound', { groupId: 'group-1', groupDisplayName: 'Sunday group', boundAt: '2026-08-16T00:30:00.000Z' }, null, true],
  ] as const)('marks the retention divider as bound only for an active %s binding', async (_state, binding, pendingBinding, bound) => {
    vi.spyOn(MediaSyncApi.prototype, 'listCollections').mockResolvedValue({
      collections: [{ collection: collection('collection-1', 'Sunday media'), acls: [], binding, pendingBinding }],
      hasMore: false,
    })

    renderPage('/operations/media-sync/collection-1')

    const retentionSection = (await screen.findByRole('spinbutton', { name: 'retentionDays' }))
      .closest('.media-sync-retention-section')
    if (bound) expect(retentionSection).toHaveClass('media-sync-retention-section--bound')
    else expect(retentionSection).not.toHaveClass('media-sync-retention-section--bound')
  })

  it('keeps the focused collection and delete action after a failed folder deletion', async () => {
    vi.spyOn(MediaSyncApi.prototype, 'deleteCollection').mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ collections: [{
      collection: collection('collection-1', 'Sunday media'), acls: [], binding: null,
    }], hasMore: false })))

    renderPage('/operations/media-sync/collection-1')

    await userEvent.click(await screen.findByRole('button', { name: 'deleteMediaCollection' }))
    await userEvent.click(screen.getByRole('button', { name: 'delete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('saveMediaSyncError')
    expect(screen.getByRole('heading', { name: 'Sunday media', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'deleteMediaCollection' })).toBeInTheDocument()
  })

  it('passes the collection retention value into the media manager', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-08-21T12:34:56.000Z'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ collections: [{
      collection: { ...collection('collection-1', 'Sunday media'), retentionDays: 30 },
      acls: [],
      binding: null,
      pendingBinding: null,
    }], hasMore: false })))

    vi.spyOn(MediaSyncApi.prototype, 'listCollectionItems').mockResolvedValue({
      items: [{
        id: 'item-1', displayName: 'slides.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        sizeBytes: 1234, createdAt: '2026-08-18T12:34:56.000Z', retentionExempt: false,
      }],
      hasMore: false,
    })

    renderPage('/operations/media-sync/collection-1')

    expect(await screen.findByRole('spinbutton', { name: 'retentionDays' })).toHaveValue(30)
    await userEvent.click(screen.getByRole('button', { name: 'viewMode' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'listView' }))
    expect(await screen.findByText('剩餘 27 天')).toBeInTheDocument()
  })

  it('warns before lowering a saved retention period while cleanup remains inactive', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ collections: [{
      collection: collection('collection-1', 'Sunday media'), acls: [], binding: null,
    }], hasMore: false })))

    renderPage('/operations/media-sync/collection-1')

    const input = await screen.findByRole('spinbutton', { name: 'retentionDays' })
    await userEvent.clear(input)
    await userEvent.type(input, '7')

    expect(screen.getByText('retentionReductionWarning')).toBeInTheDocument()
    expect(screen.getByText('retentionCleanupPolicy')).toBeInTheDocument()
  })

  it('resets an unsaved retention value when directly switching to another same-retention collection', async () => {
    vi.spyOn(MediaSyncApi.prototype, 'listCollections').mockResolvedValue({
      collections: [
        { collection: collection('collection-1', 'Sunday media'), acls: [], binding: null, pendingBinding: null },
        { collection: collection('collection-2', 'Youth media'), acls: [], binding: null, pendingBinding: null },
      ],
      hasMore: false,
    })

    const { router } = renderPage('/operations/media-sync/collection-1')
    const input = await screen.findByRole('spinbutton', { name: 'retentionDays' })
    await userEvent.clear(input)
    await userEvent.type(input, '7')

    await act(async () => router.navigate('/operations/media-sync/collection-2'))
    const warning = await screen.findByRole('alertdialog')
    await userEvent.click(within(warning).getByRole('button', {name:'keepEditing'}))
    expect(input).toHaveValue(7)
    await act(async () => router.navigate('/operations/media-sync/collection-2'))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name:'discardChanges'}))

    expect(await screen.findByRole('heading', { name: 'Youth media', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'retentionDays' })).toHaveValue(14)
    expect(screen.queryByText('retentionReductionWarning')).not.toBeInTheDocument()
  })

  it('keeps a saved retention value when navigating back to the list and reopening the collection', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collections: [{
        collection: collection('collection-1', 'Sunday media'),
        acls: [],
        binding: null,
        pendingBinding: null,
      }], hasMore: false }))
      .mockResolvedValueOnce(json({ collections: [{
        collection: { ...collection('collection-1', 'Sunday media'), revision: 2, retentionDays: 30 },
        acls: [],
        binding: null,
        pendingBinding: null,
      }], hasMore: false }))
    vi.stubGlobal('fetch', fetcher)
    vi.spyOn(MediaSyncApi.prototype, 'updateCollectionRetention').mockResolvedValue({
      ...collection('collection-1', 'Sunday media'),
      revision: 2,
      retentionDays: 30,
    })

    renderPage('/operations/media-sync/collection-1')
    const input = await screen.findByRole('spinbutton', { name: 'retentionDays' })
    await userEvent.clear(input)
    await userEvent.type(input, '30')
    await userEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(input).toHaveValue(30))

    await userEvent.click(screen.getByRole('link', { name: 'back' }))
    await userEvent.click(screen.getByRole('button', { name: 'manageMediaCollection Sunday media' }))
    expect(await screen.findByRole('spinbutton', { name: 'retentionDays' })).toHaveValue(30)
  })

  it('reloads collection truth when a retention save commits after leaving the detail', async () => {
    let backendRetentionDays = 14
    const listCollections = vi.spyOn(MediaSyncApi.prototype, 'listCollections').mockImplementation(async () => ({
      collections: [{
        collection: { ...collection('collection-1', 'Sunday media'), retentionDays: backendRetentionDays },
        acls: [],
        binding: null,
        pendingBinding: null,
      }],
      hasMore: false,
    }))
    const pending = deferred<ReturnType<typeof collection>>()
    vi.spyOn(MediaSyncApi.prototype, 'updateCollectionRetention').mockImplementation(() => pending.promise)

    renderPage('/operations/media-sync/collection-1')
    const input = await screen.findByRole('spinbutton', { name: 'retentionDays' })
    await userEvent.clear(input)
    await userEvent.type(input, '30')
    await userEvent.click(screen.getByRole('button', { name: 'save' }))
    await userEvent.click(screen.getByRole('link', { name: 'back' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name:'discardChanges'}))

    backendRetentionDays = 30
    await act(async () => pending.resolve({
      ...collection('collection-1', 'Sunday media'),
      revision: 2,
      retentionDays: 30,
    }))
    await userEvent.click(screen.getByRole('button', { name: 'manageMediaCollection Sunday media' }))

    expect(await screen.findByRole('spinbutton', { name: 'retentionDays' })).toHaveValue(30)
    expect(listCollections).toHaveBeenCalledTimes(2)
  })

  it('loads bounded user and role suggestions and resolves active user labels', async () => {
    const userId = '11111111-1111-4111-8111-111111111111'
    const listCollections = vi.spyOn(MediaSyncApi.prototype, 'listCollections').mockResolvedValue({
      collections: [managedCollection([
        acl('acl-user', 'user', userId),
        acl('acl-role', 'role', 'media_sync_user'),
      ])],
      hasMore: false,
    })
    const search = vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => ({
      subjects: input.query === userId
        ? [{ id: userId, type: 'user', displayName: 'Ada Lovelace', email: 'ada@example.com' }]
        : input.subjectType === 'user'
          ? [{ id: 'user-2', type: 'user', displayName: 'Grace Hopper', email: 'grace@example.com' }]
          : [{ id: 'website_reader', type: 'role', displayName: 'Website reader' }],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))

    renderPage('/operations/media-sync/collection-1')
    const aclList = await screen.findByRole('list', { name: 'mediaSyncAcl' })
    await waitFor(() => expect(within(aclList).getByText('Ada Lovelace')).toBeInTheDocument())
    expect(within(aclList).queryByText('ada@example.com')).not.toBeInTheDocument()
    expect(within(aclList).queryByText(userId)).not.toBeInTheDocument()
    expect(within(aclList).queryByText('media_sync_user')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /mediaSyncSearchSubjects/ }))

    expect(await screen.findByRole('option', { name: /Grace Hopper/ })).toBeInTheDocument()
    expect(search).toHaveBeenCalledWith(
      { subjectType: 'user', query: '', page: 1, perPage: 6 },
      expect.any(AbortSignal),
    )
    expect(search).toHaveBeenCalledWith(
      { subjectType: 'role', query: '', page: 1, perPage: 6 },
      expect.any(AbortSignal),
    )
    expect(search.mock.calls.filter(([input]) => input.query === '')).toHaveLength(2)
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Ada Lovelaceada@example.com',
      'Media Sync User',
      'Grace Hoppergrace@example.com',
      'Website reader',
    ])
    const grace = screen.getByRole('option', { name: /Grace Hopper.*grace@example.com/ })
    expect(within(grace).getByText('Grace Hopper')).toHaveClass('hhc-searchable-select__option-label')
    expect(within(grace).getByText('grace@example.com')).toHaveClass('hhc-searchable-select__option-description')
    expect(listCollections).toHaveBeenCalledTimes(1)
  })

  it('resolves an active role label after reload and revokes by ACL record ID', async () => {
    vi.spyOn(MediaSyncApi.prototype, 'listCollections')
      .mockResolvedValueOnce({ collections: [managedCollection([acl('acl-role', 'role', role.id)])], hasMore: false })
      .mockResolvedValueOnce({ collections: [managedCollection([])], hasMore: false })
    vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => ({
      subjects: input.subjectType === role.type && input.query === role.id ? [role] : [],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))
    const revoke = vi.spyOn(MediaSyncApi.prototype, 'revokeAcl').mockResolvedValue({
      collection: collection('collection-1', 'Sunday media'),
      acl: { ...acl('acl-role', 'role', role.id), revokedAt: '2026-08-18T00:00:00.000Z' },
    })

    renderPage('/operations/media-sync/collection-1')
    const revokeButton = await screen.findByRole('button', { name: `revoke ${role.displayName}` })
    expect(revokeButton).toHaveTextContent(/^$/)
    expect(revokeButton).toHaveClass('media-sync-chip-remove')
    expect(screen.queryByText(role.id)).not.toBeInTheDocument()
    await userEvent.click(revokeButton)
    await userEvent.click(screen.getByRole('button', { name: 'revoke' }))

    expect(revoke).toHaveBeenCalledWith('collection-1', 'acl-role', expect.any(String))
  })

  it('renders a role display name after add and submits its UUID as the ACL subject id', async () => {
    vi.spyOn(MediaSyncApi.prototype, 'listCollections')
      .mockResolvedValueOnce({ collections: [managedCollection([])], hasMore: false })
      .mockResolvedValueOnce({ collections: [managedCollection([acl('acl-role', 'role', role.id)])], hasMore: false })
    vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => ({
      subjects: input.subjectType === 'role' ? [role] : [],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))
    const add = vi.spyOn(MediaSyncApi.prototype, 'addAcl').mockResolvedValue({
      collection: collection('collection-1', 'Sunday media'),
      acl: acl('acl-role', 'role', role.id),
    })

    renderPage('/operations/media-sync/collection-1')
    await screen.findByRole('heading', { name: 'Sunday media' })
    await userEvent.click(screen.getByRole('button', { name: /mediaSyncSearchSubjects/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Worship Team' }))

    expect(add).toHaveBeenCalledWith('collection-1', { subjectType: 'role', subjectId: role.id }, expect.any(String))
    expect(await screen.findByRole('button', { name: `revoke ${role.displayName}` })).toBeInTheDocument()
    expect(screen.queryByText(role.id)).not.toBeInTheDocument()
  })

  it('keeps user results visible when searching by email', async () => {
    vi.spyOn(MediaSyncApi.prototype, 'listCollections').mockResolvedValue({
      collections: [managedCollection([])],
      hasMore: false,
    })
    const search = vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => ({
      subjects: input.subjectType === 'user' && input.query === 'grace@example.com'
        ? [{ id: 'user-2', type: 'user', displayName: 'Grace Hopper', email: 'grace@example.com' }]
        : [],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))

    renderPage('/operations/media-sync/collection-1')
    await screen.findByRole('heading', { name: 'Sunday media' })
    await userEvent.click(screen.getByRole('button', { name: /mediaSyncSearchSubjects/ }))
    const input = screen.getByRole('searchbox', { name: 'mediaSyncSearchSubjects' })
    await userEvent.type(input, 'grace@example.com')

    expect(await screen.findByRole('option', { name: /Grace Hopper.*grace@example.com/ })).toBeInTheDocument()
    expect(search).toHaveBeenCalledWith(
      { subjectType: 'user', query: 'grace@example.com', page: 1, perPage: 6 },
      expect.any(AbortSignal),
    )
  })

  it('debounces a query and aborts both earlier suggestion requests', async () => {
    vi.useFakeTimers()
    vi.spyOn(MediaSyncApi.prototype, 'listCollections').mockResolvedValue({
      collections: [managedCollection([])],
      hasMore: false,
    })
    const ada = deferred<Awaited<ReturnType<MediaSyncApi['searchAclSubjects']>>>()
    const search = vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => {
      if (input.query === 'Ada') return ada.promise
      return {
        subjects: input.query === ''
          ? [{ id: `${input.subjectType}-old`, type: input.subjectType, displayName: `Old ${input.subjectType}` }]
          : [{ id: `${input.subjectType}-grace`, type: input.subjectType, displayName: `Grace ${input.subjectType}` }],
        page: 1,
        perPage: 6,
        hasMore: false,
      }
    })

    renderPage('/operations/media-sync/collection-1')
    await act(async () => undefined)
    expect(screen.getByRole('heading', { name: 'Sunday media' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /mediaSyncSearchSubjects/ }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(search).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('option', { name: /Old user/ })).toBeInTheDocument()
    const initialSignals = search.mock.calls.map(([, signal]) => signal)

    const input = screen.getByRole('searchbox', { name: 'mediaSyncSearchSubjects' })
    fireEvent.change(input, { target: { value: 'Ada' } })
    expect(initialSignals.every((signal) => signal?.aborted)).toBe(true)
    expect(screen.queryByRole('option', { name: /Old user/ })).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(199))
    expect(search).toHaveBeenCalledTimes(2)
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(search).toHaveBeenCalledTimes(4)
    const adaSignals = search.mock.calls.slice(2).map(([, signal]) => signal)

    fireEvent.change(input, { target: { value: 'Grace' } })
    expect(adaSignals.every((signal) => signal?.aborted)).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(200))
    expect(screen.getByRole('option', { name: /Grace user/ })).toBeInTheDocument()
    await act(async () => ada.resolve({
      subjects: [{ id: 'user-late', type: 'user', displayName: 'Late Ada' }],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))
    expect(screen.queryByRole('option', { name: /Late Ada/ })).not.toBeInTheDocument()
  })

  it('clears and pins a successfully added subject', async () => {
    const subject = { id: 'user-2', type: 'user' as const, displayName: 'Grace Hopper' }
    vi.spyOn(MediaSyncApi.prototype, 'listCollections')
      .mockResolvedValueOnce({ collections: [managedCollection([])], hasMore: false })
      .mockResolvedValueOnce({ collections: [managedCollection([acl('acl-user', 'user', subject.id)])], hasMore: false })
    vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => ({
      subjects: input.subjectType === 'user' ? [subject] : [],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))
    const add = vi.spyOn(MediaSyncApi.prototype, 'addAcl').mockResolvedValue({
      collection: collection('collection-1', 'Sunday media'),
      acl: acl('acl-user', 'user', subject.id),
    })

    renderPage('/operations/media-sync/collection-1')
    await screen.findByRole('heading', { name: 'Sunday media' })
    await userEvent.click(screen.getByRole('button', { name: /mediaSyncSearchSubjects/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Grace Hopper/ }))

    expect(add).toHaveBeenCalledWith('collection-1', { subjectType: 'user', subjectId: 'user-2' }, expect.any(String))
    expect(screen.queryByRole('searchbox', { name: 'mediaSyncSearchSubjects' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /mediaSyncSearchSubjects/ }))
    expect(await screen.findByRole('option', { name: /Grace Hopper/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('searchbox', { name: 'mediaSyncSearchSubjects' })).toHaveValue('')
  })

  it('keeps an unavailable active user until revoke and reload both succeed', async () => {
    let resolveRevoke!: () => void
    const revokePending = new Promise<void>((resolve) => { resolveRevoke = resolve })
    vi.spyOn(MediaSyncApi.prototype, 'listCollections')
      .mockResolvedValueOnce({ collections: [managedCollection([acl('acl-user', 'user', 'missing-user')])], hasMore: false })
      .mockResolvedValueOnce({ collections: [managedCollection([])], hasMore: false })
    vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockResolvedValue({
      subjects: [], page: 1, perPage: 6, hasMore: false,
    })
    vi.spyOn(MediaSyncApi.prototype, 'revokeAcl').mockImplementation(async () => {
      await revokePending
      return { collection: collection('collection-1', 'Sunday media'), acl: { ...acl('acl-user', 'user', 'missing-user'), revokedAt: '2026-08-18T00:00:00.000Z' } }
    })

    renderPage('/operations/media-sync/collection-1')
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'mediaSyncAcl' })).getByText('mediaSyncUnavailableSubject')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'revoke mediaSyncUnavailableSubject' }))
    await userEvent.click(screen.getByRole('button', { name: 'revoke' }))
    expect(within(screen.getByRole('list', { name: 'mediaSyncAcl' })).getByText('mediaSyncUnavailableSubject')).toBeInTheDocument()
    await act(async () => resolveRevoke())
    expect(await screen.findByText('mediaSyncNoAcl')).toBeInTheDocument()
    expect(screen.queryByText('mediaSyncUnavailableSubject')).not.toBeInTheDocument()
  })

  it('replaces a stale user label when a later exact lookup no longer resolves it', async () => {
    const userOne = '11111111-1111-4111-8111-111111111111'
    const userTwo = '22222222-2222-4222-8222-222222222222'
    vi.spyOn(MediaSyncApi.prototype, 'listCollections')
      .mockResolvedValueOnce({
        collections: [managedCollection([acl('acl-one', 'user', userOne), acl('acl-two', 'user', userTwo)])],
        hasMore: false,
      })
      .mockResolvedValueOnce({
        collections: [managedCollection([acl('acl-one', 'user', userOne)])],
        hasMore: false,
      })
    let userOneLookups = 0
    vi.spyOn(MediaSyncApi.prototype, 'searchAclSubjects').mockImplementation(async (input) => ({
      subjects: input.query === userOne && userOneLookups++ === 0
        ? [{ id: userOne, type: 'user', displayName: 'Ada Lovelace' }]
        : input.query === userTwo
          ? [{ id: userTwo, type: 'user', displayName: 'Grace Hopper' }]
          : [],
      page: 1,
      perPage: 6,
      hasMore: false,
    }))
    vi.spyOn(MediaSyncApi.prototype, 'revokeAcl').mockResolvedValue({
      collection: collection('collection-1', 'Sunday media'),
      acl: { ...acl('acl-two', 'user', userTwo), revokedAt: '2026-08-18T00:00:00.000Z' },
    })

    renderPage('/operations/media-sync/collection-1')
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'mediaSyncAcl' })).getByText('Ada Lovelace')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'revoke Grace Hopper' }))
    await userEvent.click(screen.getByRole('button', { name: 'revoke' }))

    await waitFor(() => expect(within(screen.getByRole('list', { name: 'mediaSyncAcl' })).getByText('mediaSyncUnavailableSubject')).toBeInTheDocument())
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
  })

  it('shows pending state and replaces the old code from the focused detail', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collections: [{
        collection: collection('collection-1', 'Sunday media'),
        acls: [],
        binding: null,
        pendingBinding: { expiresAt: '2026-08-16T01:00:00.000Z' },
      }], hasMore: false }))
      .mockResolvedValueOnce(json({ csrf_token: 'csrf-1' }))
      .mockResolvedValueOnce(json({ command: '/operations/media-sync NEW-CODE', expiresAt: '2026-08-16T02:00:00.000Z' }, 201))
      .mockResolvedValueOnce(json({ collections: [{
        collection: collection('collection-1', 'Sunday media'),
        acls: [],
        binding: null,
        pendingBinding: { expiresAt: '2026-08-16T02:00:00.000Z' },
      }], hasMore: false }))
    vi.stubGlobal('fetch', fetcher)

    renderPage('/operations/media-sync/collection-1')
    expect(await screen.findByText('mediaSyncPending')).toBeInTheDocument()
    expect(screen.getByText(/2026-08-16T01:00:00.000Z/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'reissueBindingCode' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'reissueBindingCode' }))
    expect(await screen.findByDisplayValue('/operations/media-sync NEW-CODE')).toBeInTheDocument()

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'copyBindingCode' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'close' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'refreshBindingStatus' })).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent('bindingCodeOneTimeWarning')
    await userEvent.click(within(dialog).getByRole('button', { name: 'close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(/2026-08-16T02:00:00.000Z/)).toBeInTheDocument()
  })

  it('polls while binding is pending and stops showing pending after binding', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collections: [{
        collection: collection('collection-1', 'Sunday media'),
        acls: [],
        binding: null,
        pendingBinding: { expiresAt: '2026-08-16T01:00:00.000Z' },
      }], hasMore: false }))
      .mockResolvedValueOnce(json({ collections: [{
        collection: collection('collection-1', 'Sunday media'),
        acls: [],
        binding: { groupId: 'group-1', groupDisplayName: 'Sunday group', boundAt: '2026-08-16T00:30:00.000Z' },
        pendingBinding: null,
      }], hasMore: false }))
    vi.stubGlobal('fetch', fetcher)

    renderPage('/operations/media-sync/collection-1')
    expect(await screen.findByText('mediaSyncPending')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10_000))

    expect(await screen.findByText('Sunday group')).toBeInTheDocument()
    expect(screen.queryByText('mediaSyncPending')).not.toBeInTheDocument()
    expect(fetcher).toHaveBeenCalledTimes(2)
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('shows the secret-safe binding replay conflict inside the active modal', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collections: [{ collection: collection('collection-1', 'Sunday media'), acls: [], binding: null }], hasMore: false }))
      .mockResolvedValueOnce(json({ csrf_token: 'csrf-1' }))
      .mockResolvedValueOnce(json({ error: 'binding_code_already_issued', command: '/operations/media-sync SECRET' }, 409))
    vi.stubGlobal('fetch', fetcher)

    renderPage('/operations/media-sync/collection-1')
    await userEvent.click(await screen.findByRole('button', { name: 'issueBindingCode' }))
    await userEvent.click(screen.getByRole('button', { name: 'issueBindingCode' }))

    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('bindingCodeAlreadyIssued')
    expect(dialog).not.toHaveTextContent('SECRET')
  })

  it('shows the load error and retry action on a failed detail request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')))

    renderPage('/operations/media-sync/collection-1')

    expect(await screen.findByRole('alert')).toHaveTextContent('loadMediaSyncError')
    expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument()
    expect(screen.queryByText('mediaCollectionNotFound')).not.toBeInTheDocument()
  })
})

function collection(id: string, name: string) {
  return {
    id,
    namespace: 'line.group.media-sync' as const,
    name,
    revision: 1,
    retentionDays: 14,
    createdAt: '2026-08-16T00:00:00.000Z',
    updatedAt: '2026-08-16T00:00:00.000Z',
  }
}

function acl(id: string, subjectType: 'user' | 'role', subjectId: string) {
  return {
    id,
    collectionId: 'collection-1',
    subjectType,
    subjectId,
    permission: 'read' as const,
    createdAt: '2026-08-16T00:00:00.000Z',
  }
}

function managedCollection(acls: ReturnType<typeof acl>[]) {
  return {
    collection: collection('collection-1', 'Sunday media'),
    acls,
    binding: null,
    pendingBinding: null,
  }
}

it('keeps a collection name draft on cancelled modal dismissal', async()=>{
 vi.spyOn(MediaSyncApi.prototype,'listAllCollections').mockResolvedValue([])
 renderPage()
 await userEvent.click(await screen.findByRole('button',{name:'createFirstMediaCollection'}))
 const name=screen.getByRole('textbox',{name:'mediaCollectionName'})
 await userEvent.type(name,'Unsaved collection')
 await userEvent.keyboard('{Escape}')
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'keepEditing'}))
 expect(name).toHaveValue('Unsaved collection')
 await userEvent.click(screen.getByRole('button',{name:'cancel'}))
 await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'discardChanges'}))
 expect(screen.queryByRole('textbox',{name:'mediaCollectionName'})).not.toBeInTheDocument()
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((next) => { resolve = next })
  return { promise, resolve }
}

function renderPage(initialEntry = '/operations/media-sync', withLayout = false) {
  const router = createMemoryRouter([
    ...(withLayout ? [{
      path: '/',
      element: <AppLayout />,
      children: [
        { path: 'operations/media-sync', element: <MediaSyncPage /> },
        { path: 'operations/media-sync/:collectionId', element: <MediaSyncPage /> },
      ],
    }] : [
      { path: '/operations/media-sync', element: <MediaSyncPage /> },
      { path: '/operations/media-sync/:collectionId', element: <MediaSyncPage /> },
    ]),
  ], { initialEntries: [initialEntry] })
  return { ...render(<ToastProvider dismissLabel="close"><RouterProvider router={router} /></ToastProvider>), router }
}
