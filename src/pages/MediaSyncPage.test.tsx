import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@hallelujahhomechurch/ui'

import { MediaSyncPage } from './MediaSyncPage'

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({
    accessToken: 'access-token',
    api: { refreshAccessToken: vi.fn(async () => 'fresh-token') },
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
})
