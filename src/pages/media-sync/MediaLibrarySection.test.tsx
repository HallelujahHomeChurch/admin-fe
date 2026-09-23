import { act, fireEvent, render as testingRender, screen, waitFor, within } from '@testing-library/react'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import userEvent from '@testing-library/user-event'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  MediaSyncApi,
  MediaSyncApiError,
  type ManagedContentTicketBatch,
  type ManagedMediaItem,
  type ManagedMediaPage,
} from '../../lib/media-sync-api'
import { MediaLibrarySection } from './MediaLibrarySection'

vi.mock('../../preferences/locale-context', () => ({
  useLocale: () => ({
    locale: 'zh-Hant',
    messages: new Proxy({
      allowMultipleDownloads: '瀏覽器可能封鎖多檔下載，請允許本站下載多個檔案後重試。',
      cancel: '取消',
      close: '關閉',
      createdAt: '建立時間',
      deleteIrreversible: '刪除後無法復原。',
      deletePermanently: '永久刪除',
      download: '下載',
      emptyMediaLibrary: '沒有媒體檔案。',
      fileCount: '{count} 個檔案',
      fileName: '檔案名稱',
      fileSize: '檔案大小',
      fileType: '類型',
      keepPermanently: '永久保留',
      largeIcons: '大圖示',
      listView: '清單',
      loadMore: '載入更多',
      mediaLibrary: '媒體檔案',
      mediaContextMenu: '檔案操作',
      mediaLastUpdated: '最後更新 {time}',
      refresh: '重新整理',
      retentionState: '保留',
      retentionPeriod: '{days} 天',
      retentionRemaining: '剩餘 {days} 天', retentionExpired: '已到期', retentionLessThanDay: '不到 1 天',
      permanentRetention: '永久',
      mediaMutationRetry: '無法完成操作，目前的檔案與選取項目已保留，請重試。',
      mediaRefreshWarning: '已對目前可用檔案完成請求，但無法重新整理目前清單。',
      mediaDeleteResult: '已刪除 {deleted} 個檔案。',
      mediaDeleteResultWithAlreadyRemoved: '已刪除 {deleted} 個檔案；{alreadyRemoved} 個檔案先前已移除。',
      mediaDownloadResult: '已開始下載 {started} 個檔案；{failed} 個檔案失敗。',
      mediaRenamed: '檔案已重新命名。',
      mediaRenameValidationError: '檔案名稱無效，請修正後重試。',
      mediumIcons: '中圖示',
      preview: '預覽',
      removePermanentRetention: '取消永久保留',
      rename: '重新命名',
      retentionDays: '保留天數',
      retentionDaysInvalid: '請輸入 1 到 365 天。',
      retentionSaved: '保留天數已儲存。',
      permanentRetentionUpdated: '已更新目前可用檔案的永久保留設定。',
      save: '儲存',
      searchMediaLibrary: '搜尋媒體檔案',
      searchMediaLibraryError: '無法搜尋媒體檔案，目前的結果已保留。',
      smallIcons: '小圖示',
      viewMode: '檢視方式',
    }, { get: (target, key) => target[key as keyof typeof target] ?? String(key) }),
  }),
}))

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

