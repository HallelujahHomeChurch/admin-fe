import { AlertDialog, Button, DatePicker, Dialog, StatusBadge, Tabs, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { startBoundedPolling } from '../../lib/bounded-polling'
import type { AssetStatus, ContentItem, ContentModule, ContentRevision, ContentStatus, ContentWriteInput } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

const locales = ['zh-Hant', 'zh-Hans', 'en'] as const
type Draft = Omit<ContentWriteInput, 'translations'> & { translations: Array<{ locale: 'zh-Hant' | 'zh-Hans' | 'en'; title: string; summary: string; body: string; dateLabel: string; imageAlt: string }> }

export function ContentEditorPage({ module }: { module: ContentModule }) {
  const { contentId } = useParams<{ contentId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const moduleLabel = module === 'news' ? messages.latestNews : module === 'history' ? messages.history : messages.kingdomJoy
  const isCreating = !contentId || contentId === 'new'
  const canWrite = hasPermission(profile, 'cms:write')
  const canUpload = canWrite && hasPermission(profile, 'assets:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [selected, setSelected] = useState<ContentItem | null>(null)
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(module))
  const [baselineDraft, setBaselineDraft] = useState<Draft>(() => emptyDraft(module))
  const [isLoading, setLoading] = useState(!isCreating)
  const [isSaving, setSaving] = useState(false)
  const [selectedLocale, setSelectedLocale] = useState('zh-Hant')
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [revisions, setRevisions] = useState<ContentRevision[]>([])
  const [isLoadingRevisions, setLoadingRevisions] = useState(false)
  const [revisionError, setRevisionError] = useState<string | null>(null)
  const [restoringRevision, setRestoringRevision] = useState<number | null>(null)
  const [coverStatus, setCoverStatus] = useState<AssetStatus | null>(null)
  const [coverStatusError, setCoverStatusError] = useState<string | null>(null)
  const [coverPollingRevision, setCoverPollingRevision] = useState(0)
  const [isUploadingCover, setUploadingCover] = useState(false)
  const revisionRequestSequence = useRef(0)
  const allowNavigation = useRef(false)
  const canEdit = canWrite && (isCreating || Boolean(selected && !isPublicationPending(selected.status)))
  const isDirty = useMemo(() => JSON.stringify(cleanInput(draft)) !== JSON.stringify(cleanInput(baselineDraft)), [baselineDraft, draft])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)
  const pollingContentID = selected?.id
  const pollingContentStatus = selected?.status

  useEffect(() => {
    const empty = emptyDraft(module)
    setSelected(null)
    setDraft(empty)
    setBaselineDraft(empty)
    setError(null)
    allowNavigation.current = false
    if (isCreating || !contentId) { setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    void cmsApi.getContent(module, contentId, controller.signal).then((item) => {
      setSelected(item)
      const nextDraft = draftFromItem(module, item)
      setDraft(nextDraft)
      setBaselineDraft(nextDraft)
    }).catch(() => {
      if (!controller.signal.aborted) setError(formatMessage(messages.loadContentItemError, { module: moduleLabel }))
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, contentId, isCreating, messages.loadContentItemError, module, moduleLabel, reloadKey])

  useEffect(() => {
    if (!isDirty) return
    const preventDataLoss = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', preventDataLoss)
    return () => window.removeEventListener('beforeunload', preventDataLoss)
  }, [isDirty])

  useEffect(() => {
    revisionRequestSequence.current++
    setRevisions([])
    setRevisionError(null)
    setLoadingRevisions(false)
    setRestoringRevision(null)
  }, [contentId, module])

  useEffect(() => {
    if (module !== 'news' || !selected?.coverAssetId) { setCoverStatus(null); return }
    return startBoundedPolling({
      poll: async (signal) => {
        const status = await cmsApi.getNewsCoverStatus(selected.id, selected.coverAssetId!, signal)
        setCoverStatus(status)
        setCoverStatusError(null)
        return isAssetActive(status)
      },
      onError: () => setCoverStatusError(messages.coverStatusError),
      onTimeout: () => setCoverStatusError(messages.coverStatusError),
    })
  }, [cmsApi, coverPollingRevision, messages.coverStatusError, module, selected?.coverAssetId, selected?.id])

  useEffect(() => {
    if (!pollingContentID || !pollingContentStatus || !isPublicationPending(pollingContentStatus)) return
    return startBoundedPolling({
      poll: async (signal) => {
        const next = await cmsApi.getContent(module, pollingContentID, signal)
        setSelected(next)
        const nextDraft = draftFromItem(module, next)
        setDraft(nextDraft)
        setBaselineDraft(nextDraft)
        return isPublicationPending(next.status)
      },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, messages.refreshPublicationError, module, pollingContentID, pollingContentStatus])

  async function saveDraft(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite) return
    setSaving(true)
    setError(null)
    try {
      const input = cleanInput(draft)
      const saved = isCreating
        ? await cmsApi.createContent(module, input, crypto.randomUUID())
        : selected ? await cmsApi.updateContent(module, selected.id, selected.version, input) : null
      if (!saved) return
      replaceItem(saved)
      toast.add({ message: messages.saveDraftSuccess, tone: 'success' })
      if (isCreating) { allowNavigation.current = true; navigate(`/content/${module}/${saved.id}`, { replace: true }) }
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
      const next = action === 'publish' ? await cmsApi.publishContent(module, selected.id, selected.version) : await cmsApi.unpublishContent(module, selected.id, selected.version)
      replaceItem(next)
      toast.add({ message: action === 'publish' && module === 'news' ? messages.publicationQueued : action === 'unpublish' && module === 'news' ? messages.unpublishQueued : action === 'publish' ? messages.publishedSuccess : messages.unpublishedSuccess, tone: 'success' })
    } catch {
      setError(action === 'publish' && module === 'news' ? messages.newsPublishError : action === 'publish' ? messages.publishContentError : messages.unpublishContentError)
    } finally {
      setSaving(false)
    }
  }

  async function deleteContent() {
    if (!selected || !canWrite) return
    setSaving(true)
    setError(null)
    try {
      await cmsApi.deleteContent(module, selected.id, selected.version)
      toast.add({ message: messages.contentDeleted, tone: 'success' })
      allowNavigation.current = true
      navigate(`/content/${module}`, { replace: true })
    } catch {
      setError(messages.deleteContentError)
    } finally {
      setSaving(false)
    }
  }

  function replaceItem(next: ContentItem) {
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
      if (sequence === revisionRequestSequence.current) { setRevisions([]); setRevisionError(messages.loadRevisionError) }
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
      if (sequence === revisionRequestSequence.current) { replaceItem(next); toast.add({ message: formatMessage(messages.revisionRestored, { version: String(revision) }), tone: 'success' }) }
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
      const mimeType = file.type as 'image/jpeg' | 'image/png' | 'image/webp'
      const created = await cmsApi.createNewsCoverUpload(selected.id, { fileName: file.name, mimeType, sizeBytes: file.size }, crypto.randomUUID())
      await cmsApi.uploadFile(created.uploadTarget, file)
      const updated = await cmsApi.completeNewsCoverUpload(selected.id, created.asset.id, selected.version, { fileName: file.name, mimeType, sizeBytes: file.size, checksumSha256: await sha256(file) })
      replaceItem(updated)
      toast.add({ message: messages.coverUploaded, tone: 'success' })
    } catch {
      setError(messages.coverUploadError)
    } finally {
      setUploadingCover(false)
    }
  }

  async function retryCoverScan() {
    if (!canUpload || !selected?.coverAssetId) return
    try {
      setCoverStatus(await cmsApi.retryNewsCoverScan(selected.id, selected.coverAssetId))
      setCoverStatusError(null)
      setCoverPollingRevision((value) => value + 1)
    } catch {
      setCoverStatusError(messages.coverStatusError)
    }
  }

  const leaveEditor = () => navigate(`/content/${module}`)

  const headerActions = <div className="editor-header-actions">
    {selected ? <Dialog trigger={<Button type="button" variant="ghost" onPress={() => void loadRevisions()}><RotateCcw size={16} aria-hidden="true" />{messages.revisions}</Button>} title={messages.revisionHistory}>{isLoadingRevisions ? <p>{messages.loadingRevisions}</p> : revisionError ? <p role="alert">{revisionError}</p> : revisions.length ? revisions.map((revision) => <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{canWrite ? <Button variant="secondary" isDisabled={restoringRevision !== null} onPress={() => void restoreRevision(revision.version)}>{restoringRevision === revision.version ? messages.restoring : messages.restore}</Button> : null}</div>) : <p>{messages.noRevisions}</p>}</Dialog> : null}
    {canEdit ? <Button type="submit" form="content-editor-form" isDisabled={isSaving || !isDirty}>{isSaving ? messages.saving : messages.saveDraft}</Button> : null}
    {canPublish && selected && !isPublicationPending(selected.status) && selected.status !== 'published' ? <AlertDialog trigger={<Button type="button" variant="secondary">{selected.isPublished ? messages.publishChanges : messages.publish}</Button>} title={selected.isPublished ? messages.publishChangesTitle : messages.publishContentTitle} description={selected.isPublished ? messages.publishChangesDescription : messages.publishContentDescription} confirmLabel={selected.isPublished ? messages.publishChanges : messages.publish} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => changePublication('publish')} /> : null}
    {canPublish && selected?.isPublished && !isPublicationPending(selected.status) ? <AlertDialog trigger={<Button type="button" variant="danger">{messages.unpublish}</Button>} title={messages.unpublishLiveTitle} description={messages.unpublishLiveDescription} confirmLabel={messages.unpublish} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => changePublication('unpublish')} /> : null}
    {canPublish && selected && isPublicationPending(selected.status) ? <Button type="button" isDisabled>{selected.status === 'publishing' ? messages.publishingStatus : messages.unpublishingStatus}</Button> : null}
  </div>

  return (
    <section className="page-stack">
      <header className="editor-page-header">
        {isDirty ? <AlertDialog trigger={<Button variant="ghost"><ArrowLeft size={17} aria-hidden="true" />{messages.back}</Button>} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={leaveEditor} /> : <Button variant="ghost" onPress={leaveEditor}><ArrowLeft size={17} aria-hidden="true" />{messages.back}</Button>}
        <div className="editor-title-group"><h1>{isCreating ? formatMessage(messages.newItem, { module: moduleLabel }) : selected?.translations.find((value) => value.locale === 'zh-Hant')?.title ?? selected?.translations[0]?.title ?? messages.untitled}</h1>{selected ? <StatusBadge tone={selected.isPublished ? 'success' : 'neutral'}>{publicationLabel(selected, messages)}</StatusBadge> : null}</div>
        {headerActions}
      </header>
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button variant="secondary" onPress={() => setReloadKey((value) => value + 1)}>{messages.retry}</Button></div> : null}

      {isLoading ? <p>{messages.loadingContent}</p> : (
        <form id="content-editor-form" className="content-editor" onSubmit={(event) => void saveDraft(event)}>
          <fieldset className="content-editor-fields" disabled={!canEdit}>
            <EditorSection title={messages.basicSettings}><ModuleFields module={module} draft={draft} onChange={setDraft} /></EditorSection>
            <EditorSection title={messages.contentSection}><Tabs label={messages.contentLocale} selectedKey={selectedLocale} onSelectionChange={setSelectedLocale} items={locales.map((locale) => ({ id: locale, label: contentLocaleLabel(locale, messages), content: <TranslationFields key={locale} module={module} locale={locale} draft={draft} onChange={setDraft} /> }))} /></EditorSection>
            {module === 'news' ? <EditorSection title={messages.coverImage}><label className="content-cover-placeholder"><span>{coverStatus ? assetStatusLabel(coverStatus, messages) : selected?.coverAssetId ? messages.checkingImageStatus : selected ? messages.imageFileHint : messages.saveBeforeUpload}</span><input aria-label={messages.coverImage} type="file" accept="image/jpeg,image/png,image/webp" disabled={!canUpload || !selected || isUploadingCover} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadCover(file); event.target.value = '' }} /></label>{coverStatusError ? <span className="form-error" role="alert">{coverStatusError}</span> : null}{canUpload && coverStatus?.retryable ? <Button type="button" variant="secondary" onPress={() => void retryCoverScan()}>{messages.retry}</Button> : null}</EditorSection> : null}
          </fieldset>
          {canWrite && selected && !selected.isPublished && !isPublicationPending(selected.status) ? <div className="content-editor-danger"><AlertDialog trigger={<Button type="button" variant="danger">{messages.delete}</Button>} title={messages.deleteContentTitle} description={messages.deleteContentDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={deleteContent} /></div> : null}
        </form>
      )}
      <AlertDialog
        isOpen={blocker.state === 'blocked'}
        onOpenChange={(isOpen) => { if (!isOpen && blocker.state === 'blocked') blocker.reset() }}
        title={messages.discardChangesTitle}
        description={messages.unsavedChangesDescription}
        confirmLabel={messages.discardChanges}
        cancelLabel={messages.keepEditing}
        confirmVariant="danger"
        onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }}
      />
    </section>
  )
}

