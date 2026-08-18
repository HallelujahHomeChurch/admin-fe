import { Button, Input, TextField } from '@hallelujahhomechurch/ui'
import { File, FileText, Grid2X2, Image, List, Music, Rows3, Video } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'

import { selectMediaItem, type MediaSelectionState } from '../../lib/media-selection'
import type { ManagedContentTicket, ManagedMediaItem, MediaSyncApi } from '../../lib/media-sync-api'
import { MediaViewer } from './MediaViewer'

const viewPreferenceKey = 'hhc-admin-media-view-mode'
const viewModes = ['list', 'small', 'medium', 'large'] as const
type ViewMode = (typeof viewModes)[number]

type MediaLibrarySectionProps = {
  api: MediaSyncApi
  collectionId: string
}

export function MediaLibrarySection({ api, collectionId }: MediaLibrarySectionProps) {
  return <MediaLibraryCollection key={collectionId} api={api} collectionId={collectionId} />
}

function MediaLibraryCollection({ api, collectionId }: MediaLibrarySectionProps) {
  const [items, setItems] = useState<ManagedMediaItem[]>([])
  const [cursor, setCursor] = useState<string>()
  const [hasMore, setHasMore] = useState(false)
  const [selection, setSelection] = useState<MediaSelectionState>({ selectedIds: new Set() })
  const [viewerItem, setViewerItem] = useState<ManagedMediaItem | null>(null)
  const [view, setView] = useState<ViewMode>(readViewPreference)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [searchError, setSearchError] = useState(false)
  const [thumbnailTickets, setThumbnailTickets] = useState<Record<string, ManagedContentTicket>>({})
  const [thumbnailFailures, setThumbnailFailures] = useState<Set<string>>(new Set())
  const initialLoad = useRef(true)
  const itemsRef = useRef(items)
  const itemElements = useRef(new Map<string, HTMLElement>())
  const observerRef = useRef<IntersectionObserver | null>(null)
  const observedElements = useRef(new Map<string, Element>())
  const attemptedThumbnails = useRef(new Set<string>())
  const loadMoreController = useRef<AbortController | null>(null)
  const listController = useRef<AbortController | null>(null)
  const requestGeneration = useRef(0)
  const active = useRef(true)

  itemsRef.current = items

  function invalidateListRequests() {
    requestGeneration.current += 1
    listController.current?.abort()
    loadMoreController.current?.abort()
  }

  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
      invalidateListRequests()
    }
  }, [])

  const requestThumbnail = useCallback((item: ManagedMediaItem) => {
    if (!supportsThumbnail(item) || attemptedThumbnails.current.has(item.id)) return
    attemptedThumbnails.current.add(item.id)
    void api.issueCollectionItemTickets(collectionId, [item.id])
      .then((result) => {
        if (!active.current) return
        const ticket = result.tickets.find((candidate) => candidate.itemId === item.id)
        if (!ticket) throw new Error('thumbnail_unavailable')
        setThumbnailTickets((current) => ({ ...current, [item.id]: ticket }))
      })
      .catch(() => {
        if (active.current) setThumbnailFailures((current) => new Set(current).add(item.id))
      })
  }, [api, collectionId])

  useEffect(() => {
    if (!('IntersectionObserver' in globalThis)) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const itemId = (entry.target as HTMLElement).dataset.thumbnailId
        const item = itemsRef.current.find((candidate) => candidate.id === itemId)
        if (item) requestThumbnail(item)
      }
    })
    observerRef.current = observer
    for (const element of observedElements.current.values()) observer.observe(element)
    return () => {
      observer.disconnect()
      observerRef.current = null
    }
  }, [requestThumbnail])

  useEffect(() => {
    const generation = ++requestGeneration.current
    const controller = new AbortController()
    listController.current = controller
    const search = query.trim()
    const run = () => {
      setLoading(true)
      setSearchError(false)
      void api.listCollectionItems(collectionId, {
        ...(search ? { query: search } : {}), limit: 100, signal: controller.signal,
      }).then((page) => {
        if (!active.current || controller.signal.aborted || generation !== requestGeneration.current) return
        const next = page.items.slice(0, 100)
        setItems(next)
        setCursor(page.cursor)
        setHasMore(page.hasMore && next.length < 100)
        setSelection((current) => keepLoadedSelection(current, next))
      }).catch(() => {
        if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setSearchError(true)
      }).finally(() => {
        if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setLoading(false)
      })
    }
    const timer = initialLoad.current ? undefined : window.setTimeout(run, 250)
    if (initialLoad.current) {
      initialLoad.current = false
      run()
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      controller.abort()
      if (listController.current === controller) listController.current = null
    }
  }, [api, collectionId, query])

  async function loadMore() {
    if (!cursor || loading || items.length >= 100) return
    loadMoreController.current?.abort()
    const controller = new AbortController()
    const generation = requestGeneration.current
    loadMoreController.current = controller
    setLoading(true)
    try {
      const page = await api.listCollectionItems(collectionId, {
        ...(query.trim() ? { query: query.trim() } : {}),
        cursor,
        limit: 100 - items.length,
        signal: controller.signal,
      })
      if (!active.current || controller.signal.aborted || generation !== requestGeneration.current) return
      const next = [...items, ...page.items].slice(0, 100)
      setItems(next)
      setCursor(page.cursor)
      setHasMore(page.hasMore && next.length < 100)
    } catch {
      if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setSearchError(true)
    } finally {
      if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setLoading(false)
      if (loadMoreController.current === controller) loadMoreController.current = null
    }
  }

  function changeQuery(next: string) {
    invalidateListRequests()
    setCursor(undefined)
    setHasMore(false)
    setLoading(false)
    setSearchError(false)
    setQuery(next)
  }

  function select(item: ManagedMediaItem, event: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>) {
    setSelection((current) => selectMediaItem(current, items.map((candidate) => candidate.id), item.id, {
      toggle: event.ctrlKey || event.metaKey,
      range: event.shiftKey,
    }))
  }

  function changeView(next: ViewMode) {
    setView(next)
    writeViewPreference(next)
  }

  function moveFocus(itemId: string, key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End') {
    const current = items.findIndex((item) => item.id === itemId)
    const index = key === 'Home'
      ? 0
      : key === 'End'
        ? items.length - 1
        : key === 'ArrowUp'
          ? Math.max(0, current - 1)
          : Math.min(items.length - 1, current + 1)
    const next = items[index]
    if (!next) return
    setSelection((state) => ({ ...state, focusedId: next.id }))
    itemElements.current.get(next.id)?.focus()
  }

  function observeThumbnail(itemId: string, element: HTMLElement | null) {
    const previous = observedElements.current.get(itemId)
    if (previous && previous !== element) observerRef.current?.unobserve(previous)
    if (!element) {
      observedElements.current.delete(itemId)
      return
    }
    observedElements.current.set(itemId, element)
    observerRef.current?.observe(element)
  }

  function failThumbnail(itemId: string) {
    setThumbnailFailures((current) => new Set(current).add(itemId))
  }

  const previewItem = items.find((item) => item.id === selection.focusedId)
    ?? items.find((item) => selection.selectedIds.has(item.id))

  return (
    <section className="media-library-section">
      <header className="media-library-header">
        <div>
          <h2>媒體檔案</h2>
          <p>{items.length} 個檔案</p>
        </div>
        <div className="media-library-tools">
          <TextField aria-label="搜尋媒體檔案" value={query} onChange={changeQuery}>
            <Input type="search" placeholder="搜尋媒體檔案" />
          </TextField>
          <div className="media-library-view-switcher" aria-label="檢視方式" role="group">
            <ViewButton active={view === 'list'} label="清單" onPress={() => changeView('list')}><List /></ViewButton>
            <ViewButton active={view === 'small'} label="小圖示" onPress={() => changeView('small')}><Rows3 /></ViewButton>
            <ViewButton active={view === 'medium'} label="中圖示" onPress={() => changeView('medium')}><Grid2X2 /></ViewButton>
            <ViewButton active={view === 'large'} label="大圖示" onPress={() => changeView('large')}><Image /></ViewButton>
          </div>
          <Button
            aria-label={previewItem ? `預覽 ${previewItem.displayName}` : '預覽'}
            isDisabled={!previewItem}
            size="sm"
            variant="outline"
            onPress={() => previewItem && setViewerItem(previewItem)}
          >
            預覽
          </Button>
        </div>
      </header>
      {searchError ? <p className="form-error" role="alert">無法搜尋媒體檔案，目前的結果已保留。</p> : null}
      <div
        aria-busy={loading}
        aria-label="媒體檔案"
        aria-multiselectable="true"
        className="media-library-items"
        data-view={view}
        role="listbox"
        onClick={(event) => {
          if (event.currentTarget === event.target) setSelection({ selectedIds: new Set() })
        }}
      >
        {items.map((item) => (
          <article
            aria-label={item.displayName}
            aria-selected={selection.selectedIds.has(item.id)}
            className="media-library-item"
            key={item.id}
            role="option"
            ref={(element) => {
              if (element) itemElements.current.set(item.id, element)
              else itemElements.current.delete(item.id)
            }}
            tabIndex={selection.focusedId === item.id || (!selection.focusedId && item === items[0]) ? 0 : -1}
            onClick={(event) => {
              event.stopPropagation()
              event.currentTarget.focus()
              select(item, event)
            }}
            onDoubleClick={(event) => {
              event.stopPropagation()
              setViewerItem(item)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Home' || event.key === 'End') {
                event.preventDefault()
                moveFocus(item.id, event.key)
              }
              if (event.key === ' ') {
                event.preventDefault()
                setSelection((current) => selectMediaItem(current, items.map((candidate) => candidate.id), item.id, { toggle: true, range: false }))
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                setViewerItem(item)
              }
            }}
            onFocus={() => setSelection((state) => state.focusedId === item.id ? state : { ...state, focusedId: item.id })}
          >
            <div className="media-library-thumbnail" data-testid={`thumbnail-${item.id}`} data-thumbnail-id={item.id} ref={(element) => observeThumbnail(item.id, element)}>
              <Thumbnail item={item} ticket={thumbnailTickets[item.id]} failed={thumbnailFailures.has(item.id)} onFail={() => failThumbnail(item.id)} />
            </div>
            <div className="media-library-item-copy">
              <strong>{item.displayName}</strong>
              <dl>
                <div><dt>建立時間</dt><dd>{new Date(item.createdAt).toLocaleString()}</dd></div>
                <div><dt>類型</dt><dd>{item.mimeType}</dd></div>
              </dl>
            </div>
          </article>
        ))}
        {!loading && items.length === 0 ? <p className="media-library-empty">沒有媒體檔案。</p> : null}
      </div>
      {hasMore && items.length < 100 ? <Button variant="outline" onPress={() => void loadMore()}>載入更多</Button> : null}
      <MediaViewer api={api} collectionId={collectionId} item={viewerItem} onClose={() => setViewerItem(null)} />
    </section>
  )
}

