import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@hallelujahhomechurch/ui'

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
  it('loads collections and opens the focused collection creation flow', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ collections: [{ collection: {
        id: 'collection-1', namespace: 'line.group.media-sync', name: 'Sunday media', revision: 1,
        createdAt: '2026-08-16T00:00:00.000Z', updatedAt: '2026-08-16T00:00:00.000Z',
      }, acls: [], binding: null }], hasMore: false }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)

    render(<ToastProvider dismissLabel="close"><MediaSyncPage /></ToastProvider>)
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

    render(<ToastProvider dismissLabel="close"><MediaSyncPage /></ToastProvider>)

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

    render(<ToastProvider dismissLabel="close"><MediaSyncPage /></ToastProvider>)

    expect(await screen.findByRole('alert')).toHaveTextContent('loadMediaSyncError')
    expect(fetcher).toHaveBeenCalledTimes(pages.length)
    expect(screen.queryByText('First folder')).not.toBeInTheDocument()
  })

  it('refreshes binding status from the binding modal and returns to the updated table', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collections: [{ collection: collection('collection-1', 'Sunday media'), acls: [], binding: null }], hasMore: false }))
      .mockResolvedValueOnce(json({ csrf_token: 'csrf-1' }))
      .mockResolvedValueOnce(json({ command: '/media-sync CODE', expiresAt: '2026-08-16T01:00:00.000Z' }, 201))
      .mockResolvedValueOnce(json({ collections: [{ collection: collection('collection-1', 'Sunday media'), acls: [], binding: { groupId: 'group-1', groupDisplayName: 'Sunday group', boundAt: '2026-08-16T00:30:00.000Z' } }], hasMore: false }))
    vi.stubGlobal('fetch', fetcher)

    render(<ToastProvider dismissLabel="close"><MediaSyncPage /></ToastProvider>)
    await userEvent.click(await screen.findByRole('button', { name: 'issueBindingCode Sunday media' }))
    await userEvent.click(screen.getByRole('button', { name: 'issueBindingCode' }))
    expect(await screen.findByDisplayValue('/media-sync CODE')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'refreshBindingStatus' }))

    expect(await screen.findByText('Sunday group')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the secret-safe binding replay conflict inside the active modal', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collections: [{ collection: collection('collection-1', 'Sunday media'), acls: [], binding: null }], hasMore: false }))
      .mockResolvedValueOnce(json({ csrf_token: 'csrf-1' }))
      .mockResolvedValueOnce(json({ error: 'binding_code_already_issued', command: '/media-sync SECRET' }, 409))
    vi.stubGlobal('fetch', fetcher)

    render(<ToastProvider dismissLabel="close"><MediaSyncPage /></ToastProvider>)
    await userEvent.click(await screen.findByRole('button', { name: 'issueBindingCode Sunday media' }))
    await userEvent.click(screen.getByRole('button', { name: 'issueBindingCode' }))

    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('bindingCodeAlreadyIssued')
    expect(dialog).not.toHaveTextContent('SECRET')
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