function ModuleFields({ module, draft, onChange }: { module: ContentModule; draft: Draft; onChange: (draft: Draft) => void }) {
  const { messages } = useLocale()
  const dateLabels = { calendar: module === 'news' ? messages.displayDate : messages.date, previous: messages.previous, next: messages.next }
  if (module === 'news') return <div className="content-fields"><LabeledInput label={messages.slug} value={draft.slug ?? ''} onChange={(slug) => onChange({ ...draft, slug })} /><DatePicker label={messages.displayDate} value={draft.displayDate} onChange={(displayDate) => onChange({ ...draft, displayDate: displayDate ?? '' })} labels={dateLabels} /><LabeledCheckbox label={messages.featureOnHome} checked={draft.featured ?? false} onChange={(featured) => onChange({ ...draft, featured })} /></div>
  if (module === 'history') return <div className="content-fields"><DatePicker label={messages.date} value={draft.eventDate} onChange={(eventDate) => onChange({ ...draft, eventDate: eventDate ?? '' })} labels={dateLabels} /></div>
  const videoID = youtubeVideoID(draft.youtubeVideoId ?? '')
  return <><div className="content-fields"><LabeledInput label={messages.youtubeVideoId} value={draft.youtubeVideoId ?? ''} onChange={(youtubeVideoId) => onChange({ ...draft, youtubeVideoId })} /><LabeledCheckbox label={messages.eligibleForHome} checked={draft.homeEligible ?? true} onChange={(homeEligible) => onChange({ ...draft, homeEligible })} /></div>{videoID ? <div className="video-preview"><h3>{messages.videoPreview}</h3><iframe title={messages.videoPreview} src={`https://www.youtube-nocookie.com/embed/${videoID}`} loading="lazy" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div> : null}</>
}

