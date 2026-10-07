import { AlertDialog, Button, ContextMenu, Form, IconButton, Input, Label, Menu, Modal, SortableColumnHeader, TextField, useToast } from '@hallelujahhomechurch/ui'
import { Download, File, FileText, Grid2X2, Image, List, Lock, Music, Pencil, RefreshCw, Rows3, Trash2, Unlock, Video } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type MutableRefObject } from 'react'

import { selectMediaItem, type MediaSelectionState } from '../../lib/media-selection'
import { remainingRetention } from '../../lib/media-retention'
import {
  MediaSyncApiError,
  type ManagedContentTicket,
  type ManagedMediaItem,
  type MediaSyncApi,
} from '../../lib/media-sync-api'
import { useLocale } from '../../preferences/locale-context'
import { MediaViewer } from './MediaViewer'

const viewPreferenceKey = 'hhc-admin-media-view-mode'
const viewModes = ['list', 'small', 'medium', 'large'] as const
type ViewMode = (typeof viewModes)[number]
type MediaSort = 'name' | 'type' | 'size' | 'created' | 'retention'

type MediaLibrarySectionProps = {
  api: MediaSyncApi
  collectionId: string
  query?: string
  retentionDays?: number
  onDirtyChange?: (dirty: boolean) => void
  confirmDiscard?: (action: () => void, dirty?: boolean) => void
}

export function MediaLibrarySection(props: MediaLibrarySectionProps) {
  return <MediaLibraryCollection key={props.collectionId} {...props} />
}

