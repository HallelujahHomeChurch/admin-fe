import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  MediaSyncApi,
  MediaSyncApiError,
  type ManagedContentTicketBatch,
  type ManagedMediaItem,
  type ManagedMediaPage,
} from '../../lib/media-sync-api'
import { MediaLibrarySection } from './MediaLibrarySection'

const createdAt = '2026-08-18T12:34:56.000Z'

function item(id: string, mimeType = 'image/jpeg'): ManagedMediaItem {
  return { id, displayName: `${id}.jpg`, mimeType, sizeBytes: 1234, createdAt, retentionExempt: false }
}

function api() {
  return new MediaSyncApi({
    baseUrl: '/api',
    accountApiBaseUrl: '/api/account/v1',
    getAccessToken: () => 'token',
  })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((next) => { resolve = next })
  return { promise, resolve }
}

let intersectionCallback: IntersectionObserverCallback
const observe = vi.fn()
const disconnect = vi.fn()

function intersectionEntry(target: Element): IntersectionObserverEntry {
  const bounds = target.getBoundingClientRect()
  return { target, isIntersecting: true, intersectionRatio: 1, boundingClientRect: bounds, intersectionRect: bounds, rootBounds: null, time: 0 }
}

beforeEach(() => {
  localStorage.clear()
  observe.mockClear()
  disconnect.mockClear()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
  class FakeIntersectionObserver {
    readonly root = null
    readonly rootMargin = ''
    readonly thresholds: number[] = []
    constructor(callback: IntersectionObserverCallback) {
      intersectionCallback = callback
    }
    observe = observe
    unobserve = vi.fn()
    disconnect = disconnect
    takeRecords = vi.fn(() => [])
  }
  vi.stubGlobal('IntersectionObserver', vi.fn(FakeIntersectionObserver))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('MediaLibrarySection', () => {
  it('loads through the StrictMode setup and cleanup cycle', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('strict')], hasMore: false,
    })

    render(
      <StrictMode>
        <MediaLibrarySection api={mediaApi} collectionId="collection-1" />
      </StrictMode>,
    )

    expect(await screen.findByRole('option', { name: /strict\.jpg/ })).toBeInTheDocument()
  })

  it('switches four persisted views without losing loaded selection', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), item('two'), item('three')], hasMore: false,
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    const library = await screen.findByRole('listbox', { name: '媒體檔案' })
    expect(library).toHaveAttribute('data-view', 'medium')
    fireEvent.click(screen.getByRole('option', { name: /one\.jpg/ }))
    fireEvent.click(screen.getByRole('option', { name: /two\.jpg/ }), { ctrlKey: true })
    expect(screen.getByRole('option', { name: /one\.jpg/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /two\.jpg/ })).toHaveAttribute('aria-selected', 'true')

    for (const [label, mode] of [['清單', 'list'], ['小圖示', 'small'], ['中圖示', 'medium'], ['大圖示', 'large']] as const) {
      await userEvent.click(screen.getByRole('button', { name: label }))
      expect(library).toHaveAttribute('data-view', mode)
      expect(screen.getByRole('option', { name: /one\.jpg/ })).toHaveAttribute('aria-selected', 'true')
    }
    expect(localStorage.getItem('hhc-admin-media-view-mode')).toBe('large')
  })

  it('restores a valid view and ignores an invalid stored value', async () => {
    localStorage.setItem('hhc-admin-media-view-mode', 'small')
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('one')], hasMore: false })
    const { unmount } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    expect(await screen.findByRole('listbox', { name: '媒體檔案' })).toHaveAttribute('data-view', 'small')
    unmount()

    localStorage.setItem('hhc-admin-media-view-mode', 'secret')
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    expect(await screen.findByRole('listbox', { name: '媒體檔案' })).toHaveAttribute('data-view', 'medium')
  })

  it('supports selection, focused keyboard preview, double-click, and an action outside the listbox', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), item('two'), item('three')], hasMore: false,
    })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockResolvedValue({
      tickets: [{ itemId: 'two', contentUrl: '/api/assets/content?ticket=fresh', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v1' }],
      unavailableItemIds: [],
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    const one = await screen.findByRole('option', { name: /one\.jpg/ })
    const two = screen.getByRole('option', { name: /two\.jpg/ })
    const three = screen.getByRole('option', { name: /three\.jpg/ })
    const library = screen.getByRole('listbox', { name: '媒體檔案' })
    expect(within(library).queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByRole('button', { name: '預覽' })).toBeDisabled()
    fireEvent.click(one)
    fireEvent.click(two, { metaKey: true })
    fireEvent.click(three, { shiftKey: true })
    expect([one, two, three].every((node) => node.getAttribute('aria-selected') === 'true')).toBe(true)
    two.focus()
    await userEvent.keyboard(' ')
    expect(two).toHaveAttribute('aria-selected', 'false')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByRole('dialog')).toHaveTextContent('two.jpg')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))

    fireEvent.doubleClick(two)
    expect(await screen.findByRole('dialog')).toHaveTextContent('two.jpg')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))
    await userEvent.click(screen.getByRole('button', { name: '預覽 two.jpg' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('two.jpg')
  })

  it('uses roving option focus for ArrowUp, ArrowDown, Home, and End', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), item('two'), item('three')], hasMore: false,
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    const one = await screen.findByRole('option', { name: /one\.jpg/ })
    const two = screen.getByRole('option', { name: /two\.jpg/ })
    const three = screen.getByRole('option', { name: /three\.jpg/ })
    screen.getByRole('button', { name: '大圖示' }).focus()
    await userEvent.tab()
    expect(one).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(two).toHaveFocus()
    expect(two).toHaveAttribute('tabindex', '0')
    await userEvent.keyboard('{End}')
    expect(three).toHaveFocus()
    await userEvent.keyboard('{ArrowUp}')
    expect(two).toHaveFocus()
    await userEvent.keyboard('{Home}')
    expect(one).toHaveFocus()
    expect([one, two, three].filter((option) => option.tabIndex === 0)).toEqual([one])
  })

  it('clears selection from empty space and shows created time', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('one')], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    const option = await screen.findByRole('option', { name: /one\.jpg/ })
    fireEvent.click(option)
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('建立時間')).toBeInTheDocument()
    expect(screen.getByText(new Date(createdAt).toLocaleString())).toBeInTheDocument()

    fireEvent.click(screen.getByRole('listbox', { name: '媒體檔案' }))
    expect(option).toHaveAttribute('aria-selected', 'false')
  })

  it('loads one cursor page at a time and caps loaded items and selection at 100', async () => {
    const mediaApi = api()
    const first = Array.from({ length: 80 }, (_, index) => item(`item-${index + 1}`))
    const second = Array.from({ length: 30 }, (_, index) => item(`item-${index + 81}`))
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: first, cursor: 'next', hasMore: true })
      .mockResolvedValueOnce({ items: second, hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    expect(await screen.findByText('item-80.jpg')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '載入更多' }))
    expect(await screen.findByText('item-100.jpg')).toBeInTheDocument()
    expect(screen.queryByText('item-101.jpg')).not.toBeInTheDocument()
    expect(screen.getByText('100 個檔案')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('collection-1', { cursor: 'next', limit: 20, signal: expect.any(AbortSignal) })
    expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument()
  })

  it('debounces server search for 250ms and aborts the preceding request', async () => {
    vi.useFakeTimers()
    const mediaApi = api()
    let resolveOld!: (value: { items: ManagedMediaItem[]; hasMore: false }) => void
    const old = new Promise<{ items: ManagedMediaItem[]; hasMore: false }>((resolve) => { resolveOld = resolve })
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('base')], hasMore: false })
      .mockImplementationOnce(() => old)
      .mockResolvedValueOnce({ items: [item('new')], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await act(async () => undefined)
    expect(screen.getByText('base.jpg')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋媒體檔案' }), { target: { value: 'old' } })
    await act(() => vi.advanceTimersByTimeAsync(249))
    expect(list).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(list).toHaveBeenCalledTimes(2)
    const oldSignal = list.mock.calls[1]![1]!.signal
    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋媒體檔案' }), { target: { value: 'new' } })
    expect(oldSignal?.aborted).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(250))
    expect(list).toHaveBeenLastCalledWith('collection-1', { query: 'new', limit: 100, signal: expect.any(AbortSignal) })
    expect(screen.getByText('new.jpg')).toBeInTheDocument()
    await act(async () => resolveOld({ items: [item('stale')], hasMore: false }))
    expect(screen.queryByText('stale.jpg')).not.toBeInTheDocument()
  })

  it.each(['load-more-first', 'search-first'] as const)(
    'keeps the new search authoritative when stale load-more resolves %s',
    async (order) => {
      vi.useFakeTimers()
      const mediaApi = api()
      const loadMore = deferred<ManagedMediaPage>()
      const search = deferred<ManagedMediaPage>()
      const list = vi.spyOn(mediaApi, 'listCollectionItems')
        .mockResolvedValueOnce({ items: [item('base')], cursor: 'next', hasMore: true })
        .mockImplementationOnce(() => loadMore.promise)
        .mockImplementationOnce(() => search.promise)
      render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
      await act(async () => undefined)

      fireEvent.click(screen.getByRole('button', { name: '載入更多' }))
      const loadMoreSignal = list.mock.calls[1]![1]!.signal
      fireEvent.change(screen.getByRole('searchbox', { name: '搜尋媒體檔案' }), { target: { value: 'new' } })
      expect(loadMoreSignal?.aborted).toBe(true)
      expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(250))

      if (order === 'load-more-first') {
        await act(async () => loadMore.resolve({ items: [item('stale-page')], hasMore: false }))
        await act(async () => search.resolve({ items: [item('search-result')], hasMore: false }))
      } else {
        await act(async () => search.resolve({ items: [item('search-result')], hasMore: false }))
        await act(async () => loadMore.resolve({ items: [item('stale-page')], hasMore: false }))
      }

      expect(screen.getByText('search-result.jpg')).toBeInTheDocument()
      expect(screen.queryByText('stale-page.jpg')).not.toBeInTheDocument()
      expect(list).toHaveBeenLastCalledWith('collection-1', {
        query: 'new', limit: 100, signal: expect.any(AbortSignal),
      })
    },
  )

  it('resets the collection lifecycle and ignores late list, thumbnail, and viewer tickets', async () => {
    vi.useFakeTimers()
    const mediaApi = api()
    const staleSearch = deferred<ManagedMediaPage>()
    const nextCollection = deferred<ManagedMediaPage>()
    const staleTickets = deferred<ManagedContentTicketBatch>()
    const list = vi.spyOn(mediaApi, 'listCollectionItems').mockImplementation((collectionId, input) => {
      if (collectionId === 'collection-2') return nextCollection.promise
      if (input?.query) return staleSearch.promise
      return Promise.resolve({ items: [item('old')], cursor: 'old-next', hasMore: true })
    })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockImplementation(() => staleTickets.promise)
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await act(async () => undefined)
    const old = screen.getByRole('option', { name: /old\.jpg/ })
    fireEvent.click(old)
    act(() => intersectionCallback([intersectionEntry(screen.getByTestId('thumbnail-old'))], {} as IntersectionObserver))
    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋媒體檔案' }), { target: { value: 'stale' } })
    await act(() => vi.advanceTimersByTimeAsync(250))
    const staleSearchSignal = list.mock.calls.find(([, input]) => input?.query === 'stale')?.[1]?.signal
    old.focus()
    fireEvent.keyDown(old, { key: 'Enter' })
    expect(screen.getByRole('dialog')).toHaveTextContent('old.jpg')

    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-2" />)
    expect(staleSearchSignal?.aborted).toBe(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('old.jpg')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '預覽' })).toBeDisabled()
    await act(async () => nextCollection.resolve({ items: [item('new')], hasMore: false }))
    expect(screen.getByText('new.jpg')).toBeInTheDocument()

    await act(async () => staleSearch.resolve({ items: [item('late-list')], hasMore: false }))
    await act(async () => staleTickets.resolve({
      tickets: [{ itemId: 'old', contentUrl: '/api/assets/content?ticket=late', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'late' }],
      unavailableItemIds: [],
    }))
    expect(screen.queryByText('late-list.jpg')).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('ticket=late')
    expect(screen.getByText('new.jpg')).toBeInTheDocument()
  })

  it.each([
    new MediaSyncApiError(429, 'rate limited'),
    new MediaSyncApiError(503, 'unavailable'),
    new Error('offline'),
  ])('preserves list and selection when search fails with %s', async (failure) => {
    vi.useFakeTimers()
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('base')], hasMore: false })
      .mockRejectedValueOnce(failure)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await act(async () => undefined)
    fireEvent.click(screen.getByRole('option', { name: /base\.jpg/ }))
    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋媒體檔案' }), { target: { value: 'fail' } })
    await act(() => vi.advanceTimersByTimeAsync(250))

    expect(screen.getByText('base.jpg')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /base\.jpg/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('無法搜尋媒體檔案')
  })

  it('requests thumbnails only after intersection and renders safe native previews', async () => {
    const mediaApi = api()
    const image = item('image', 'image/png')
    const video = item('video', 'video/mp4')
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [image, video], hasMore: false })
    const tickets = vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockImplementation(async (_collectionId, ids) => ({
      tickets: ids.map((id) => ({ itemId: id, contentUrl: `/api/assets/content?ticket=${id}`, expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: id })),
      unavailableItemIds: [],
    }))
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await screen.findByText('image.jpg')
    expect(tickets).not.toHaveBeenCalled()
    expect(IntersectionObserver).toHaveBeenCalledTimes(1)

    const imageHost = screen.getByTestId('thumbnail-image')
    const videoHost = screen.getByTestId('thumbnail-video')
    act(() => intersectionCallback([
      intersectionEntry(imageHost),
      intersectionEntry(videoHost),
    ], {} as IntersectionObserver))
    const imagePreview = await screen.findByTestId('grid-image')
    expect(imagePreview).toHaveAttribute('loading', 'lazy')
    const videoPreview = await screen.findByTestId('grid-video')
    expect(videoPreview).toHaveAttribute('preload', 'metadata')
    expect(videoPreview).not.toHaveAttribute('controls')
    expect(videoPreview).toHaveAttribute('tabindex', '-1')
    const pause = vi.spyOn(videoPreview as HTMLVideoElement, 'pause')
    fireEvent.loadedMetadata(videoPreview)
    fireEvent.play(videoPreview)
    expect(pause).toHaveBeenCalled()
    expect(tickets.mock.calls.map(([, ids]) => ids)).toEqual([['image'], ['video']])
  })

  it('falls back to an icon when a thumbnail ticket or media decode fails', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('image'), item('video', 'video/mp4')], hasMore: false })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets')
      .mockRejectedValueOnce(new Error('ticket failed'))
      .mockResolvedValueOnce({
        tickets: [{ itemId: 'video', contentUrl: '/api/assets/content?ticket=video', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v' }],
        unavailableItemIds: [],
      })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await screen.findByText('image.jpg')
    act(() => intersectionCallback([
      intersectionEntry(screen.getByTestId('thumbnail-image')),
      intersectionEntry(screen.getByTestId('thumbnail-video')),
    ], {} as IntersectionObserver))
    expect(await screen.findByTestId('thumbnail-fallback-image')).toBeInTheDocument()
    fireEvent.error(await screen.findByTestId('grid-video'))
    expect(screen.getByTestId('thumbnail-fallback-video')).toBeInTheDocument()
  })
})