function ViewButton({ active, children, label, onPress }: { active: boolean; children: ReactNode; label: string; onPress: () => void }) {
  return <Button aria-label={label} aria-pressed={active} size="sm" variant={active ? 'soft' : 'ghost'} onPress={onPress}>{children}</Button>
}

function Thumbnail({ item, ticket, failed, onFail }: { item: ManagedMediaItem; ticket?: ManagedContentTicket; failed: boolean; onFail: () => void }) {
  if (failed || !ticket) return <ThumbnailIcon item={item} failed={failed} />
  if (item.mimeType.startsWith('image/')) {
    return <img alt="" data-testid="grid-image" loading="lazy" src={ticket.contentUrl} onError={onFail} />
  }
  if (item.mimeType.startsWith('video/')) {
    return (
      <video
        aria-hidden="true"
        data-testid="grid-video"
        muted
        playsInline
        preload="metadata"
        src={ticket.contentUrl}
        tabIndex={-1}
        onError={onFail}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget
          video.pause()
          try {
            video.currentTime = Number.isFinite(video.duration) ? Math.min(1, video.duration / 2) : 0
          } catch {
            onFail()
          }
        }}
        onPlay={(event) => event.currentTarget.pause()}
        onSeeked={(event) => event.currentTarget.pause()}
      />
    )
  }
  return <ThumbnailIcon item={item} />
}