function MediaLibraryCollection({ api, collectionId, query = '', retentionDays = 14, onDirtyChange, confirmDiscard }: MediaLibrarySectionProps) {
  const { locale, messages } = useLocale()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  function retentionLabel(item: ManagedMediaItem) {
    const remaining = remainingRetention(item, retentionDays, now)
    if (typeof remaining === 'number') return formatMessage(messages.retentionRemaining, { days: String(remaining) })
    return { permanent: messages.permanentRetention, expired: messages.retentionExpired, lessThanDay: messages.retentionLessThanDay, unknown: '—' }[remaining]
  }
  const toast = useToast()
  const [items, setItems] = useState<ManagedMediaItem[]>([])
  const [cursor, setCursor] = useState<string>()
  const [hasMore, setHasMore] = useState(false)
  const [sort, setSort] = useState<MediaSort>('created')
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc')
  const [selection, setSelection] = useState<MediaSelectionState>({ selectedIds: new Set() })
  const [viewerItem, setViewerItem] = useState<ManagedMediaItem | null>(null)
  const [view, setView] = useState<ViewMode>(readViewPreference)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [loading, setLoading] = useState(true)
  const [searchError, setSearchError] = useState(false)
  const [actionError, setActionError] = useState(false)
  const [refreshWarning, setRefreshWarning] = useState(false)
  const [actionPending, setActionPending] = useState(false)
  const [renameItem, setRenameItem] = useState<ManagedMediaItem | null>(null)
  const [renameBase, setRenameBase] = useState('')
  const renameDirty = Boolean(renameItem && renameBase !== splitName(renameItem.displayName)[0])
  useEffect(() => { onDirtyChange?.(renameDirty) }, [renameDirty, onDirtyChange])
  function closeRename() { const close = () => setRenameItem(null); if (confirmDiscard) confirmDiscard(close, renameDirty); else close() }
  const [renameError, setRenameError] = useState<string | null>(null)
  const [deleteItemIds, setDeleteItemIds] = useState<string[] | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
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
  const downloadController = useRef<AbortController | null>(null)
  const requestGeneration = useRef(0)
  const queryRef = useRef(query)
  const contextTriggerRef = useRef<HTMLElement | null>(null)
  const refreshRef = useRef<() => void>(() => undefined)
  const active = useRef(true)

  itemsRef.current = items
  queryRef.current = query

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
      downloadController.current?.abort()
    }
  }, [])

  useLayoutEffect(() => {
    invalidateListRequests()
    setCursor(undefined)
    setHasMore(false)
  }, [api, collectionId, direction, query, sort])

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
      if (controller.signal.aborted || generation !== requestGeneration.current) return
      setLoading(true)
      setSearchError(false)
      void api.listCollectionItems(collectionId, {
        ...(search ? { query: search } : {}), limit: 100, sort, direction, signal: controller.signal,
      }).then((page) => {
        if (!active.current || controller.signal.aborted || generation !== requestGeneration.current) return
        const next = page.items
        setItems(next)
        setCursor(page.cursor)
        setHasMore(page.hasMore)
        setSelection((current) => keepLoadedSelection(current, next))
        setRefreshWarning(false)
        setLastUpdated(new Date())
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
  }, [api, collectionId, direction, query, sort])

  async function refreshCurrentQuery() {
    invalidateListRequests()
    const generation = requestGeneration.current
    const controller = new AbortController()
    listController.current = controller
    setLoading(true)
    try {
      const search = queryRef.current.trim()
      const page = await api.listCollectionItems(collectionId, {
        ...(search ? { query: search } : {}), limit: 100, sort, direction, signal: controller.signal,
      })
      if (!active.current || controller.signal.aborted || generation !== requestGeneration.current) return null
      const next = page.items
      setItems(next)
      setCursor(page.cursor)
      setHasMore(page.hasMore)
      setSelection((current) => keepLoadedSelection(current, next))
      setRefreshWarning(false)
      setSearchError(false)
      setLastUpdated(new Date())
      return true
    } catch {
      return active.current && !controller.signal.aborted && generation === requestGeneration.current
        ? false
        : null
    } finally {
      if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setLoading(false)
      if (listController.current === controller) listController.current = null
    }
  }

  refreshRef.current = () => {
    void refreshCurrentQuery().then((refreshed) => {
      if (refreshed === false) setSearchError(true)
    })
  }

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') refreshRef.current()
    }
    const interval = window.setInterval(refresh, 10_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  async function loadMore() {
    if (!cursor || !hasMore || loading) return
    loadMoreController.current?.abort()
    const controller = new AbortController()
    const generation = requestGeneration.current
    loadMoreController.current = controller
    setLoading(true)
    try {
      const page = await api.listCollectionItems(collectionId, {
        ...(query.trim() ? { query: query.trim() } : {}),
        cursor,
        limit: 100,
        sort,
        direction,
        signal: controller.signal,
      })
      if (!active.current || controller.signal.aborted || generation !== requestGeneration.current) return
      const next = [...new Map([...items, ...page.items].map((item) => [item.id, item])).values()]
      setItems(next)
      setCursor(page.cursor)
      setHasMore(page.hasMore)
      setSelection((current) => keepLoadedSelection(current, next))
    } catch {
      if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setSearchError(true)
    } finally {
      if (active.current && !controller.signal.aborted && generation === requestGeneration.current) setLoading(false)
      if (loadMoreController.current === controller) loadMoreController.current = null
    }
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

  function key() {
    return crypto.randomUUID()
  }

  function selectedItems() {
    return items.filter((item) => selection.selectedIds.has(item.id)).slice(0, 100)
  }

  function removeItems(itemIds: readonly string[]) {
    const removed = new Set(itemIds)
    setItems((current) => {
      const next = current.filter((item) => !removed.has(item.id))
      setSelection((selected) => keepLoadedSelection(selected, next))
      return next
    })
    setViewerItem((current) => current && removed.has(current.id) ? null : current)
  }

  async function handleMissing(cause: unknown, itemIds: readonly string[]) {
    if (!(cause instanceof MediaSyncApiError) || cause.status !== 404) return false
    if (!active.current) return true
    removeItems(itemIds)
    setRenameItem(null)
    if (await refreshCurrentQuery() === false) setRefreshWarning(true)
    return true
  }

  function failAction() {
    setActionError(true)
  }

  function openRename() {
    const selected = selectedItems()
    if (selected.length !== 1 || actionPending) return
    const [base] = splitName(selected[0].displayName)
    setRenameBase(base)
    setRenameError(null)
    setRenameItem(selected[0])
  }

  async function rename() {
    if (!renameItem || !renameBase.trim() || actionPending) return
    const [, extension] = splitName(renameItem.displayName)
    setActionPending(true)
    setRenameError(null)
    setActionError(false)
    setRefreshWarning(false)
    invalidateListRequests()
    setLoading(false)
    try {
      const saved = await api.renameCollectionItem(
        collectionId,
        renameItem.id,
        `${renameBase.trim()}${extension}`,
        key(),
      )
      if (!active.current) return
      setItems((current) => current.map((item) => item.id === saved.id ? saved : item))
      setRenameItem(null)
      setSearchError(false)
      const refreshed = await refreshCurrentQuery()
      if (!active.current) return
      toast.add({ message: messages.mediaRenamed, tone: 'success' })
      if (refreshed === false) setRefreshWarning(true)
    } catch (cause) {
      if (!active.current) return
      if (!(await handleMissing(cause, [renameItem.id]))) {
        if (cause instanceof MediaSyncApiError && cause.status === 400) {
          setRenameError(messages.mediaRenameValidationError)
        } else {
          setRenameError(messages.mediaMutationRetry)
        }
      }
    } finally {
      if (active.current) setActionPending(false)
    }
  }

  async function setPermanent(retentionExempt: boolean) {
    const selected = selectedItems()
    if (!selected.length || actionPending) return
    setActionPending(true)
    setActionError(false)
    setRefreshWarning(false)
    invalidateListRequests()
    setLoading(false)
    try {
      await api.setCollectionItemsRetention(
        collectionId,
        selected.map((item) => item.id),
        retentionExempt,
        key(),
      )
      if (!active.current) return
      toast.add({ message: messages.permanentRetentionUpdated, tone: 'success' })
      const refreshed = await refreshCurrentQuery()
      if (refreshed === false) {
        if (!active.current) return
        setRefreshWarning(true)
      }
    } catch (cause) {
      if (!active.current) return
      if (!(await handleMissing(cause, selected.map((item) => item.id)))) failAction()
    } finally {
      if (active.current) setActionPending(false)
    }
  }

  function openDeleteConfirmation() {
    const itemIds = selectedItems().map((item) => item.id)
    if (itemIds.length && !actionPending) setDeleteItemIds(itemIds)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Delete'
        || event.ctrlKey
        || event.metaKey
        || event.altKey
        || event.shiftKey
        || actionPending
        || deleteItemIds !== null
        || renameItem !== null
        || viewerItem !== null
        || document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
        || isEditable(event.target)
        || selection.selectedIds.size === 0
      ) return
      event.preventDefault()
      openDeleteConfirmation()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  function openContextMenu(item: ManagedMediaItem, element: HTMLElement, x: number, y: number) {
    contextTriggerRef.current = element
    if (!selection.selectedIds.has(item.id)) {
      setSelection({ selectedIds: new Set([item.id]), anchorId: item.id, focusedId: item.id })
    }
    setContextMenu({ x, y })
  }

  function openKeyboardContextMenu(item: ManagedMediaItem, element: HTMLElement) {
    const bounds = element.getBoundingClientRect()
    openContextMenu(item, element, bounds.left + 12, bounds.top + 12)
  }

  function handleContextAction(id: string) {
    if (id === 'rename') openRename()
    if (id === 'retention') void setPermanent(!selectedItems().every((item) => item.retentionExempt))
    if (id === 'download') void downloadSelected()
    if (id === 'delete') openDeleteConfirmation()
  }

  async function deleteSelected() {
    const itemIds = deleteItemIds ?? []
    if (!itemIds.length || actionPending) return
    setActionPending(true)
    setActionError(false)
    setRefreshWarning(false)
    invalidateListRequests()
    setLoading(false)
    try {
      const result = await api.deleteCollectionItems(collectionId, itemIds, key())
      if (!active.current) return
      removeItems(itemIds)
      const refreshed = await refreshCurrentQuery()
      if (!active.current) return
      toast.add({
        message: formatMessage(result.alreadyRemoved > 0 ? messages.mediaDeleteResultWithAlreadyRemoved : messages.mediaDeleteResult, {
          deleted: String(result.deleted),
          alreadyRemoved: String(result.alreadyRemoved),
        }),
        tone: 'success',
      })
      if (refreshed === false) setRefreshWarning(true)
    } catch (cause) {
      if (!active.current) return
      if (!(await handleMissing(cause, itemIds))) failAction()
    } finally {
      if (active.current) setActionPending(false)
    }
  }

  async function downloadSelected() {
    const selected = selectedItems()
    if (!selected.length || actionPending) return
    setActionPending(true)
    setActionError(false)
    setRefreshWarning(false)
    const controller = new AbortController()
    downloadController.current = controller
    try {
      const result = await api.issueCollectionItemTickets(
        collectionId,
        selected.map((item) => item.id),
        controller.signal,
      )
      if (!active.current || controller.signal.aborted) return
      const names = new Map(selected.map((item) => [item.id, item.displayName]))
      for (const ticket of result.tickets) {
        if (!active.current || controller.signal.aborted) return
        const anchor = document.createElement('a')
        anchor.href = ticket.contentUrl
        anchor.download = names.get(ticket.itemId) ?? ''
        document.body.append(anchor)
        anchor.click()
        anchor.remove()
      }
      if (result.unavailableItemIds.length) {
        removeItems(result.unavailableItemIds)
        const refreshed = await refreshCurrentQuery()
        if (!active.current) return
        if (refreshed === false) setRefreshWarning(true)
      }
      const message = formatMessage(messages.mediaDownloadResult, {
        started: String(result.tickets.length),
        failed: String(selected.length - result.tickets.length),
      })
      toast.add({
        message: selected.length > 1 ? `${message} ${messages.allowMultipleDownloads}` : message,
        tone: result.tickets.length === selected.length ? 'success' : 'warning',
      })
    } catch (cause) {
      if (!active.current || controller.signal.aborted) return
      if (!(await handleMissing(cause, selected.map((item) => item.id)))) failAction()
    } finally {
      if (downloadController.current === controller) downloadController.current = null
      if (active.current) setActionPending(false)
    }
  }

  function handleItemKeyDown(item: ManagedMediaItem, event: ReactKeyboardEvent<HTMLElement>) {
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
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault()
      openKeyboardContextMenu(item, event.currentTarget)
    }
  }

  const currentSelection = selectedItems()
  const showEmptyState = items.length === 0 && (!loading || lastUpdated !== null)
  const everySelectedPermanent = currentSelection.length > 0 && currentSelection.every((item) => item.retentionExempt)
  const viewLabels: Record<ViewMode, string> = {
    list: messages.listView,
    small: messages.smallIcons,
    medium: messages.mediumIcons,
    large: messages.largeIcons,
  }
  const contextItems = [
    { id: 'rename', label: messages.rename, isDisabled: actionPending || currentSelection.length !== 1 },
    { id: 'retention', label: everySelectedPermanent ? messages.removePermanentRetention : messages.keepPermanently, isDisabled: actionPending },
    { id: 'download', label: messages.download, isDisabled: actionPending },
    { id: 'delete', label: messages.deletePermanently, isDisabled: actionPending, shortcut: 'Delete', variant: 'danger' as const },
  ]
  return (
    <section className="media-library-section">
      <header className="media-library-header">
        <div>
          <h2>{messages.mediaLibrary}</h2>
          <p>{formatMessage(messages.fileCount, { count: String(items.length) })}</p>
        </div>
        <div className="media-library-refresh">
          {lastUpdated ? <span>{formatMessage(messages.mediaLastUpdated, { time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(lastUpdated) })}</span> : null}
          <IconButton aria-label={messages.refresh} icon={<RefreshCw aria-hidden="true" size={16} />} isDisabled={loading} size="sm" variant="ghost" onPress={() => refreshRef.current()} />
        </div>
      </header>
      {searchError ? <p className="form-error" role="alert">{messages.searchMediaLibraryError}</p> : null}
      {actionError ? <p className="form-error" role="alert">{messages.mediaMutationRetry}</p> : null}
      {refreshWarning ? <p className="media-sync-code-warning" role="alert">{messages.mediaRefreshWarning}</p> : null}
      <div className="media-library-commandbar">
        <Menu
          label={messages.viewMode}
          items={viewModes.map((mode) => ({ id: mode, label: viewLabels[mode], isSelected: view === mode }))}
          onAction={(id) => changeView(id as ViewMode)}
          trigger={
            <Button aria-label={messages.viewMode} className="media-library-view-trigger" data-view-icon={viewIconName(view)} size="sm" variant="outline">
              <ViewIcon view={view} />
            </Button>
          }
        />
        {currentSelection.length ? (
          <div className="media-library-actions">
            {currentSelection.length === 1 ? <IconButton aria-label={messages.rename} icon={<Pencil aria-hidden="true" size={16} />} isDisabled={actionPending} size="sm" variant="ghost" onPress={openRename} /> : null}
            <IconButton
              aria-label={everySelectedPermanent ? messages.removePermanentRetention : messages.keepPermanently}
              icon={everySelectedPermanent ? <Unlock aria-hidden="true" size={16} /> : <Lock aria-hidden="true" size={16} />}
              isDisabled={actionPending}
              size="sm"
              variant="ghost"
              onPress={() => void setPermanent(!everySelectedPermanent)}
            />
            <IconButton aria-label={messages.download} icon={<Download aria-hidden="true" size={16} />} isDisabled={actionPending} size="sm" variant="ghost" onPress={() => void downloadSelected()} />
            <Button aria-label={messages.deletePermanently} isDisabled={actionPending} size="sm" variant="danger" onPress={openDeleteConfirmation}><Trash2 aria-hidden="true" size={16} />{messages.deletePermanently}</Button>
          </div>
        ) : null}
      </div>
      {view === 'list' ? (
        <div className="media-library-table-frame" data-view={view} onClick={(event) => {
          if (event.currentTarget === event.target) setSelection({ selectedIds: new Set() })
        }}>
          <table aria-label={messages.mediaLibrary} aria-multiselectable="true" className="data-table media-library-table" role="grid">
            <thead><tr><SortableColumnHeader direction={sort === 'name' ? direction : undefined} onSort={() => { setSort('name'); setDirection(sort === 'name' && direction === 'asc' ? 'desc' : 'asc') }}>{messages.fileName}</SortableColumnHeader><SortableColumnHeader direction={sort === 'type' ? direction : undefined} onSort={() => { setSort('type'); setDirection(sort === 'type' && direction === 'asc' ? 'desc' : 'asc') }}>{messages.fileType}</SortableColumnHeader><SortableColumnHeader direction={sort === 'size' ? direction : undefined} onSort={() => { setSort('size'); setDirection(sort === 'size' && direction === 'asc' ? 'desc' : 'asc') }}>{messages.fileSize}</SortableColumnHeader><SortableColumnHeader direction={sort === 'created' ? direction : undefined} onSort={() => { setSort('created'); setDirection(sort === 'created' && direction === 'desc' ? 'asc' : 'desc') }}>{messages.createdAt}</SortableColumnHeader><SortableColumnHeader direction={sort === 'retention' ? direction : undefined} onSort={() => { setSort('retention'); setDirection(sort === 'retention' && direction === 'asc' ? 'desc' : 'asc') }}>{messages.retentionState}</SortableColumnHeader></tr></thead>
            <tbody aria-busy={loading}>
              {items.map((item) => (
                <tr
                  aria-label={item.displayName}
                  aria-selected={selection.selectedIds.has(item.id)}
                  className={selection.selectedIds.has(item.id) ? 'is-selected' : undefined}
                  key={item.id}
                  role="row"
                  ref={(element) => setItemElement(item.id, element, itemElements)}
                  tabIndex={selection.focusedId === item.id || (!selection.focusedId && item === items[0]) ? 0 : -1}
                  onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); select(item, event) }}
                  onContextMenu={(event) => { event.preventDefault(); openContextMenu(item, event.currentTarget, event.clientX, event.clientY) }}
                  onDoubleClick={(event) => { event.stopPropagation(); setViewerItem(item) }}
                  onFocus={() => setSelection((state) => state.focusedId === item.id ? state : { ...state, focusedId: item.id })}
                  onKeyDown={(event) => handleItemKeyDown(item, event)}
                >
                  <td data-column-kind="primary"><span className="media-library-list-name"><span className="media-library-list-icon" data-testid={`list-icon-${item.id}`}><ThumbnailIcon item={item} /></span><strong>{item.displayName}</strong></span></td>
                  <td>{formatFileType(item)}</td>
                  <td>{formatBytes(item.sizeBytes)}</td>
                  <td>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</td>
                  <td>{retentionLabel(item)}</td>
                </tr>
              ))}
              {showEmptyState ? <tr><td className="empty-table-cell" colSpan={5}>{messages.emptyMediaLibrary}</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : (
        <div aria-busy={loading} aria-label={messages.mediaLibrary} aria-multiselectable="true" className="media-library-items" data-view={view} role="listbox" onClick={(event) => {
          if (event.currentTarget === event.target) setSelection({ selectedIds: new Set() })
        }}>
          {items.map((item) => (
            <article
              aria-label={item.displayName}
              aria-selected={selection.selectedIds.has(item.id)}
              className="media-library-item"
              key={item.id}
              role="option"
              ref={(element) => setItemElement(item.id, element, itemElements)}
              tabIndex={selection.focusedId === item.id || (!selection.focusedId && item === items[0]) ? 0 : -1}
              onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); select(item, event) }}
              onContextMenu={(event) => { event.preventDefault(); openContextMenu(item, event.currentTarget, event.clientX, event.clientY) }}
              onDoubleClick={(event) => { event.stopPropagation(); setViewerItem(item) }}
              onFocus={() => setSelection((state) => state.focusedId === item.id ? state : { ...state, focusedId: item.id })}
              onKeyDown={(event) => handleItemKeyDown(item, event)}
            >
              <div className="media-library-thumbnail" data-testid={`thumbnail-${item.id}`} data-thumbnail-id={item.id} ref={(element) => observeThumbnail(item.id, element)}>
                <Thumbnail item={item} ticket={thumbnailTickets[item.id]} failed={thumbnailFailures.has(item.id)} onFail={() => failThumbnail(item.id)} />
              </div>
              <strong>{item.displayName}</strong>
            </article>
          ))}
          {showEmptyState ? <p className="media-library-empty">{messages.emptyMediaLibrary}</p> : null}
        </div>
      )}
      {hasMore ? <Button variant="outline" onPress={() => void loadMore()}>{messages.loadMore}</Button> : null}
      <ContextMenu label={messages.mediaContextMenu} items={contextItems} isOpen={contextMenu !== null} onAction={handleContextAction} onOpenChange={(open) => { if (!open) setContextMenu(null) }} x={contextMenu?.x ?? 0} y={contextMenu?.y ?? 0} focusTriggerRef={contextTriggerRef} />
      <AlertDialog
        cancelLabel={messages.cancel}
        confirmLabel={messages.deletePermanently}
        confirmVariant="danger"
        description={messages.deleteIrreversible}
        isOpen={deleteItemIds !== null}
        title={messages.deletePermanently}
        onOpenChange={(open) => { if (!open) setDeleteItemIds(null) }}
        onConfirm={deleteSelected}
      />
      <MediaViewer api={api} collectionId={collectionId} item={viewerItem} onClose={() => setViewerItem(null)} />
      {renameItem ? (
        <Modal isOpen onOpenChange={(open) => !open && closeRename()}>
          <Modal.Backdrop className="modal-backdrop">
            <Modal.Container className="modal-container" placement="center">
              <Modal.Dialog className="modal-dialog">
                <Modal.Header><Modal.Heading>{messages.rename}</Modal.Heading></Modal.Header>
                <Form
                  onSubmit={(event) => {
                    event.preventDefault()
                    void rename()
                  }}
                >
                  <Modal.Body className="modal-form-grid">
                    {renameError ? <p className="form-error" role="alert">{renameError}</p> : null}
                    <TextField isRequired value={renameBase} onChange={setRenameBase}>
                      <Label>{messages.fileName}</Label>
                      <Input autoFocus maxLength={255 - splitName(renameItem.displayName)[1].length} />
                    </TextField>
                    <span>{splitName(renameItem.displayName)[1]}</span>
                  </Modal.Body>
                  <Modal.Footer className="modal-actions">
                    <Button variant="ghost" onPress={closeRename}>{messages.cancel}</Button>
                    <Button type="submit" isDisabled={!renameBase.trim()} isPending={actionPending}>{messages.rename}</Button>
                  </Modal.Footer>
                </Form>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
      ) : null}
    </section>
  )
}

function ViewIcon({ view }: { view: ViewMode }) {
  if (view === 'list') return <List aria-hidden="true" size={16} />
  if (view === 'small') return <Rows3 aria-hidden="true" size={16} />
  if (view === 'large') return <Image aria-hidden="true" size={16} />
  return <Grid2X2 aria-hidden="true" size={16} />
}

function viewIconName(view: ViewMode) {
  return view === 'small' ? 'rows' : view === 'medium' ? 'grid' : view === 'large' ? 'image' : 'list'
}

function setItemElement(itemId: string, element: HTMLElement | null, elements: MutableRefObject<Map<string, HTMLElement>>) {
  if (element) elements.current.set(itemId, element)
  else elements.current.delete(itemId)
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

function isEditable(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Math.round(bytes / 1024 / 1024)} MB`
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

function splitName(displayName: string): [string, string] {
  const index = displayName.lastIndexOf('.')
  return index >= 0 ? [displayName.slice(0, index), displayName.slice(index)] : [displayName, '']
}

function formatFileType(item: ManagedMediaItem) {
  const extension = splitName(item.displayName)[1].slice(1)
  return extension ? extension.toUpperCase() : item.mimeType
}

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}
