import { AlertDialog, Button, Dialog, Modal, Pagination, Select, Tabs } from '@hallelujahhomechurch/ui'
import { Plus, RotateCcw, Search } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { StatusBadge } from '../../components/StatusBadge'
import { hasPermission } from '../../lib/access-control'
import type { AssetStatus, ContentItem, ContentModule, ContentRevision, ContentStatus, ContentWriteInput } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

const locales = ['zh-Hant', 'zh-Hans', 'en'] as const

type Draft = Omit<ContentWriteInput, 'translations'> & { translations: Array<{ locale: 'zh-Hant' | 'zh-Hans' | 'en'; title: string; summary: string; body: string; dateLabel: string; imageAlt: string }> }

const contentStatuses: ContentStatus[] = [
  'draft',
  'publishing',
  'published',
  'publish_failed',
  'unpublishing',
  'unpublish_failed',
  'unpublished',
  'archived',
]

export function ContentModulePage({ module }: { module: ContentModule }) {
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const moduleLabel = module === 'news' ? messages.latestNews : module === 'history' ? messages.history : messages.kingdomJoy
  const canWrite = hasPermission(profile, 'cms:write')
  const canUpload = canWrite && hasPermission(profile, 'assets:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = positiveInteger(searchParams.get('page'), 1)
  const query = searchParams.get('q')?.trim() ?? ''
  const status = contentStatus(searchParams.get('status'))
  const [sort, direction] = contentSort(searchParams.get('sort'))
  const [search, setSearch] = useState(query)
  const [items, setItems] = useState<ContentItem[]>([])
  const [selectedID, setSelectedID] = useState<string | null>(null)
  const [selected, setSelected] = useState<ContentItem | null>(null)
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(module))
  const [baselineDraft, setBaselineDraft] = useState<Draft>(() => emptyDraft(module))
  const [isCreating, setCreating] = useState(false)
  const [isLoading, setLoading] = useState(true)
  const [isSaving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const [revisions, setRevisions] = useState<ContentRevision[]>([])
  const [isLoadingRevisions, setLoadingRevisions] = useState(false)
  const [revisionError, setRevisionError] = useState<string | null>(null)
  const [restoringRevision, setRestoringRevision] = useState<number | null>(null)
  const [coverStatus, setCoverStatus] = useState<AssetStatus | null>(null)
  const [isUploadingCover, setUploadingCover] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null)
  const requestSequence = useRef(0)
  const detailRequestSequence = useRef(0)
  const revisionRequestSequence = useRef(0)
  const selectedSummary = useMemo(() => items.find((item) => item.id === selectedID) ?? null, [items, selectedID])
  const pollingContentID = selected?.id
  const pollingContentStatus = selected?.status
  const canEditSelected = canWrite && (isCreating || Boolean(selected && selected.status !== 'archived' && !isPublicationPending(selected.status)))
  const isDirty = useMemo(
    () => JSON.stringify(cleanInput(draft)) !== JSON.stringify(cleanInput(baselineDraft)),
    [baselineDraft, draft],
  )
  const updateSearchParams = useCallback((updates: { page?: number; query?: string; status?: ContentStatus | ''; sort?: string }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.query !== undefined) setOptionalParam(next, 'q', updates.query)
    if (updates.status !== undefined) setOptionalParam(next, 'status', updates.status)
    if (updates.sort !== undefined) setOptionalParam(next, 'sort', updates.sort === 'updatedAt:desc' ? '' : updates.sort)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])
  const requestNavigation = useCallback((action: () => void) => {
    if (isDirty) setPendingNavigation(() => action)
    else action()
  }, [isDirty])

  useEffect(() => {
    if (search.trim() === query) return
    const timer = window.setTimeout(
      () => requestNavigation(() => updateSearchParams({ query: search.trim(), page: 1 })),
      300,
    )
    return () => window.clearTimeout(timer)
  }, [query, requestNavigation, search, updateSearchParams])

  useEffect(() => {
    setSearch(query)
  }, [query])

  useEffect(() => {
    if (!isDirty) return
    const preventDataLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', preventDataLoss)
    return () => window.removeEventListener('beforeunload', preventDataLoss)
  }, [isDirty])

  useEffect(() => {
    revisionRequestSequence.current++
    setRevisions([])
    setRevisionError(null)
    setLoadingRevisions(false)
    setRestoringRevision(null)
  }, [module, selectedID])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    setLoading(true)
    setError(null)
    void cmsApi.listContent(module, {
      page,
      pageSize: 20,
      query: query || undefined,
      status,
      sort,
      direction,
      signal: controller.signal,
    }).then((response) => {
      if (sequence !== requestSequence.current) return
      setItems(response.data)
      setTotal(response.meta.total)
      const lastPage = Math.max(1, Math.ceil(response.meta.total / 20))
      if (page > lastPage) updateSearchParams({ page: lastPage })
      setSelectedID((current) => response.data.some((item) => item.id === current) ? current : response.data[0]?.id ?? null)
    }).catch(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setError(formatMessage(messages.loadContentError, { module: moduleLabel }))
    }).finally(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, direction, messages.loadContentError, module, moduleLabel, page, query, reloadKey, sort, status, updateSearchParams])

  useEffect(() => {
    if (!selectedID || isCreating) {
      setSelected(null)
      return
    }
    const controller = new AbortController()
    const sequence = ++detailRequestSequence.current
    setSelected(null)
    void cmsApi.getContent(module, selectedID, controller.signal)
      .then((item) => {
        if (sequence !== detailRequestSequence.current) return
        setSelected(item)
        const nextDraft = draftFromItem(module, item)
        setDraft(nextDraft)
        setBaselineDraft(nextDraft)
      })
      .catch(() => {
        if (sequence === detailRequestSequence.current && !controller.signal.aborted) {
          setError(formatMessage(messages.loadContentItemError, { module: moduleLabel }))
        }
      })
    return () => controller.abort()
  }, [cmsApi, isCreating, messages.loadContentItemError, module, moduleLabel, reloadKey, selectedID])

  useEffect(() => {
    if (module !== 'news' || !selected?.coverAssetId) { setCoverStatus(null); return }
    const controller = new AbortController()
    let timer: number | undefined
    const poll = async () => {
      try {
        const status = await cmsApi.getNewsCoverStatus(selected.id, selected.coverAssetId!, controller.signal)
        setCoverStatus(status)
        if (!controller.signal.aborted && (status.scanStatus === 'pending' || status.processingStatus === 'pending')) {
          timer = window.setTimeout(() => void poll(), 1500)
        }
      } catch {
        if (!controller.signal.aborted) {
          setError(messages.coverStatusError)
          timer = window.setTimeout(() => void poll(), 3000)
        }
      }
    }
    void poll()
    return () => { controller.abort(); if (timer) window.clearTimeout(timer) }
  }, [cmsApi, messages.coverStatusError, module, selected?.coverAssetId, selected?.id])

  useEffect(() => {
    if (!pollingContentID || !pollingContentStatus || !isPublicationPending(pollingContentStatus)) return
    const controller = new AbortController()
    let timer: number | undefined
    const poll = async () => {
      try {
        const next = await cmsApi.getContent(module, pollingContentID, controller.signal)
        setItems((current) => [next, ...current.filter((item) => item.id !== next.id)])
        setSelected(next)
        if (isPublicationPending(next.status)) {
          timer = window.setTimeout(() => void poll(), 1500)
        } else {
          const nextDraft = draftFromItem(module, next)
          setDraft(nextDraft)
          setBaselineDraft(nextDraft)
        }
      } catch {
        if (!controller.signal.aborted) {
          setError(messages.refreshPublicationError)
          timer = window.setTimeout(() => void poll(), 3000)
        }
      }
    }
    timer = window.setTimeout(() => void poll(), 1500)
    return () => {
      controller.abort()
      if (timer) window.clearTimeout(timer)
    }
  }, [cmsApi, messages.refreshPublicationError, module, pollingContentID, pollingContentStatus])

  function beginCreate() {
    const nextDraft = emptyDraft(module)
    setCreating(true)
    setSelectedID(null)
    setSelected(null)
    setDraft(nextDraft)
    setBaselineDraft(nextDraft)
    setMessage(null)
  }

  function selectItem(id: string) {
    setCreating(false)
    setSelectedID(id)
  }

  async function saveDraft(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite) return
    const input = cleanInput(draft)
    setSaving(true)
    setError(null)
    try {
      const saved = isCreating
        ? await cmsApi.createContent(module, input, crypto.randomUUID())
        : selected
          ? await cmsApi.updateContent(module, selected.id, selected.version, input)
          : null
      if (!saved) return
      replaceItem(saved)
      setCreating(false)
      setMessage(messages.saveDraftSuccess)
    } catch {
      setError(messages.saveDraftError)
    } finally {
      setSaving(false)
    }
  }

  async function changePublication(action: 'publish' | 'unpublish') {
    if (!selected || !canPublish) return
    setSaving(true)
    setError(null)
    try {
      const next = action === 'publish'
        ? await cmsApi.publishContent(module, selected.id, selected.version)
        : await cmsApi.unpublishContent(module, selected.id, selected.version)
      replaceItem(next)
      setMessage(action === 'publish' && module === 'news' ? messages.publicationQueued : action === 'unpublish' && module === 'news' ? messages.unpublishQueued : action === 'publish' ? messages.publishedSuccess : messages.unpublishedSuccess)
    } catch {
      setError(action === 'publish' && module === 'news' ? messages.newsPublishError : action === 'publish' ? messages.publishContentError : messages.unpublishContentError)
    } finally {
      setSaving(false)
    }
  }

  async function changeArchive(action: 'archive' | 'restore') {
    if (!selected || !canWrite) return
    setSaving(true)
    setError(null)
    try {
      const next = action === 'archive'
        ? await cmsApi.archiveContent(module, selected.id, selected.version)
        : await cmsApi.restoreArchivedContent(module, selected.id, selected.version)
      replaceItem(next)
      setMessage(action === 'archive' ? messages.contentArchived : messages.contentRestored)
    } catch {
      setError(action === 'archive' ? messages.archiveContentError : messages.restoreContentError)
    } finally {
      setSaving(false)
    }
  }

  function replaceItem(next: ContentItem) {
    setItems((current) => [next, ...current.filter((item) => item.id !== next.id)])
    setSelectedID(next.id)
    setSelected(next)
    const nextDraft = draftFromItem(module, next)
    setDraft(nextDraft)
    setBaselineDraft(nextDraft)
  }

  async function loadRevisions() {
    if (!selected) return
    const sequence = ++revisionRequestSequence.current
    setLoadingRevisions(true)
    setRevisionError(null)
    try {
      const next = await cmsApi.listContentRevisions(module, selected.id)
      if (sequence === revisionRequestSequence.current) setRevisions(next)
    } catch {
      if (sequence === revisionRequestSequence.current) {
        setRevisions([])
        setRevisionError(messages.loadRevisionError)
      }
    } finally {
      if (sequence === revisionRequestSequence.current) setLoadingRevisions(false)
    }
  }

  async function restoreRevision(revision: number) {
    if (!selected || !canWrite || restoringRevision !== null) return
    const sequence = revisionRequestSequence.current
    setRestoringRevision(revision)
    try {
      const next = await cmsApi.restoreContentRevision(module, selected.id, revision, selected.version)
      if (sequence === revisionRequestSequence.current) {
        replaceItem(next)
        setMessage(formatMessage(messages.revisionRestored, { version: String(revision) }))
      }
    } catch {
      if (sequence === revisionRequestSequence.current) setError(messages.restoreRevisionError)
    } finally {
      if (sequence === revisionRequestSequence.current) setRestoringRevision(null)
    }
  }

  async function uploadCover(file: File) {
    if (!canUpload || module !== 'news' || !selected) { setError(messages.saveNewsBeforeCover); return }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1 || file.size > 10 << 20) { setError(messages.coverValidationError); return }
    setUploadingCover(true)
    setError(null)
    try {
      const created = await cmsApi.createNewsCoverUpload(selected.id, { fileName: file.name, mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp', sizeBytes: file.size }, crypto.randomUUID())
      await cmsApi.uploadFile(created.uploadTarget, file)
      const updated = await cmsApi.completeNewsCoverUpload(selected.id, created.asset.id, selected.version, { fileName: file.name, mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp', sizeBytes: file.size, checksumSha256: await sha256(file) })
      replaceItem(updated)
      setMessage(messages.coverUploaded)
    } catch { setError(messages.coverUploadError) } finally { setUploadingCover(false) }
  }

  return (
    <section className="page-stack">
      <header className="page-header">
        <h1>{moduleLabel}</h1>
        {canWrite ? isDirty ? (
          <DiscardChangesDialog
            trigger={<Button><Plus size={17} aria-hidden="true" />{messages.create}</Button>}
            onDiscard={beginCreate}
          />
        ) : <Button onPress={beginCreate}><Plus size={17} aria-hidden="true" />{messages.create}</Button> : null}
      </header>
      {message ? <p className="notice">{message}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button variant="secondary" onPress={() => setReloadKey((value) => value + 1)}>{messages.retry}</Button></div> : null}
      <div className="toolbar">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">{messages.searchContent}</span>
          <input
            aria-label={messages.searchContent}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={messages.searchContentPlaceholder}
          />
        </label>
        <Select
          label={messages.status}
          items={[
            { id: 'all', label: messages.allStatuses },
            ...contentStatuses.map((value) => ({ id: value, label: contentStatusLabel(value, messages) })),
          ]}
          selectedKey={status ?? 'all'}
          onSelectionChange={(key) => requestNavigation(() => updateSearchParams({ status: key === 'all' ? '' : key as ContentStatus, page: 1 }))}
        />
        <Select
          label={messages.sort}
          items={sortOptions(module, messages)}
          selectedKey={`${sort}:${direction}`}
          onSelectionChange={(key) => requestNavigation(() => updateSearchParams({ sort: key, page: 1 }))}
        />
      </div>
      <div className="content-editor-layout">
        <section className="content-list" aria-label={moduleLabel}>
          <header><strong>{isLoading ? messages.loading : `${total} ${messages.items}`}</strong></header>
          {items.map((item) => {
            const trigger = (
              <Button className={item.id === selectedID ? 'content-list-item is-selected' : 'content-list-item'} variant="ghost" onPress={isDirty ? undefined : () => selectItem(item.id)}>
                <span><strong>{item.translations[0]?.title || messages.untitled}</strong><small>{item.displayDate || item.translations[0]?.dateLabel || item.youtubeVideoId}</small></span>
                <StatusBadge tone={item.isPublished ? 'success' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge>
              </Button>
            )
            return isDirty && item.id !== selectedID
              ? <DiscardChangesDialog key={item.id} trigger={trigger} onDiscard={() => selectItem(item.id)} />
              : <Fragment key={item.id}>{trigger}</Fragment>
          })}
          {!isLoading && items.length === 0 ? <p className="content-empty">{messages.noContent}</p> : null}
          <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / 20))} onPageChange={(nextPage) => requestNavigation(() => updateSearchParams({ page: nextPage }))} labels={{ previous: messages.previous, next: messages.next }} />
        </section>

        <form className="content-editor" onSubmit={(event) => void saveDraft(event)}>
          <header className="content-editor-header">
            <strong>{isCreating ? formatMessage(messages.newItem, { module: moduleLabel }) : selected?.translations[0]?.title ?? selectedSummary?.translations[0]?.title ?? messages.selectItem}</strong>
            {selected ? <StatusBadge tone={selected.isPublished ? 'success' : 'neutral'}>{publicationLabel(selected, messages)}</StatusBadge> : null}
          </header>
          {isCreating || selected ? (
            <>
              <fieldset className="content-editor-fields" disabled={!canEditSelected}>
                <ModuleFields module={module} draft={draft} onChange={setDraft} />
                <Tabs
                  label={messages.contentLocale}
                  items={locales.map((locale) => ({ id: locale, label: contentLocaleLabel(locale, messages), content: <TranslationFields key={locale} module={module} locale={locale} draft={draft} onChange={setDraft} /> }))}
                />
                {module === 'news' ? <label className="content-cover-placeholder"><strong>{messages.coverImage}</strong><span>{coverStatus ? coverStatus.scanStatus !== 'clean' ? `${messages.securityScan}: ${coverStatus.scanStatus}` : `${messages.imageProcessing}: ${coverStatus.processingStatus}` : selected?.coverAssetId ? messages.checkingImageStatus : selected ? messages.imageFileHint : messages.saveBeforeUpload}</span><input aria-label={messages.coverImage} type="file" accept="image/jpeg,image/png,image/webp" disabled={!canUpload || !selected || isUploadingCover} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadCover(file); event.target.value = '' }} /></label> : null}
              </fieldset>
              <div className="content-editor-actions">
                {!isCreating && selected ? (
                  <Dialog trigger={<Button type="button" variant="ghost" onPress={() => void loadRevisions()}><RotateCcw size={16} />{messages.revisions}</Button>} title={messages.revisionHistory}>
                    {isLoadingRevisions ? <p>{messages.loadingRevisions}</p> : revisionError ? <p role="alert">{revisionError}</p> : revisions.length ? revisions.map((revision) => <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{canWrite ? <Button variant="secondary" isDisabled={restoringRevision !== null} onPress={() => void restoreRevision(revision.version)}>{restoringRevision === revision.version ? messages.restoring : messages.restore}</Button> : null}</div>) : <p>{messages.noRevisions}</p>}
                  </Dialog>
                ) : null}
                {canEditSelected ? <Button type="submit" isDisabled={isSaving}>{isSaving ? messages.saving : messages.saveDraft}</Button> : null}
                {canPublish && !isCreating && selected && !isPublicationPending(selected.status) && selected.status !== 'published' ? (
                  <AlertDialog
                    trigger={<Button type="button" variant="secondary">{selected.isPublished ? messages.publishChanges : messages.publish}</Button>}
                    title={selected.isPublished ? messages.publishChangesTitle : messages.publishContentTitle}
                    description={selected.isPublished ? messages.publishChangesDescription : messages.publishContentDescription}
                    confirmLabel={selected.isPublished ? messages.publishChanges : messages.publish}
                    cancelLabel={messages.cancel}
                    confirmVariant="primary"
                    onConfirm={() => changePublication('publish')}
                  />
                ) : null}
                {canPublish && !isCreating && selected?.isPublished && !isPublicationPending(selected.status) ? (
                  <AlertDialog
                    trigger={<Button type="button" variant="danger">{messages.unpublish}</Button>}
                    title={messages.unpublishLiveTitle}
                    description={messages.unpublishLiveDescription}
                    confirmLabel={messages.unpublish}
                    cancelLabel={messages.cancel}
                    confirmVariant="danger"
                    onConfirm={() => changePublication('unpublish')}
                  />
                ) : null}
                {canPublish && !isCreating && selected && isPublicationPending(selected.status) ? <Button type="button" isDisabled>{selected.status === 'publishing' ? messages.publishingStatus : messages.unpublishingStatus}</Button> : null}
                {canWrite && !isCreating && selected && !selected.isPublished && selected.status !== 'archived' ? (
                  <AlertDialog
                    trigger={<Button type="button" variant="danger">{messages.archive}</Button>}
                    title={messages.archiveContentTitle}
                    description={messages.archiveContentDescription}
                    confirmLabel={messages.archive}
                    cancelLabel={messages.cancel}
                    confirmVariant="danger"
                    onConfirm={() => changeArchive('archive')}
                  />
                ) : null}
                {canWrite && !isCreating && selected?.status === 'archived' ? (
                  <AlertDialog
                    trigger={<Button type="button" variant="secondary">{messages.restore}</Button>}
                    title={messages.restoreContentTitle}
                    description={messages.restoreContentDescription}
                    confirmLabel={messages.restore}
                    cancelLabel={messages.cancel}
                    confirmVariant="primary"
                    onConfirm={() => changeArchive('restore')}
                  />
                ) : null}
              </div>
            </>
          ) : <p className="content-empty">{selectedID ? messages.loadingContent : messages.selectOrCreate}</p>}
        </form>
      </div>
      <Modal isOpen={Boolean(pendingNavigation)} onOpenChange={(open) => {
        if (!open) {
          setPendingNavigation(null)
          setSearch(query)
        }
      }}>
        <Modal.Backdrop className="modal-backdrop">
          <Modal.Container className="modal-container" placement="center">
            <Modal.Dialog className="modal-dialog">
              <Modal.Header><Modal.Heading>{messages.discardChangesTitle}</Modal.Heading></Modal.Header>
              <Modal.Body><p className="modal-copy">{messages.unsavedChangesDescription}</p></Modal.Body>
              <Modal.Footer className="modal-actions">
                <Button variant="ghost" onPress={() => {
                  setPendingNavigation(null)
                  setSearch(query)
                }}>{messages.keepEditing}</Button>
                <Button variant="danger" onPress={() => {
                  const action = pendingNavigation
                  setPendingNavigation(null)
                  setDraft(baselineDraft)
                  action?.()
                }}>{messages.discardChanges}</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </section>
  )
}