function ThumbnailIcon({ item, failed = false }: { item: ManagedMediaItem; failed?: boolean }) {
  const props = { 'aria-hidden': true, 'data-testid': failed ? `thumbnail-fallback-${item.id}` : undefined }
  if (item.mimeType.startsWith('image/')) return <Image {...props} />
  if (item.mimeType.startsWith('video/')) return <Video {...props} />
  if (item.mimeType.startsWith('audio/')) return <Music {...props} />
  if (item.mimeType === 'application/pdf') return <FileText {...props} />
  return <File {...props} />
}

function supportsThumbnail(item: ManagedMediaItem) {
  return item.mimeType.startsWith('image/') || item.mimeType.startsWith('video/')
}

function keepLoadedSelection(current: MediaSelectionState, items: ManagedMediaItem[]): MediaSelectionState {
  const loaded = new Set(items.map((item) => item.id))
  const selectedIds = new Set([...current.selectedIds].filter((id) => loaded.has(id)))
  return {
    selectedIds,
    ...(current.anchorId && loaded.has(current.anchorId) ? { anchorId: current.anchorId } : {}),
    ...(current.focusedId && loaded.has(current.focusedId) ? { focusedId: current.focusedId } : {}),
  }
}

function readViewPreference(): ViewMode {
  try {
    const stored = localStorage.getItem(viewPreferenceKey)
    return viewModes.find((mode) => mode === stored) ?? 'medium'
  } catch {
    return 'medium'
  }
}

function writeViewPreference(view: ViewMode) {
  try {
    localStorage.setItem(viewPreferenceKey, view)
  } catch {
    // Browser privacy settings may disable local storage; the in-memory preference still works.
  }
}