function TranslationFields({ module, locale, draft, onChange }: { module: ContentModule; locale: Draft['translations'][number]['locale']; draft: Draft; onChange: (draft: Draft) => void }) {
  const { messages } = useLocale()
  const value = draft.translations.find((item) => item.locale === locale)!
  const update = (patch: Partial<typeof value>) => onChange({ ...draft, translations: draft.translations.map((item) => item.locale === locale ? { ...item, ...patch } : item) })
  return <div className="translation-fields"><LabeledInput label={messages.title} value={value.title} onChange={(title) => update({ title })} />{module === 'news' ? <><LabeledInput label={messages.summary} value={value.summary} onChange={(summary) => update({ summary })} /><LabeledTextArea label={messages.body} value={value.body} onChange={(body) => update({ body })} /><LabeledInput label={messages.imageDescription} value={value.imageAlt} onChange={(imageAlt) => update({ imageAlt })} /></> : null}{module === 'history' ? <LabeledTextArea label={messages.event} value={value.body} onChange={(body) => update({ body })} /> : null}</div>
}

function EditorSection({ title, children }: { title: string; children: ReactNode }) { return <section className="content-editor-section"><h2>{title}</h2>{children}</section> }
function LabeledInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label> }
function LabeledTextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label> }
function LabeledCheckbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="content-checkbox"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{label}</span></label> }
function emptyDraft(_module: ContentModule): Draft { return { slug: '', displayDate: '', eventDate: '', youtubeVideoId: '', coverAssetId: '', featured: false, homeEligible: true, translations: locales.map((locale) => ({ locale, title: '', summary: '', body: '', dateLabel: '', imageAlt: '' })) } }
function draftFromItem(module: ContentModule, item: ContentItem): Draft {
  const draft = emptyDraft(module)
  return { ...draft, ...item, translations: draft.translations.map((translation) => { const saved = item.translations.find((value) => value.locale === translation.locale); return saved ? { ...translation, ...saved, summary: saved.summary ?? '', body: saved.body ?? '', dateLabel: saved.dateLabel ?? '', imageAlt: saved.imageAlt ?? '' } : translation }) }
}
function cleanInput(draft: Draft): ContentWriteInput { return { slug: draft.slug || undefined, displayDate: draft.displayDate || undefined, eventDate: draft.eventDate || undefined, youtubeVideoId: draft.youtubeVideoId || undefined, coverAssetId: draft.coverAssetId || undefined, featured: draft.featured, homeEligible: draft.homeEligible, translations: draft.translations.filter((value) => value.title.trim()).map((value) => ({ locale: value.locale, title: value.title.trim(), summary: value.summary, body: value.body, imageAlt: value.imageAlt })) } }
function isPublicationPending(status: ContentStatus) { return status === 'publishing' || status === 'unpublishing' }
function isAssetActive(status: AssetStatus) { return status.scanStatus === 'pending' || (status.scanStatus === 'clean' && status.processingStatus === 'pending') }
function assetStatusLabel(status: AssetStatus, messages: ReturnType<typeof useLocale>['messages']) { return status.scanStatus === 'pending' ? messages.scanPending : status.scanStatus === 'clean' && status.processingStatus === 'pending' ? messages.processingPending : status.scanStatus === 'clean' ? messages.scanClean : status.scanStatus === 'infected' ? messages.scanInfected : messages.scanFailed }
function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { if (item.isPublished && item.status === 'draft') return messages.draftChangesLive; if (item.status === 'publishing' && item.isPublished) return messages.publishingChangesLive; return contentStatusLabel(item.status, messages) }
function contentLocaleLabel(locale: Draft['translations'][number]['locale'], messages: ReturnType<typeof useLocale>['messages']) { return locale === 'zh-Hant' ? messages.traditionalChinese : locale === 'zh-Hans' ? messages.simplifiedChinese : messages.english }
function contentStatusLabel(status: ContentStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, publish_failed: messages.publishFailedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus }[status] }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
async function sha256(file: File) { const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('') }
function youtubeVideoID(value: string) {
  const trimmed = value.trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed
  try {
    const url = new URL(trimmed)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    const candidate = host === 'youtu.be' ? url.pathname.split('/').filter(Boolean)[0] : ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host) ? url.searchParams.get('v') ?? (/^\/(shorts|embed)\//.test(url.pathname) ? url.pathname.split('/')[2] : '') : ''
    return /^[A-Za-z0-9_-]{11}$/.test(candidate ?? '') ? candidate! : ''
  } catch { return '' }
}