function DiscardChangesDialog({ trigger, onDiscard }: { trigger: ReactElement; onDiscard: () => void }) {
  const { messages } = useLocale()
  return (
    <AlertDialog
      trigger={trigger}
      title={messages.discardChangesTitle}
      description={messages.unsavedChangesDescription}
      confirmLabel={messages.discardChanges}
      cancelLabel={messages.keepEditing}
      confirmVariant="danger"
      onConfirm={onDiscard}
    />
  )
}

function ModuleFields({ module, draft, onChange }: { module: ContentModule; draft: Draft; onChange: (draft: Draft) => void }) {
  const { messages } = useLocale()
  if (module === 'news') return <div className="content-fields"><LabeledInput label={messages.slug} value={draft.slug ?? ''} onChange={(slug) => onChange({ ...draft, slug })} /><LabeledInput label={messages.displayDate} type="date" value={draft.displayDate ?? ''} onChange={(displayDate) => onChange({ ...draft, displayDate })} /><LabeledCheckbox label={messages.featureOnHome} checked={draft.featured ?? false} onChange={(featured) => onChange({ ...draft, featured })} /></div>
  if (module === 'history') return <div className="content-fields"><LabeledInput label={messages.sortOrder} type="number" value={String(draft.sortOrder ?? '')} onChange={(value) => onChange({ ...draft, sortOrder: Number(value) })} /></div>
  return <div className="content-fields"><LabeledInput label={messages.youtubeVideoId} value={draft.youtubeVideoId ?? ''} onChange={(youtubeVideoId) => onChange({ ...draft, youtubeVideoId })} /><LabeledCheckbox label={messages.eligibleForHome} checked={draft.homeEligible ?? true} onChange={(homeEligible) => onChange({ ...draft, homeEligible })} /></div>
}

