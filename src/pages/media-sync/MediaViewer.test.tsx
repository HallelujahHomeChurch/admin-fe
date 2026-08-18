import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MediaSyncApi, type ManagedMediaItem } from '../../lib/media-sync-api'
import { MediaViewer } from './MediaViewer'

function item(mimeType: string): ManagedMediaItem {
  return { id: 'item-1', displayName: 'service-file', mimeType, sizeBytes: 2048, createdAt: '2026-08-18T00:00:00.000Z', retentionExempt: false }
}

function api() {
  const mediaApi = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', getAccessToken: () => 'token' })
  vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockResolvedValue({
    tickets: [{ itemId: 'item-1', contentUrl: '/api/assets/content?ticket=fresh', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v1' }],
    unavailableItemIds: [],
  })
  return mediaApi
}

beforeEach(() => vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined))
afterEach(() => vi.restoreAllMocks())

describe('MediaViewer', () => {
  it.each([
    ['image/jpeg', 'viewer-image'],
    ['video/mp4', 'viewer-video'],
    ['audio/mpeg', 'viewer-audio'],
    ['application/pdf', 'viewer-pdf'],
  ])('requests a fresh ticket and renders native %s content', async (mimeType, testId) => {
    const mediaApi = api()
    render(<MediaViewer api={mediaApi} collectionId="collection-1" item={item(mimeType)} onClose={vi.fn()} />)

    expect(await screen.findByTestId(testId)).toHaveAttribute('src', '/api/assets/content?ticket=fresh')
    expect(mediaApi.issueCollectionItemTickets).toHaveBeenCalledWith('collection-1', ['item-1'])
    expect(screen.getByRole('link', { name: '下載' })).toHaveAttribute('href', '/api/assets/content?ticket=fresh')
  })

  it('shows metadata and download for unsupported content', async () => {
    const mediaApi = api()
    render(<MediaViewer api={mediaApi} collectionId="collection-1" item={item('application/zip')} onClose={vi.fn()} />)

    expect(await screen.findByText('application/zip')).toBeInTheDocument()
    expect(screen.getByText('2 KB')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載' })).toBeInTheDocument()
    expect(screen.queryByTestId(/^viewer-(?:image|video|audio|pdf)$/)).not.toBeInTheDocument()
  })

  it('pauses media, clears src and ticket state before closing', async () => {
    const mediaApi = api()
    const onClose = vi.fn()
    const { rerender } = render(<MediaViewer api={mediaApi} collectionId="collection-1" item={item('video/mp4')} onClose={onClose} />)
    const video = await screen.findByTestId('viewer-video') as HTMLVideoElement
    const pause = vi.spyOn(video, 'pause')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))

    expect(pause).toHaveBeenCalled()
    expect(video).not.toHaveAttribute('src')
    expect(onClose).toHaveBeenCalledOnce()
    rerender(<MediaViewer api={mediaApi} collectionId="collection-1" item={null} onClose={onClose} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not reveal a stale ticket after a failed fresh ticket request', async () => {
    const mediaApi = api()
    vi.mocked(mediaApi.issueCollectionItemTickets)
      .mockResolvedValueOnce({ tickets: [{ itemId: 'item-1', contentUrl: '/api/assets/content?ticket=old', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v1' }], unavailableItemIds: [] })
      .mockRejectedValueOnce(new Error('offline'))
    const { rerender } = render(<MediaViewer api={mediaApi} collectionId="collection-1" item={item('image/jpeg')} onClose={vi.fn()} />)
    expect(await screen.findByTestId('viewer-image')).toHaveAttribute('src', '/api/assets/content?ticket=old')
    rerender(<MediaViewer api={mediaApi} collectionId="collection-2" item={{ ...item('image/jpeg'), id: 'item-2' }} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('無法載入預覽'))
    expect(screen.queryByTestId('viewer-image')).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('ticket=old')
  })
})