function render(ui: ReactNode) {
  return testingRender(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ToastProvider dismissLabel="關閉">{children}</ToastProvider>
    ),
  })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause?: unknown) => void
  const promise = new Promise<T>((next, fail) => {
    resolve = next
    reject = fail
  })
  return { promise, resolve, reject }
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
        <MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />
      </StrictMode>,
    )

    expect(await screen.findByRole('option', { name: /strict\.jpg/ })).toBeInTheDocument()
  })

  it('uses one view dropdown with a dynamic icon and checked persisted selection', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), item('two'), item('three')], hasMore: false,
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const library = await screen.findByRole('listbox', { name: '媒體檔案' })
    expect(library).toHaveAttribute('data-view', 'medium')
    fireEvent.click(screen.getByRole('option', { name: /one\.jpg/ }))
    fireEvent.click(screen.getByRole('option', { name: /two\.jpg/ }), { ctrlKey: true })
    expect(screen.getByRole('option', { name: /one\.jpg/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /two\.jpg/ })).toHaveAttribute('aria-selected', 'true')

    expect(screen.getAllByRole('button', { name: '檢視方式' })).toHaveLength(1)
    for (const [label, mode, icon] of [['清單', 'list', 'list'], ['小圖示', 'small', 'rows'], ['中圖示', 'medium', 'grid'], ['大圖示', 'large', 'image']] as const) {
      await userEvent.click(screen.getByRole('button', { name: '檢視方式' }))
      const choice = screen.getByRole('menuitemradio', { name: label })
      await userEvent.click(choice)
      const surface = mode === 'list'
        ? screen.getByRole('grid', { name: '媒體檔案' }).closest('.media-library-table-frame')
        : screen.getByRole('listbox', { name: '媒體檔案' })
      expect(surface).toHaveAttribute('data-view', mode)
      expect(screen.getByRole('button', { name: '檢視方式' })).toHaveAttribute('data-view-icon', icon)
      expect(screen.getByRole(mode === 'list' ? 'row' : 'option', { name: /one\.jpg/ })).toHaveAttribute('aria-selected', 'true')
    }
    expect(localStorage.getItem('hhc-admin-media-view-mode')).toBe('large')
  })

  it('restores a valid view and ignores an invalid stored value', async () => {
    localStorage.setItem('hhc-admin-media-view-mode', 'small')
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('one')], hasMore: false })
    const { unmount } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)
    expect(await screen.findByRole('listbox', { name: '媒體檔案' })).toHaveAttribute('data-view', 'small')
    unmount()

    localStorage.setItem('hhc-admin-media-view-mode', 'secret')
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)
    expect(await screen.findByRole('listbox', { name: '媒體檔案' })).toHaveAttribute('data-view', 'medium')
  })

  it('shows selected-only icon actions, derives lock state, and opens only through Enter or double-click', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), item('two'), item('three')], hasMore: false,
    })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockResolvedValue({
      tickets: [{ itemId: 'two', contentUrl: '/api/assets/content?ticket=fresh', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'v1' }],
      unavailableItemIds: [],
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: /one\.jpg/ })
    const two = screen.getByRole('option', { name: /two\.jpg/ })
    const three = screen.getByRole('option', { name: /three\.jpg/ })
    const library = screen.getByRole('listbox', { name: '媒體檔案' })
    expect(within(library).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: '預覽' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重新命名' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '永久保留' })).not.toBeInTheDocument()
    fireEvent.click(one)
    fireEvent.click(two, { metaKey: true })
    fireEvent.click(three, { shiftKey: true })
    expect([one, two, three].every((node) => node.getAttribute('aria-selected') === 'true')).toBe(true)
    expect(screen.queryByRole('button', { name: '重新命名' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '永久保留' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '取消永久保留' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下載' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '永久刪除' })).toBeInTheDocument()
    two.focus()
    await userEvent.keyboard(' ')
    expect(two).toHaveAttribute('aria-selected', 'false')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByRole('dialog')).toHaveTextContent('two.jpg')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))

    fireEvent.doubleClick(two)
    expect(await screen.findByRole('dialog')).toHaveTextContent('two.jpg')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('button', { name: /預覽/ })).not.toBeInTheDocument()
  })

  it('renders an icon-only Admin table in list view and thumbnail plus filename only in grid views', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-08-21T12:34:56.000Z'))
    const mediaApi = api()
    const slides = {
      ...item('slides'),
      displayName: 'service-slides.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      retentionExempt: false,
    }
    const archive = { ...item('archive'), displayName: 'archive.pdf', mimeType: 'application/pdf', retentionExempt: true }
    const readme = { ...item('readme'), displayName: 'README', mimeType: 'text/plain', retentionExempt: false }
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [slides, archive, readme], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={30} />)

    await screen.findByText('service-slides.pptx')
    await userEvent.click(screen.getByRole('button', { name: '檢視方式' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: '清單' }))
    const table = screen.getByRole('grid', { name: '媒體檔案' })
    expect(table.tagName).toBe('TABLE')
    expect(table).toHaveAttribute('aria-multiselectable', 'true')
    expect(within(table).getByRole('columnheader', { name: '檔案名稱' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: '類型' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: '檔案大小' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: '建立時間' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: '保留' })).toBeInTheDocument()
    const slidesRow = within(table).getByRole('row', { name: 'service-slides.pptx' })
    const archiveRow = within(table).getByRole('row', { name: 'archive.pdf' })
    const readmeRow = within(table).getByRole('row', { name: 'README' })
    expect(within(slidesRow).getByTestId('list-icon-slides')).toBeInTheDocument()
    expect(within(slidesRow).queryByTestId('thumbnail-slides')).not.toBeInTheDocument()
    expect(within(slidesRow).getByText('PPTX')).toBeInTheDocument()
    expect(within(slidesRow).queryByText(slides.mimeType)).not.toBeInTheDocument()
    expect(within(slidesRow).getByText('剩餘 27 天')).toBeInTheDocument()
    expect(within(archiveRow).getByText('永久')).toBeInTheDocument()
    expect(within(readmeRow).getByText('text/plain')).toBeInTheDocument()
    fireEvent.click(slidesRow)
    expect(slidesRow).toHaveAttribute('aria-selected', 'true')

    await userEvent.click(screen.getByRole('button', { name: '檢視方式' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: '小圖示' }))
    const option = screen.getByRole('option', { name: 'service-slides.pptx' })
    expect(within(option).getByTestId('thumbnail-slides')).toBeInTheDocument()
    expect(within(option).getByText('service-slides.pptx')).toBeInTheDocument()
    expect(within(option).queryByText('類型')).not.toBeInTheDocument()
    expect(within(option).queryByText('建立時間')).not.toBeInTheDocument()
  })

  it('uses roving option focus for ArrowUp, ArrowDown, Home, and End', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), item('two'), item('three')], hasMore: false,
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: /one\.jpg/ })
    const two = screen.getByRole('option', { name: /two\.jpg/ })
    const three = screen.getByRole('option', { name: /three\.jpg/ })
    screen.getByRole('button', { name: '檢視方式' }).focus()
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

  it('clears selection from empty space', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('one')], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)
    const option = await screen.findByRole('option', { name: /one\.jpg/ })
    fireEvent.click(option)
    expect(option).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('listbox', { name: '媒體檔案' }))
    expect(option).toHaveAttribute('aria-selected', 'false')
  })

  it('loads beyond 100 items by cursor, deduplicates pages, and keeps selection capped at 100', async () => {
    const mediaApi = api()
    const first = Array.from({ length: 100 }, (_, index) => item(`item-${index + 1}`))
    const second = [item('item-100'), ...Array.from({ length: 5 }, (_, index) => item(`item-${index + 101}`))]
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: first, cursor: 'next', hasMore: true })
      .mockResolvedValueOnce({ items: second, hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    expect(await screen.findByText('item-100.jpg')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '載入更多' }))
    expect(await screen.findByText('item-105.jpg')).toBeInTheDocument()
    expect(screen.getAllByText('item-100.jpg')).toHaveLength(1)
    expect(screen.getByText('105 個檔案')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('collection-1', { cursor: 'next', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal) })
    expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('option', { name: 'item-1.jpg' }))
    fireEvent.click(screen.getByRole('option', { name: 'item-105.jpg' }), { shiftKey: true })
    expect(screen.getAllByRole('option').filter((option) => option.getAttribute('aria-selected') === 'true')).toHaveLength(100)
  })

  it('uses the supplied route query and ignores an aborted prior result', async () => {
    const mediaApi = api()
    const previous = deferred<ManagedMediaPage>()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockImplementationOnce(() => previous.promise)
      .mockResolvedValueOnce({ items: [item('new')], hasMore: false })
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="old" />)
    const oldSignal = list.mock.calls[0]![1]!.signal

    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="new" />)

    expect(oldSignal?.aborted).toBe(true)
    await waitFor(() => expect(list).toHaveBeenLastCalledWith('collection-1', {
      query: 'new', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal),
    }))
    expect(await screen.findByText('new.jpg')).toBeInTheDocument()
    await act(async () => previous.resolve({ items: [item('stale')], hasMore: false }))
    expect(screen.queryByText('stale.jpg')).not.toBeInTheDocument()
  })

  it('invalidates stale pagination before loading a changed route query', async () => {
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('old')], cursor: 'old-cursor', hasMore: true })
      .mockResolvedValueOnce({ items: [item('new')], hasMore: false })
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    expect(await screen.findByText('old.jpg')).toBeInTheDocument()
    vi.useFakeTimers()
    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="new" />)

    expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(list).toHaveBeenLastCalledWith('collection-1', {
      query: 'new', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal),
    })
    expect(screen.getByText('new.jpg')).toBeInTheDocument()
    expect(screen.queryByText('old.jpg')).not.toBeInTheDocument()
  })

  it('keeps visible results and reports a failed route search after invalidating pagination', async () => {
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('old')], cursor: 'old-cursor', hasMore: true })
      .mockRejectedValueOnce(new Error('offline'))
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    expect(await screen.findByText('old.jpg')).toBeInTheDocument()
    vi.useFakeTimers()
    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="new" />)

    expect(screen.queryByRole('button', { name: '載入更多' })).not.toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('無法搜尋媒體檔案，目前的結果已保留。')).toBeInTheDocument()
    expect(screen.getByText('old.jpg')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('collection-1', {
      query: 'new', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal),
    })
  })

  it('does not let a superseded debounced search restore loading after manual refresh', async () => {
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('old')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('fresh')], hasMore: false })
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await screen.findByText('old.jpg')
    vi.useFakeTimers()

    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="new" />)
    fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
    await act(async () => undefined)
    expect(screen.getByText('fresh.jpg')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
    })
    expect(list).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('listbox', { name: '媒體檔案' })).toHaveAttribute('aria-busy', 'false')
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
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)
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
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)
    await screen.findByText('image.jpg')
    act(() => intersectionCallback([
      intersectionEntry(screen.getByTestId('thumbnail-image')),
      intersectionEntry(screen.getByTestId('thumbnail-video')),
    ], {} as IntersectionObserver))
    expect(await screen.findByTestId('thumbnail-fallback-image')).toBeInTheDocument()
    fireEvent.error(await screen.findByTestId('grid-video'))
    expect(screen.getByTestId('thumbnail-fallback-video')).toBeInTheDocument()
  })

  it('renames one basename with a visible immutable extension and accepts duplicates', async () => {
    const mediaApi = api()
    const source = { ...item('source'), displayName: 'Sunday.photo.jpg' }
    const duplicate = { ...item('duplicate'), displayName: 'duplicate.jpg' }
    const saved = {
      ...source,
      displayName: 'duplicate.jpg',
    }
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [source, duplicate], hasMore: false })
      .mockResolvedValueOnce({ items: [saved, duplicate], hasMore: false })
    const rename = vi.spyOn(mediaApi, 'renameCollectionItem').mockResolvedValue(saved)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    await userEvent.click(await screen.findByRole('option', { name: 'Sunday.photo.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('.jpg')).toBeInTheDocument()
    const input = within(dialog).getByRole('textbox', { name: '檔案名稱' })
    expect(input).toHaveValue('Sunday.photo')
    await userEvent.clear(input)
    await userEvent.type(input, '  duplicate  ')
    await userEvent.click(within(dialog).getByRole('button', { name: '重新命名' }))

    expect(rename).toHaveBeenCalledWith('collection-1', 'source', 'duplicate.jpg', expect.any(String))
    expect(await screen.findAllByText('duplicate.jpg')).toHaveLength(2)
  })

  it('reapplies the active server query after rename and removes a non-matching item', async () => {
    const mediaApi = api()
    const source = { ...item('source'), displayName: 'foo.jpg' }
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [source], hasMore: false })
      .mockResolvedValueOnce({ items: [], hasMore: false })
    vi.spyOn(mediaApi, 'renameCollectionItem').mockResolvedValue({ ...source, displayName: 'bar.jpg' })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="foo" />)

    await screen.findByText('foo.jpg')
    await userEvent.click(screen.getByRole('option', { name: 'foo.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.clear(within(dialog).getByRole('textbox', { name: '檔案名稱' }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: '檔案名稱' }), 'bar')
    await userEvent.click(within(dialog).getByRole('button', { name: '重新命名' }))

    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(list).toHaveBeenLastCalledWith('collection-1', { query: 'foo', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal) })
    expect(screen.queryByText('bar.jpg')).not.toBeInTheDocument()
    expect(screen.getByText('檔案已重新命名。')).toBeInTheDocument()
  })

  it('replaces a stale search error with a refresh warning after a committed rename', async () => {
    const mediaApi = api()
    const source = { ...item('source'), displayName: 'foo.jpg' }
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [source], hasMore: false })
      .mockRejectedValueOnce(new Error('search offline'))
      .mockRejectedValueOnce(new Error('refresh offline'))
    vi.spyOn(mediaApi, 'renameCollectionItem').mockResolvedValue({ ...source, displayName: 'bar.jpg' })
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    await screen.findByText('foo.jpg')
    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="foo" />)
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('無法搜尋媒體檔案，目前的結果已保留。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('option', { name: 'foo.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.clear(within(dialog).getByRole('textbox', { name: '檔案名稱' }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: '檔案名稱' }), 'bar')
    await userEvent.click(within(dialog).getByRole('button', { name: '重新命名' }))

    expect(await screen.findByText('bar.jpg')).toBeInTheDocument()
    expect(screen.getByText('檔案已重新命名。')).toBeInTheDocument()
    expect(screen.getByText('已對目前可用檔案完成請求，但無法重新整理目前清單。')).toBeInTheDocument()
    expect(screen.queryByText('無法搜尋媒體檔案，目前的結果已保留。')).not.toBeInTheDocument()
    expect(screen.queryByText('無法完成操作，目前的檔案與選取項目已保留，請重試。')).not.toBeInTheDocument()
  })

  it('shows server rename validation and removes a missing item before refreshing', async () => {
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockResolvedValueOnce({ items: [], hasMore: false })
    const rename = vi.spyOn(mediaApi, 'renameCollectionItem')
      .mockRejectedValueOnce(new MediaSyncApiError(400, 'invalid'))
      .mockRejectedValueOnce(new MediaSyncApiError(404, 'missing'))
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    await userEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.clear(within(dialog).getByRole('textbox', { name: '檔案名稱' }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: '檔案名稱' }), 'bad')
    await userEvent.click(within(dialog).getByRole('button', { name: '重新命名' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('檔案名稱無效')
    expect(screen.getByText('one.jpg')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: '重新命名' }))
    await waitFor(() => expect(screen.queryByText('one.jpg')).not.toBeInTheDocument())
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(rename).toHaveBeenCalledTimes(2)
  })

  it('sets and clears permanent retention for a batch without clearing selection', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one'), item('two')], hasMore: false })
      .mockResolvedValueOnce({ items: [{ ...item('one'), retentionExempt: true }, { ...item('two'), retentionExempt: true }], hasMore: false })
      .mockResolvedValueOnce({ items: [item('one'), item('two')], hasMore: false })
    const setRetention = vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockResolvedValue()
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    const two = screen.getByRole('option', { name: 'two.jpg' })
    fireEvent.click(one)
    fireEvent.click(two, { metaKey: true })
    await userEvent.click(screen.getByRole('button', { name: '永久保留' }))
    expect(setRetention).toHaveBeenLastCalledWith('collection-1', ['one', 'two'], true, expect.any(String))
    expect(one).toHaveAttribute('aria-selected', 'true')
    expect(two).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: '取消永久保留' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '取消永久保留' }))
    expect(setRetention).toHaveBeenLastCalledWith('collection-1', ['one', 'two'], false, expect.any(String))
    expect(one).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: '永久保留' })).toBeInTheDocument()
  })

  it('waits for permanent-retention success before changing item state', async () => {
    const mediaApi = api()
    const pending = deferred<void>()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockResolvedValueOnce({ items: [{ ...item('one'), retentionExempt: true }], hasMore: false })
    vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockImplementation(() => pending.promise)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    await userEvent.click(one)
    await userEvent.click(screen.getByRole('button', { name: '永久保留' }))
    expect(screen.getByRole('button', { name: '永久保留' })).toBeInTheDocument()
    expect(one).toHaveAttribute('aria-selected', 'true')

    await act(async () => pending.resolve())
    expect(screen.getByRole('button', { name: '取消永久保留' })).toBeInTheDocument()
    expect(one).toHaveAttribute('aria-selected', 'true')
  })

  it('refreshes permanent-retention truth and drops items deleted before the batch mutation', async () => {
    const mediaApi = api()
    const refreshed = { ...item('one'), retentionExempt: true }
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one'), item('two')], hasMore: false })
      .mockResolvedValueOnce({ items: [refreshed], hasMore: false })
    vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockResolvedValue()
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    fireEvent.click(one)
    fireEvent.click(screen.getByRole('option', { name: 'two.jpg' }), { metaKey: true })
    await userEvent.click(screen.getByRole('button', { name: '永久保留' }))

    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('option', { name: 'one.jpg' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: '取消永久保留' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'two.jpg' })).not.toBeInTheDocument()
    expect(screen.getByText('已更新目前可用檔案的永久保留設定。')).toBeInTheDocument()
  })

  it('uses the latest route query for authoritative refresh after a pending mutation', async () => {
    const mediaApi = api()
    const mutation = deferred<void>()
    const pendingSearch = deferred<ManagedMediaPage>()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockImplementationOnce(() => pendingSearch.promise)
      .mockResolvedValueOnce({ items: [{ ...item('latest'), retentionExempt: true }], hasMore: false })
    vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockImplementation(() => mutation.promise)
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="old" />)
    await userEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '永久保留' }))
    vi.useFakeTimers()

    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="new" />)
    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
    })
    const staleSignal = list.mock.calls[1]![1]!.signal
    await act(async () => mutation.resolve())

    expect(staleSignal?.aborted).toBe(true)
    expect(list).toHaveBeenLastCalledWith('collection-1', {
      query: 'new', limit: 100, sort: 'created', direction: 'desc', signal: expect.any(AbortSignal),
    })
    expect(screen.getByText('latest.jpg')).toBeInTheDocument()
    await act(async () => pendingSearch.resolve({ items: [item('stale')], hasMore: false }))
    expect(screen.queryByText('stale.jpg')).not.toBeInTheDocument()
  })

  it.each([
    ['keep', item('one'), '永久保留', true],
    ['remove', { ...item('one'), retentionExempt: true }, '取消永久保留', false],
  ] as const)('reports a committed %s request before its authoritative refresh settles', async (
    _operation,
    initialItem,
    actionLabel,
    retentionExempt,
  ) => {
    const mediaApi = api()
    const refresh = deferred<ManagedMediaPage>()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [initialItem], hasMore: false })
      .mockImplementationOnce(() => refresh.promise)
    const setRetention = vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockResolvedValue()
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    await userEvent.click(one)
    await userEvent.click(screen.getByRole('button', { name: actionLabel }))

    expect(setRetention).toHaveBeenCalledWith(
      'collection-1',
      ['one'],
      retentionExempt,
      expect.any(String),
    )
    expect(screen.getByText('已更新目前可用檔案的永久保留設定。')).toBeInTheDocument()

    await act(async () => refresh.reject(new MediaSyncApiError(503, 'refresh unavailable')))

    expect(screen.getByText('已更新目前可用檔案的永久保留設定。')).toBeInTheDocument()
    expect(await screen.findByText('已對目前可用檔案完成請求，但無法重新整理目前清單。')).toBeInTheDocument()
    expect(screen.queryByText('無法完成操作，目前的檔案與選取項目已保留，請重試。')).not.toBeInTheDocument()
    expect(within(one).queryByText('永久保留')).not.toBeInTheDocument()
  })

  it('invalidates a stale list request before applying a rename result', async () => {
    const mediaApi = api()
    const stale = deferred<ManagedMediaPage>()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockImplementationOnce(() => stale.promise)
    vi.spyOn(mediaApi, 'renameCollectionItem').mockResolvedValue({ ...item('one'), displayName: 'renamed.jpg' })
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)
    await act(async () => undefined)

    const one = screen.getByRole('option', { name: 'one.jpg' })
    fireEvent.click(one)
    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="pending" />)
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    const staleSignal = list.mock.calls[1]![1]!.signal
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.clear(within(dialog).getByRole('textbox', { name: '檔案名稱' }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: '檔案名稱' }), 'renamed')
    await userEvent.click(within(dialog).getByRole('button', { name: '重新命名' }))

    expect(staleSignal?.aborted).toBe(true)
    expect(screen.getByText('renamed.jpg')).toBeInTheDocument()
    await act(async () => stale.resolve({ items: [item('stale')], hasMore: false }))
    expect(screen.queryByText('stale.jpg')).not.toBeInTheDocument()
    expect(screen.getByText('renamed.jpg')).toBeInTheDocument()
  })

  it.each([
    new MediaSyncApiError(429, 'rate limited'),
    new MediaSyncApiError(503, 'unavailable'),
    new Error('offline'),
  ])('preserves the list and selection when a permanent-retention mutation fails with %s', async (failure) => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('one')], hasMore: false })
    vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockRejectedValue(failure)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    await userEvent.click(one)
    await userEvent.click(screen.getByRole('button', { name: '永久保留' }))

    expect(one).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('one.jpg')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('已保留，請重試')
  })

  it('opens the shared file context menu from pointer and keyboard with state-derived actions', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({
      items: [item('one'), { ...item('two'), retentionExempt: true }], hasMore: false,
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    const two = screen.getByRole('option', { name: 'two.jpg' })
    fireEvent.click(one)
    fireEvent.contextMenu(two, { clientX: 40, clientY: 80 })
    expect(one).toHaveAttribute('aria-selected', 'false')
    expect(two).toHaveAttribute('aria-selected', 'true')
    const menu = screen.getByRole('menu', { name: '檔案操作' })
    expect(within(menu).getByRole('menuitem', { name: '重新命名' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '取消永久保留' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '下載' })).toBeInTheDocument()
    const deleteAction = within(menu).getByRole('menuitem', { name: '永久刪除' })
    expect(deleteAction).toHaveTextContent('Delete')
    await userEvent.click(deleteAction)
    expect(screen.getByRole('alertdialog')).toHaveTextContent('刪除後無法復原。')
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '取消' }))

    two.focus()
    fireEvent.keyDown(two, { key: 'ContextMenu' })
    expect(screen.getByRole('menu', { name: '檔案操作' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyDown(two, { key: 'F10', shiftKey: true })
    expect(screen.getByRole('menu', { name: '檔案操作' })).toBeInTheDocument()
  })

  it('opens Delete confirmation only for an unmodified shortcut in an actionable state', async () => {
    const mediaApi = api()
    const pending = deferred<void>()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockResolvedValueOnce({ items: [{ ...item('one'), retentionExempt: true }], hasMore: false })
    vi.spyOn(mediaApi, 'setCollectionItemsRetention').mockImplementation(() => pending.promise)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const option = await screen.findByRole('option', { name: 'one.jpg' })
    fireEvent.keyDown(document, { key: 'Delete' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    fireEvent.click(option)
    for (const event of [
      { key: 'Backspace' },
      { key: 'Delete', ctrlKey: true },
      { key: 'Delete', metaKey: true },
      { key: 'Delete', altKey: true },
      { key: 'Delete', shiftKey: true },
    ]) {
      fireEvent.keyDown(document, event)
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    }

    const externalDialog = document.createElement('div')
    externalDialog.setAttribute('role', 'dialog')
    document.body.append(externalDialog)
    fireEvent.keyDown(document, { key: 'Delete' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    externalDialog.remove()

    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const input = within(screen.getByRole('dialog')).getByRole('textbox', { name: '檔案名稱' })
    fireEvent.keyDown(input, { key: 'Delete' })
    fireEvent.keyDown(document, { key: 'Delete' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '取消' }))

    await userEvent.click(screen.getByRole('button', { name: '永久保留' }))
    fireEvent.keyDown(document, { key: 'Delete' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await act(async () => pending.resolve())

    fireEvent.keyDown(document, { key: 'Delete' })
    expect(screen.getByRole('alertdialog')).toHaveTextContent('刪除後無法復原。')
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '取消' }))
    expect(option).toHaveAttribute('aria-selected', 'true')
  })

  it('polls only while visible, refreshes on focus and manual action, and preserves query and surviving selection', async () => {
    vi.useFakeTimers()
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one'), item('two')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('one'), item('three')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('one'), item('four')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('one'), item('five')], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="photo" />)
    await act(async () => undefined)
    const one = screen.getByRole('option', { name: 'one.jpg' })
    fireEvent.click(one)
    fireEvent.click(screen.getByRole('option', { name: 'two.jpg' }), { metaKey: true })

    await act(async () => {
      vi.advanceTimersByTime(10_000)
      await Promise.resolve()
    })
    expect(list).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('option', { name: 'one.jpg' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('option', { name: 'two.jpg' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'three.jpg' })).toHaveAttribute('aria-selected', 'false')

    visibility = 'hidden'
    await act(async () => vi.advanceTimersByTime(10_000))
    expect(list).toHaveBeenCalledTimes(2)
    visibility = 'visible'
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(list).toHaveBeenCalledTimes(3)
    fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
    await act(async () => undefined)
    expect(list).toHaveBeenCalledTimes(4)
    expect(list.mock.calls.every(([, options]) => options?.query === 'photo')).toBe(true)
    expect(screen.getByText(/最後更新/)).toBeInTheDocument()
  })

  it.each(['medium', 'list'] as const)('keeps the empty state mounted while refreshing the %s view', async (view) => {
    localStorage.setItem('hhc-admin-media-view-mode', view)
    const mediaApi = api()
    const refresh = deferred<ManagedMediaPage>()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [], hasMore: false })
      .mockImplementationOnce(() => refresh.promise)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    expect(await screen.findByText('沒有媒體檔案。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '重新整理' }))

    expect(list).toHaveBeenCalledTimes(2)
    expect(screen.getByText('沒有媒體檔案。')).toBeInTheDocument()
    await act(async () => refresh.resolve({ items: [], hasMore: false }))
  })

  it('aborts an obsolete poll when focus starts a newer refresh', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const mediaApi = api()
    const stale = deferred<ManagedMediaPage>()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockImplementationOnce(() => stale.promise)
      .mockResolvedValueOnce({ items: [item('fresh')], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="photo" />)
    await act(async () => undefined)
    await act(async () => vi.advanceTimersByTime(10_000))
    const staleSignal = list.mock.calls[1]![1]!.signal

    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(staleSignal?.aborted).toBe(true)
    expect(screen.getByText('fresh.jpg')).toBeInTheDocument()
    await act(async () => stale.resolve({ items: [item('stale')], hasMore: false }))
    expect(screen.queryByText('stale.jpg')).not.toBeInTheDocument()
  })

  it('requires irreversible confirmation and deletes permanent and already-removed items', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({
        items: [{ ...item('one'), retentionExempt: true }, item('two')],
        hasMore: false,
      })
      .mockResolvedValueOnce({ items: [], hasMore: false })
    const remove = vi.spyOn(mediaApi, 'deleteCollectionItems').mockResolvedValue({ deleted: 1, alreadyRemoved: 1 })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    fireEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    fireEvent.click(screen.getByRole('option', { name: 'two.jpg' }), { metaKey: true })
    await userEvent.click(screen.getByRole('button', { name: '永久刪除' }))
    expect(remove).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('刪除後無法復原。')
    await userEvent.click(within(dialog).getByRole('button', { name: '永久刪除' }))

    expect(remove).toHaveBeenCalledWith('collection-1', ['one', 'two'], expect.any(String))
    expect(screen.queryByText('one.jpg')).not.toBeInTheDocument()
    expect(screen.queryByText('two.jpg')).not.toBeInTheDocument()
    expect(await within(screen.getByRole('region', { name: 'Notifications' })).findByText(
      '已刪除 1 個檔案；1 個檔案先前已移除。',
    )).toBeInTheDocument()
  })

  it('deletes the immutable selection snapshot captured when confirmation opens', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one'), item('two')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('two')], hasMore: false })
    const remove = vi.spyOn(mediaApi, 'deleteCollectionItems').mockResolvedValue({ deleted: 1, alreadyRemoved: 0 })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    const one = await screen.findByRole('option', { name: 'one.jpg' })
    const two = screen.getByRole('option', { name: 'two.jpg' })
    fireEvent.click(one)
    await userEvent.click(screen.getByRole('button', { name: '永久刪除' }))
    fireEvent.click(two)
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '永久刪除' }))

    expect(remove).toHaveBeenCalledWith('collection-1', ['one'], expect.any(String))
    expect(await screen.findByRole('option', { name: 'two.jpg' })).toBeInTheDocument()
  })

  it('keeps committed deletion truth and success copy when its follow-up refresh fails', async () => {
    const mediaApi = api()
    vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockRejectedValueOnce(new Error('offline'))
    vi.spyOn(mediaApi, 'deleteCollectionItems').mockResolvedValue({ deleted: 1, alreadyRemoved: 0 })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    await userEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '永久刪除' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '永久刪除' }))

    expect(screen.queryByRole('option', { name: 'one.jpg' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Notifications' })).getByText('已刪除 1 個檔案。')).toBeInTheDocument()
    expect(screen.queryByText(/0 個檔案先前已移除/)).not.toBeInTheDocument()
    expect(screen.getByText('已對目前可用檔案完成請求，但無法重新整理目前清單。')).toBeInTheDocument()
    expect(screen.queryByText('無法完成操作，目前的檔案與選取項目已保留，請重試。')).not.toBeInTheDocument()
  })

  it('keeps a leading-dot extension immutable and does not submit a backend-invalid basename', async () => {
    const mediaApi = api()
    const dotfile = { ...item('dotfile'), displayName: '.env' }
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [dotfile], hasMore: false })
    const rename = vi.spyOn(mediaApi, 'renameCollectionItem')
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    await userEvent.click(await screen.findByRole('option', { name: '.env' }))
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('.env')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: '檔案名稱' })).toHaveValue('')
    expect(within(dialog).getByRole('button', { name: '重新命名' })).toBeDisabled()
    expect(rename).not.toHaveBeenCalled()
  })

  it('treats a trailing dot as the immutable extension', async () => {
    const mediaApi = api()
    const trailingDot = { ...item('trailing'), displayName: 'notes.' }
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [trailingDot], hasMore: false })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    await userEvent.click(await screen.findByRole('option', { name: 'notes.' }))
    await userEvent.click(screen.getByRole('button', { name: '重新命名' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('textbox', { name: '檔案名稱' })).toHaveValue('notes')
    expect(within(dialog).getByText((content, element) => element?.tagName === 'SPAN' && content === '.')).toBeInTheDocument()
  })

  it('downloads separate tickets and reports started, failed, and browser permission guidance', async () => {
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one'), item('two')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockResolvedValue({
      tickets: [{ itemId: 'one', contentUrl: '/api/assets/content?ticket=one', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'one' }],
      unavailableItemIds: ['two'],
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    fireEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    fireEvent.click(screen.getByRole('option', { name: 'two.jpg' }), { metaKey: true })
    await userEvent.click(screen.getByRole('button', { name: '下載' }))

    expect(click).toHaveBeenCalledTimes(1)
    expect(document.querySelector('a[href*="ticket="]')).toBeNull()
    expect(await screen.findByText(/1.*1.*瀏覽器可能封鎖多檔下載/)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('ticket=one')
    expect(document.body.textContent).not.toContain('.zip')
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('option', { name: 'one.jpg' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('option', { name: 'two.jpg' })).not.toBeInTheDocument()
  })

  it('lets a pending search finish after a fully successful download', async () => {
    const mediaApi = api()
    const list = vi.spyOn(mediaApi, 'listCollectionItems')
      .mockResolvedValueOnce({ items: [item('one')], hasMore: false })
      .mockResolvedValueOnce({ items: [item('search-result')], hasMore: false })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockResolvedValue({
      tickets: [{ itemId: 'one', contentUrl: '/api/assets/content?ticket=one', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'one' }],
      unavailableItemIds: [],
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { rerender } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" />)

    await userEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    rerender(<MediaLibrarySection api={mediaApi} collectionId="collection-1" query="search" />)
    await userEvent.click(screen.getByRole('button', { name: '下載' }))

    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(list.mock.calls[1]![1]!.signal?.aborted).toBe(false)
    expect(screen.getByText('search-result.jpg')).toBeInTheDocument()
  })

  it('does not continue a pending download after unmount', async () => {
    const mediaApi = api()
    const pending = deferred<ManagedContentTicketBatch>()
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items: [item('one')], hasMore: false })
    const tickets = vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockImplementation(() => pending.promise)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { unmount } = render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    await userEvent.click(await screen.findByRole('option', { name: 'one.jpg' }))
    await userEvent.click(screen.getByRole('button', { name: '下載' }))
    const signal = tickets.mock.calls[0]?.[2]
    unmount()
    expect(signal?.aborted).toBe(true)
    await act(async () => pending.resolve({
      tickets: [{ itemId: 'one', contentUrl: '/api/assets/content?ticket=late', expiresAt: new Date(Date.now() + 60_000).toISOString(), etag: 'late' }],
      unavailableItemIds: [],
    }))

    expect(click).not.toHaveBeenCalled()
    expect(document.querySelector('a[href*="ticket="]')).toBeNull()
  })

  it('starts 100 distinct temporary-anchor downloads without creating a ZIP', async () => {
    const mediaApi = api()
    const items = Array.from({ length: 100 }, (_, index) => item(`item-${index + 1}`))
    vi.spyOn(mediaApi, 'listCollectionItems').mockResolvedValue({ items, hasMore: false })
    vi.spyOn(mediaApi, 'issueCollectionItemTickets').mockImplementation(async (_collectionId, itemIds) => ({
      tickets: itemIds.map((itemId) => ({
        itemId,
        contentUrl: `/api/assets/content?ticket=${itemId}`,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        etag: itemId,
      })),
      unavailableItemIds: [],
    }))
    const downloads: Array<{ href: string | null; name: string }> = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ href: this.getAttribute('href'), name: this.download })
    })
    render(<MediaLibrarySection api={mediaApi} collectionId="collection-1" retentionDays={14} />)

    fireEvent.click(await screen.findByRole('option', { name: 'item-1.jpg' }))
    fireEvent.click(screen.getByRole('option', { name: 'item-100.jpg' }), { shiftKey: true })
    await userEvent.click(screen.getByRole('button', { name: '下載' }))

    expect(downloads).toHaveLength(100)
    expect(new Set(downloads.map(({ href }) => href))).toHaveLength(100)
    expect(downloads.every(({ name }) => name.endsWith('.jpg') && !name.endsWith('.zip'))).toBe(true)
    expect(document.querySelector('a[href*="ticket="]')).toBeNull()
  })
})