function TranslationFields({ module, locale, draft, onChange }: { module: ContentModule; locale: Draft['translations'][number]['locale']; draft: Draft; onChange: (draft: Draft) => void }) {
  const { messages } = useLocale()
  const value = draft.translations.find((item) => item.locale === locale)!
  const update = (patch: Partial<typeof value>) => onChange({ ...draft, translations: draft.translations.map((item) => item.locale === locale ? { ...item, ...patch } : item) })
  return <div className="translation-fields"><LabeledInput label={messages.title} value={value.title} onChange={(title) => update({ title })} />{module === 'news' ? <><LabeledInput label={messages.summary} value={value.summary} onChange={(summary) => update({ summary })} /><LabeledTextArea label={messages.body} value={value.body} onChange={(body) => update({ body })} /><LabeledInput label={messages.imageDescription} value={value.imageAlt} onChange={(imageAlt) => update({ imageAlt })} /></> : null}{module === 'history' ? <><LabeledInput label={messages.dateLabel} value={value.dateLabel} onChange={(dateLabel) => update({ dateLabel })} /><LabeledTextArea label={messages.event} value={value.body} onChange={(body) => update({ body })} /></> : null}</div>
}

function LabeledInput({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; type?: string }) { return <label className="content-field"><span>{label}</span><input type={type} value={value} onChange={(event) => onChange(event.target.value)} /></label> }
function LabeledTextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><textarea value={value} onChange={(event) => onChange(event.target.value)} /></label> }
function LabeledCheckbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="content-checkbox"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{label}</span></label> }

