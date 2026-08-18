import { AlertDialog, Button, Form, Input, Label, Modal, TextField, useToast } from '@hallelujahhomechurch/ui'
import { File, FileText, Grid2X2, Image, List, Music, Rows3, Video } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'

import { selectMediaItem, type MediaSelectionState } from '../../lib/media-selection'
import {
  MediaSyncApiError,
  type ManagedContentTicket,
  type ManagedMediaCollection,
  type ManagedMediaItem,
  type MediaSyncApi,
} from '../../lib/media-sync-api'
import { useLocale } from '../../preferences/locale-context'
import { MediaViewer } from './MediaViewer'

const viewPreferenceKey = 'hhc-admin-media-view-mode'
const viewModes = ['list', 'small', 'medium', 'large'] as const
type ViewMode = (typeof viewModes)[number]

type MediaLibrarySectionProps = {
  api: MediaSyncApi
  collectionId: string
  retentionDays: number
  onRetentionChange?: (collection: ManagedMediaCollection) => void
}

export function MediaLibrarySection(props: MediaLibrarySectionProps) {
  return <MediaLibraryCollection key={props.collectionId} {...props} />
}

function MediaLibraryCollection({ api, collectionId, retentionDays, onRetentionChange }: MediaLibrarySectionProps) {
  const { locale, messages } = useLocale()
  const toast = useToast()
  const [items, setItems] = useState<ManagedMediaItem[]>([])
  const [cursor, setCursor] = useState<string>()
  const [hasMore, setHasMore] = useState(false)
  const [selection, setSelection] = useState<MediaSelectionState>({ selectedIds: new Set() })
  const [viewerItem, setViewerItem] = useState<ManagedMediaItem | null>(null)
  const [view, setView] = useState<ViewMode>(readViewPreference)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [searchError, setSearchError] = useState(false)
  const [actionError, setActionError] = useState(false)
  const [refreshWarning, setRefreshWarning] = useState(false)
  const [actionPending, setActionPending] = useState(false)
  const [currentRetentionDays, setCurrentRetentionDays] = useState(retentionDays)
  const [retentionInput, setRetentionInput] = useState(String(retentionDays))
  const [renameItem, setRenameItem] = useState<ManagedMediaItem | null>(null)
  const [renameBase, setRenameBase] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [deleteItemIds, setDeleteItemIds] = useState<string[] | null>(null)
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
      downloadController.current?.abort()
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
        const next = page.items
        setItems(next)
        setCursor(page.cursor)
        setHasMore(page.hasMore)
        setSelection((current) => keepLoadedSelection(current, next))
        setRefreshWarning(false)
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

  async function refreshCurrentQuery() {
    invalidateListRequests()
    const generation = requestGeneration.current
    const controller = new AbortController()
    listController.current = controller
    setLoading(true)
    try {
      const search = query.trim()
      const page = await api.listCollectionItems(collectionId, {
        ...(search ? { query: search } : {}), limit: 100, signal: controller.signal,
      })
      if (!active.current || controller.signal.aborted || generation !== requestGeneration.current) return null
      const next = page.items
      setItems(next)
      setCursor(page.cursor)
      setHasMore(page.hasMore)
      setSelection((current) => keepLoadedSelection(current, next))
      setRefreshWarning(false)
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

  async function loadMore() {
    if (!cursor || loading) return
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

  async function saveRetention() {
    const next = Number(retentionInput)
    if (!validRetentionDays(next) || actionPending) return
    setActionPending(true)
    setActionError(false)
    setRefreshWarning(false)
    try {
      const saved = await api.updateCollectionRetention(collectionId, next, key())
      if (!active.current) return
      setCurrentRetentionDays(saved.retentionDays)
      setRetentionInput(String(saved.retentionDays))
      onRetentionChange?.(saved)
      toast.add({ message: messages.retentionSaved, tone: 'success' })
    } catch {
      if (active.current) failAction()
    } finally {
      if (active.current) setActionPending(false)
    }
  }

  function openRename() {
    const selected = selectedItems()
    if (selected.length !== 1) return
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
      const refreshed = await refreshCurrentQuery()
      if (refreshed) {
        if (!active.current) return
        toast.add({ message: messages.permanentRetentionUpdated, tone: 'success' })
      } else if (refreshed === false) {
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
    if (itemIds.length) setDeleteItemIds(itemIds)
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
        message: formatMessage(messages.mediaDeleteResult, {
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

  const previewItem = items.find((item) => item.id === selection.focusedId)
    ?? items.find((item) => selection.selectedIds.has(item.id))
  const selectedCount = selection.selectedIds.size
  const retentionValue = Number(retentionInput)
  const retentionValid = validRetentionDays(retentionValue)

  return (
    <section className="media-library-section">
      <Form
        className="media-library-tools media-library-retention"
        onSubmit={(event) => {
          event.preventDefault()
          void saveRetention()
        }}
      >
        <TextField value={retentionInput} onChange={setRetentionInput}>
          <Label>{messages.retentionDays}</Label>
          <Input inputMode="numeric" max={365} min={1} type="number" />
        </TextField>
        <Button type="submit" isDisabled={!retentionValid} isPending={actionPending}>{messages.save}</Button>
        {!retentionValid ? <p className="form-error">{messages.retentionDaysInvalid}</p> : null}
        {retentionValid && retentionValue < currentRetentionDays
          ? <p className="media-sync-code-warning">{messages.retentionReductionWarning}</p>
          : null}
      </Form>
      <header className="media-library-header">
        <div>
          <h2>{messages.mediaLibrary}</h2>
          <p>{formatMessage(messages.fileCount, { count: String(items.length) })}</p>
        </div>
        <div className="media-library-tools">
          <TextField aria-label={messages.searchMediaLibrary} value={query} onChange={changeQuery}>
            <Input type="search" placeholder={messages.searchMediaLibrary} />
          </TextField>
          <div className="media-library-view-switcher" aria-label={messages.viewMode} role="group">
            <ViewButton active={view === 'list'} label={messages.listView} onPress={() => changeView('list')}><List /></ViewButton>
            <ViewButton active={view === 'small'} label={messages.smallIcons} onPress={() => changeView('small')}><Rows3 /></ViewButton>
            <ViewButton active={view === 'medium'} label={messages.mediumIcons} onPress={() => changeView('medium')}><Grid2X2 /></ViewButton>
            <ViewButton active={view === 'large'} label={messages.largeIcons} onPress={() => changeView('large')}><Image /></ViewButton>
          </div>
          <Button
            aria-label={previewItem ? `${messages.preview} ${previewItem.displayName}` : messages.preview}
            isDisabled={!previewItem}
            size="sm"
            variant="outline"
            onPress={() => previewItem && setViewerItem(previewItem)}
          >
            {messages.preview}
          </Button>
        </div>
      </header>
      {searchError ? <p className="form-error" role="alert">{messages.searchMediaLibraryError}</p> : null}
      {actionError ? <p className="form-error" role="alert">{messages.mediaMutationRetry}</p> : null}
      {refreshWarning ? <p className="media-sync-code-warning" role="alert">{messages.mediaRefreshWarning}</p> : null}
      <div className="media-library-tools media-library-actions">
        <Button variant="outline" isDisabled={selectedCount !== 1 || actionPending} onPress={openRename}>{messages.rename}</Button>
        <Button variant="outline" isDisabled={!selectedCount || actionPending} onPress={() => void setPermanent(true)}>{messages.keepPermanently}</Button>
        <Button variant="outline" isDisabled={!selectedCount || actionPending} onPress={() => void setPermanent(false)}>{messages.removePermanentRetention}</Button>
        <Button variant="outline" isDisabled={!selectedCount || actionPending} onPress={() => void downloadSelected()}>{messages.download}</Button>
        <Button variant="danger" isDisabled={!selectedCount || actionPending} onPress={openDeleteConfirmation}>
          {messages.deletePermanently}
        </Button>
        <AlertDialog
          cancelLabel={messages.cancel}
          confirmLabel={messages.deletePermanently}
          confirmVariant="danger"
          description={messages.deleteIrreversible}
          isOpen={deleteItemIds !== null}
          title={messages.deletePermanently}
          onOpenChange={(open) => {
            if (!open) setDeleteItemIds(null)
          }}
          onConfirm={deleteSelected}
        />
      </div>
      <div
        aria-busy={loading}
        aria-label={messages.mediaLibrary}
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
                <div><dt>{messages.createdAt}</dt><dd>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</dd></div>
                <div><dt>{messages.fileType}</dt><dd>{item.mimeType}</dd></div>
              </dl>
              {item.retentionExempt ? <small>{messages.keepPermanently}</small> : null}
            </div>
          </article>
        ))}
        {!loading && items.length === 0 ? <p className="media-library-empty">{messages.emptyMediaLibrary}</p> : null}
      </div>
      {hasMore ? <Button variant="outline" onPress={() => void loadMore()}>{messages.loadMore}</Button> : null}
      <MediaViewer api={api} collectionId={collectionId} item={viewerItem} onClose={() => setViewerItem(null)} />
      {renameItem ? (
        <Modal isOpen onOpenChange={(open) => !open && setRenameItem(null)}>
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
                    <Button variant="ghost" onPress={() => setRenameItem(null)}>{messages.cancel}</Button>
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

function splitName(displayName: string): [string, string] {
  const index = displayName.lastIndexOf('.')
  return index >= 0 ? [displayName.slice(0, index), displayName.slice(index)] : [displayName, '']
}

function validRetentionDays(value: number) {
  return Number.isSafeInteger(value) && value >= 1 && value <= 365
}

function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}
