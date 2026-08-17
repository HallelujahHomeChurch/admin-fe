import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'

import { MediaSyncPage } from './MediaSyncPage'

const authApi = { refreshAccessToken: vi.fn(async () => 'fresh-token') }

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({
    accessToken: 'access-token',
    api: authApi,
  }),
}))

vi.mock('../auth/runtime-config', () => ({
  readRuntimeConfig: () => ({ accountApiBaseUrl: '/api/account/v1', hhcWebApiBaseUrl: '/api' }),
}))

vi.mock('../preferences/locale-context', () => ({
  useLocale: () => ({ messages: new Proxy({}, { get: (_target, key) => String(key) }) }),
}))

describe('MediaSyncPage', () => {
  afterEach(() => vi.useRealTimers())
  it('loads collections and opens the focused collection creation flow', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ collections: [{ collection: {
        id: 'collection-1', namespace: 'line.group.media-sync', name: 'Sunday media', revision: 1,
        createdAt: '2026-08-16T00:00:00.000Z', updatedAt: '2026-08-16T00:00:00.000Z',
      }, acls: [], binding: null }], hasMore: false }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)

    renderPage()
    expect(await screen.findByText('Sunday media')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'createMediaCollection' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('mediaCollectionName')).toBeInTheDocument()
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

    renderPage('/media-sync?q=Youth')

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

  it('opens a focused collection detail with binding, access, and danger sections', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ collections: [{
      collection: collection('collection-1', 'Sunday media'),
      acls: [{
        id: 'acl-1', collectionId: 'collection-1', subjectType: 'role', subjectId: 'media_sync_user',
        permission: 'read', createdAt: '2026-08-16T00:00:00.000Z',
      }],
      binding: { groupId: 'group-1', groupDisplayName: 'Sunday group', boundAt: '2026-08-16T00:30:00.000Z' },
    }], hasMore: false })))

    renderPage('/media-sync/collection-1')

    expect(await screen.findByRole('heading', { name: 'Sunday media', level: 1 })).toBeInTheDocument()
    expect(screen.getAllByText('mediaSyncBound')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'mediaSyncBinding', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'mediaSyncAcl', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('roleMediaSyncUser')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'dangerZone', level: 2 })).toBeInTheDocument()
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
      .mockResolvedValueOnce(json({ command: '/media-sync NEW-CODE', expiresAt: '2026-08-16T02:00:00.000Z' }, 201))
      .mockResolvedValueOnce(json({ collections: [{
        collection: collection('collection-1', 'Sunday media'),
        acls: [],
        binding: null,
        pendingBinding: { expiresAt: '2026-08-16T02:00:00.000Z' },
      }], hasMore: false }))
    vi.stubGlobal('fetch', fetcher)

    renderPage('/media-sync/collection-1')
    expect(await screen.findByText('mediaSyncPending')).toBeInTheDocument()
    expect(screen.getByText(/2026-08-16T01:00:00.000Z/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'reissueBindingCode' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'reissueBindingCode' }))
    expect(await screen.findByDisplayValue('/media-sync NEW-CODE')).toBeInTheDocument()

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

    renderPage('/media-sync/collection-1')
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
      .mockResolvedValueOnce(json({ error: 'binding_code_already_issued', command: '/media-sync SECRET' }, 409))
    vi.stubGlobal('fetch', fetcher)

    renderPage('/media-sync/collection-1')
    await userEvent.click(await screen.findByRole('button', { name: 'issueBindingCode' }))
    await userEvent.click(screen.getByRole('button', { name: 'issueBindingCode' }))

    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('bindingCodeAlreadyIssued')
    expect(dialog).not.toHaveTextContent('SECRET')
  })

  it('shows the load error and retry action on a failed detail request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')))

    renderPage('/media-sync/collection-1')

    expect(await screen.findByRole('alert')).toHaveTextContent('loadMediaSyncError')
    expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument()
    expect(screen.queryByText('mediaCollectionNotFound')).not.toBeInTheDocument()
  })
})

function collection(id: string, name: string) {
  return {
    id,
    namespace: 'line.group.media-sync',
    name,
    revision: 1,
    createdAt: '2026-08-16T00:00:00.000Z',
    updatedAt: '2026-08-16T00:00:00.000Z',
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function renderPage(initialEntry = '/media-sync') {
  const router = createMemoryRouter([
    { path: '/media-sync', element: <MediaSyncPage /> },
    { path: '/media-sync/:collectionId', element: <MediaSyncPage /> },
  ], { initialEntries: [initialEntry] })
  return render(<ToastProvider dismissLabel="close"><RouterProvider router={router} /></ToastProvider>)
}