function emptyDraft(module: ContentModule): Draft { return { slug: '', displayDate: '', sortOrder: module === 'history' ? 10 : undefined, youtubeVideoId: '', coverAssetId: '', featured: false, homeEligible: true, translations: locales.map((locale) => ({ locale, title: '', summary: '', body: '', dateLabel: '', imageAlt: '' })) } }
function draftFromItem(module: ContentModule, item: ContentItem): Draft {
  const draft = emptyDraft(module)
  return {
    ...draft,
    ...item,
    translations: draft.translations.map((translation) => {
      const saved = item.translations.find((value) => value.locale === translation.locale)
      return saved ? {
        ...translation,
        ...saved,
        summary: saved.summary ?? '',
        body: saved.body ?? '',
        dateLabel: saved.dateLabel ?? '',
        imageAlt: saved.imageAlt ?? '',
      } : translation
    }),
  }
}
function cleanInput(draft: Draft): ContentWriteInput { return { slug: draft.slug || undefined, displayDate: draft.displayDate || undefined, sortOrder: draft.sortOrder || undefined, youtubeVideoId: draft.youtubeVideoId || undefined, coverAssetId: draft.coverAssetId || undefined, featured: draft.featured, homeEligible: draft.homeEligible, translations: draft.translations.filter((value) => value.title.trim()).map((value) => ({ ...value, title: value.title.trim() })) } }
async function sha256(file: File) { const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('') }
function isPublicationPending(status: ContentItem['status']) { return status === 'publishing' || status === 'unpublishing' }
function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) {
  if (item.isPublished && item.status === 'draft') return messages.draftChangesLive
  if (item.status === 'publishing' && item.isPublished) return messages.publishingChangesLive
  return contentStatusLabel(item.status, messages)
}
function positiveInteger(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}
function contentStatus(value: string | null) {
  return contentStatuses.find((status) => status === value)
}
function contentSort(value: string | null): ['updatedAt' | 'displayDate' | 'sortOrder', 'asc' | 'desc'] {
  const [sort, direction] = value?.split(':') ?? []
  if (['updatedAt', 'displayDate', 'sortOrder'].includes(sort) && (direction === 'asc' || direction === 'desc')) {
    return [sort as 'updatedAt' | 'displayDate' | 'sortOrder', direction]
  }
  return ['updatedAt', 'desc']
}
function sortOptions(module: ContentModule, messages: ReturnType<typeof useLocale>['messages']) {
  const options = [
    { id: 'updatedAt:desc', label: messages.recentlyUpdated },
    { id: 'updatedAt:asc', label: messages.oldestUpdated },
  ]
  if (module === 'news') options.push({ id: 'displayDate:desc', label: messages.newestDisplayDate })
  if (module === 'history') options.push({ id: 'sortOrder:asc', label: messages.displayOrder })
  return options
}
function contentLocaleLabel(locale: Draft['translations'][number]['locale'], messages: ReturnType<typeof useLocale>['messages']) {
  return locale === 'zh-Hant' ? messages.traditionalChinese : locale === 'zh-Hans' ? messages.simplifiedChinese : messages.english
}
function contentStatusLabel(status: ContentStatus, messages: ReturnType<typeof useLocale>['messages']) {
  return {
    draft: messages.draftStatus,
    publishing: messages.publishingStatus,
    published: messages.publishedStatus,
    publish_failed: messages.publishFailedStatus,
    unpublishing: messages.unpublishingStatus,
    unpublish_failed: messages.unpublishFailedStatus,
    unpublished: messages.unpublishedStatus,
    archived: messages.archivedStatus,
  }[status]
}
function formatMessage(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template)
}
function setOptionalParam(params: URLSearchParams, key: string, value: string) {
  if (value) params.set(key, value)
  else params.delete(key)
}
