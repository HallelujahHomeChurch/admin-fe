import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MediaSyncApi, type ManagedMediaItem } from '../../lib/media-sync-api'
import { LocaleProvider } from '../../preferences/locale-context'
import type { AdminUiLocale } from '../../preferences/preferences'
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

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((next) => { resolve = next })
  return { promise, resolve }
}

function renderViewer(ui: ReactNode, locale: AdminUiLocale = 'zh-Hant') {
  document.cookie = `hhc_admin_locale=${locale}; path=/`
  return render(<LocaleProvider>{ui}</LocaleProvider>)
}

beforeEach(() => vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined))
afterEach(() => {
  document.cookie = 'hhc_admin_locale=; Max-Age=0; path=/'
  vi.restoreAllMocks()
})

describe('MediaViewer', () => {
  it.each([
    ['image/jpeg', 'viewer-image'],
    ['video/mp4', 'viewer-video'],
    ['audio/mpeg', 'viewer-audio'],
    ['application/pdf', 'viewer-pdf'],
  ])('requests a fresh ticket and renders native %s content', async (mimeType, testId) => {
    const mediaApi = api()
    renderViewer(<MediaViewer api={mediaApi} collectionId="collection-1" item={item(mimeType)} onClose={vi.fn()} />)

    expect(await screen.findByTestId(testId)).toHaveAttribute('src', '/api/assets/content?ticket=fresh')
    expect(mediaApi.issueCollectionItemTickets).toHaveBeenCalledWith('collection-1', ['item-1'])
    expect(screen.getByRole('link', { name: '下載' })).toHaveAttribute('href', '/api/assets/content?ticket=fresh')
  })

  it('shows metadata and download for unsupported content', async () => {
    const mediaApi = api()
    renderViewer(<MediaViewer api={mediaApi} collectionId="collection-1" item={item('application/zip')} onClose={vi.fn()} />)

    expect(await screen.findByText('application/zip')).toBeInTheDocument()
    expect(screen.getByText('2 KB')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載' })).toBeInTheDocument()
    expect(screen.queryByTestId(/^viewer-(?:image|video|audio|pdf)$/)).not.toBeInTheDocument()
  })

  it('pauses media, clears src and ticket state before closing', async () => {
    const mediaApi = api()
    const onClose = vi.fn()
    const { rerender } = renderViewer(<MediaViewer api={mediaApi} collectionId="collection-1" item={item('video/mp4')} onClose={onClose} />)
    const video = await screen.findByTestId('viewer-video') as HTMLVideoElement
    const pause = vi.spyOn(video, 'pause')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))

    expect(pause).toHaveBeenCalled()
    expect(video).not.toHaveAttribute('src')
    expect(onClose).toHaveBeenCalledOnce()
    rerender(<LocaleProvider><MediaViewer api={mediaApi} collectionId="collection-1" item={null} onClose={onClose} /></LocaleProvider>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not reveal a stale ticket after a failed fresh ticket request', async () => {
    const mediaApi = api()
    vi.mocked(mediaApi.issueCollectionItemTickets)
      .mockResolvedValueOnce({ tickets: [{ itemId: 'item-1', contentUrl: '/api/assets/content?ticket=old', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v1' }], unavailableItemIds: [] })
      .mockRejectedValueOnce(new Error('offline'))
    const { rerender } = renderViewer(<MediaViewer api={mediaApi} collectionId="collection-1" item={item('image/jpeg')} onClose={vi.fn()} />)
    expect(await screen.findByTestId('viewer-image')).toHaveAttribute('src', '/api/assets/content?ticket=old')
    rerender(<LocaleProvider><MediaViewer api={mediaApi} collectionId="collection-2" item={{ ...item('image/jpeg'), id: 'item-2' }} onClose={vi.fn()} /></LocaleProvider>)

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('無法載入預覽'))
    expect(screen.queryByTestId('viewer-image')).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('ticket=old')
  })

  it.each([
    ['zh-Hans', { loading: '正在加载预览…', download: '下载', close: '关闭', type: '类型', size: '文件大小', created: '建立时间' }],
    ['en', { loading: 'Loading preview…', download: 'Download', close: 'Close', type: 'Type', size: 'File size', created: 'Created at' }],
  ] as const)('localizes viewer controls, metadata, and dates for %s', async (locale, labels) => {
    const mediaApi = api()
    const pending = deferred<Awaited<ReturnType<MediaSyncApi['issueCollectionItemTickets']>>>()
    vi.mocked(mediaApi.issueCollectionItemTickets).mockImplementation(() => pending.promise)
    renderViewer(
      <MediaViewer api={mediaApi} collectionId="collection-1" item={item('application/zip')} onClose={vi.fn()} />,
      locale,
    )

    expect(screen.getByText(labels.loading)).toBeInTheDocument()
    await pending.resolve({
      tickets: [{ itemId: 'item-1', contentUrl: '/api/assets/content?ticket=fresh', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v1' }],
      unavailableItemIds: [],
    })

    expect(await screen.findByRole('link', { name: labels.download })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: labels.close })).toBeInTheDocument()
    expect(screen.getByText(labels.type)).toBeInTheDocument()
    expect(screen.getByText(labels.size)).toBeInTheDocument()
    expect(screen.getByText(labels.created)).toBeInTheDocument()
    expect(screen.getByText(new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item('application/zip').createdAt)))).toBeInTheDocument()
  })

  it.each([
    ['zh-Hans', '无法加载预览，请重试。'],
    ['en', 'Unable to load the preview. Try again.'],
  ] as const)('localizes the viewer ticket error for %s', async (locale, message) => {
    const mediaApi = api()
    vi.mocked(mediaApi.issueCollectionItemTickets).mockRejectedValue(new Error('offline'))
    renderViewer(
      <MediaViewer api={mediaApi} collectionId="collection-1" item={item('image/jpeg')} onClose={vi.fn()} />,
      locale,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})
