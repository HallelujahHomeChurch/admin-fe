import { IconButton, AlertDialog, Button, DatePicker, Dialog, Field, ProgressBar, StatusBadge, Tabs, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, CloudOff, ExternalLink, LoaderCircle, RotateCcw, Save, Send, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import {StatementPublicationPanel} from './StatementPublicationPanel'
import {StatementEditor} from './StatementEditor'
import {emptyStatementDocument, mapStatementImages, mapStatementText, statementDocumentFromText, statementDocumentText, type StatementDocument} from './statement-document'
import {taipeiInput, fromTaipeiInput, validStatementWindow, newStatementDates} from './statement-time'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { startBoundedPolling } from '../../lib/bounded-polling'
import { CmsApi, CmsApiError, type AssetStatus, type ContentItem, type ContentModule, type ContentRevision, type ContentStatus, type ContentWriteInput, type OperationProgress, type TranslationPreview } from '../../lib/cms-api'
import { mapWithConcurrency, type TranslationTargetLocale } from '../../lib/translation-previews'
import { convertZhHans, fillBlankZhHans, tw2s } from '../../lib/zh-hans'
import { useLocale } from '../../preferences/locale-context'
import { contentLocales, localeMetadata, type ContentLocale } from '../../preferences/preferences'

type NewsImageUsage = 'detail' | 'home'
type NewsDetailLayout = 'top' | 'left' | 'right'
type GenericContentModule = Exclude<ContentModule, 'locations' | 'pages'>
type TranslationDraft = { locale: ContentLocale; title: string; summary: string; body: string; bodyJson?: StatementDocument; translatedFromSourceHash?: string; translationSourceStatus?: 'manual' | 'current' | 'stale'; dateLabel: string; imageAlt: string }
type StringTranslationDraft = Omit<TranslationDraft, 'bodyJson' | 'translatedFromSourceHash' | 'translationSourceStatus'>
type Draft = Omit<ContentWriteInput, 'translations' | 'deleteLocales'> & { homeCoverAssetId?: string; translations: TranslationDraft[] }
type PreviewState = { status: 'loading' | 'generated' } | { status: 'error'; message: string; replaceExisting: boolean; retryable: boolean }

const aiTranslationTargets = ['en', 'ja', 'ko'] as const satisfies readonly TranslationTargetLocale[]
const simplifiedFields = {
  news: ['title', 'body', 'imageAlt'],
  history: ['title', 'body'],
  videos: ['title'],
} as const satisfies Record<GenericContentModule, readonly (keyof Draft['translations'][number])[]>

export function ContentEditorPage({ module }: { module: GenericContentModule }) {
  const { contentId, pageId } = useParams<{ contentId: string; pageId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const moduleLabel = module === 'news' ? messages.latestNews : module === 'history' ? messages.history : messages.kingdomJoy
  const loadErrorRef = useRef(formatMessage(messages.loadContentItemError, { module: moduleLabel }))
  useEffect(() => { loadErrorRef.current = formatMessage(messages.loadContentItemError, { module: moduleLabel }) }, [messages.loadContentItemError, moduleLabel])
  const nested = Boolean(pageId)
  const basePath = nested ? `/content/pages/${pageId}/${module}` : `/content/${module}`
  const parentPath = pageId ? `/content/pages/${pageId}${module === 'videos' ? '#home-kingdom-joy' : '#about-history'}` : basePath
  const isCreating = !contentId || contentId === 'new'
  const permissionFamily = module === 'news' ? 'cms:news' : 'cms:pages'
  const canWrite = hasPermission(profile, `${permissionFamily}:write`)
  const canUpload = canWrite
  const canPublish = hasPermission(profile, `${permissionFamily}:publish`)
  const [searchParams] = useSearchParams()
  const newKind = searchParams.get('kind')
  const validNewKind = newKind === 'general' || newKind === 'statement'
  const [selected, setSelected] = useState<ContentItem | null>(null)
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(module))
  const [baselineDraft, setBaselineDraft] = useState<Draft>(() => emptyDraft(module))
  const [isLoading, setLoading] = useState(!isCreating)
  const [isSaving, setSaving] = useState(false)
  const [imageUploadProgress, setImageUploadProgress] = useState<{completed: number; total: number} | null>(null)
  const [selectedLocale, setSelectedLocale] = useState('zh-Hant')
  const [error, setError] = useState<string | null>(null)
  const [conflictId, setConflictId] = useState<string>()
  const [reloadKey, setReloadKey] = useState(0)
  const [previewStates, setPreviewStates] = useState<Partial<Record<TranslationTargetLocale, PreviewState>>>({})
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const [translationStale, setTranslationStale] = useState(false)
  const [confirmReload, setConfirmReload] = useState(false)
  const [statementActions, setStatementActions] = useState<HTMLSpanElement | null>(null)
  const [revisions, setRevisions] = useState<ContentRevision[]>([])
  const [isLoadingRevisions, setLoadingRevisions] = useState(false)
  const [revisionError, setRevisionError] = useState<string | null>(null)
  const [restoringRevision, setRestoringRevision] = useState<number | null>(null)
  const [coverStatuses, setCoverStatuses] = useState<Partial<Record<NewsImageUsage, AssetStatus>>>({})
  const [coverStatusError, setCoverStatusError] = useState<string | null>(null)
  const [coverPollingRevision, setCoverPollingRevision] = useState(0)
  const [uploadingCover, setUploadingCover] = useState<NewsImageUsage | null>(null)
  const revisionRequestSequence = useRef(0)
  const translationStaleRef = useRef(false)
  const allowNavigation = useRef(false)
  const pendingStatementImages = useRef(new Map<string, {file: File; previewUrl: string; uploadedAssetId?: string}>())
  const uploadedStatementImages = useRef(new Map<string, File>())
  useEffect(() => {
    const pending = pendingStatementImages.current
    return () => { for (const {previewUrl} of pending.values()) URL.revokeObjectURL(previewUrl) }
  }, [])
  const canEdit = canWrite && (isCreating || Boolean(selected && !isPublicationPending(selected.status)))
  const isDirty = useMemo(() => stableStringify(cleanInput(module, draft)) !== stableStringify(cleanInput(module, baselineDraft)), [baselineDraft, draft, module])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)
  const replacementLocales = (['zh-Hans', ...aiTranslationTargets] as const).filter((locale) => hasEditableTranslationContent(module, draft.translations.find((translation) => translation.locale === locale)!))
  const translationInFlight = Object.values(previewStates).some((state) => state?.status === 'loading')
  const hasSavedAISource = Boolean(selected?.translations.some((translation) => translation.locale === 'zh-Hant') && hasEditableTranslationContent(module, draft.translations.find((translation) => translation.locale === 'zh-Hant')!))
  const aiActionDisabled = !hasSavedAISource || translationStale || translationInFlight || cooldownSeconds > 0
  const pollingContentID = selected?.id
  const pollingContentStatus = selected?.status
  const summaryStatus = module === 'news' && selected?.kind !== 'statement' && selected ? newsSummaryStatus(selected) : 'ready'
  const summaryVersion = selected?.version

  useEffect(() => {
    if (module !== 'news' || !pollingContentID || summaryStatus !== 'pending') return
    return startBoundedPolling({
      poll: async (signal) => {
        const next = await cmsApi.getContent('news', pollingContentID, signal)
        if (signal.aborted) return false
        if (next.version !== summaryVersion) { setError(messages.translationSourceChanged); return false }
        // Derived data refresh must never replace an unsaved editor draft.
        setSelected(next)
        return newsSummaryStatus(next) === 'pending'
      },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, module, pollingContentID, summaryVersion, summaryStatus, messages.translationSourceChanged, messages.refreshPublicationError])

  useEffect(() => {
    const empty = emptyDraft(module)
    if (isCreating && module === 'news' && (newKind === 'general' || newKind === 'statement')) {
      empty.kind = newKind
      empty.displayDate = taipeiInput(new Date().toISOString())
      if (newKind === 'statement') {
        Object.assign(empty, newStatementDates())
        empty.translations[0].title = '哈利路亞家教會聲明'
        empty.translations = empty.translations.map((translation) => ({...translation, bodyJson: emptyStatementDocument()}))
      }
    }
    setSelected(null)
    setDraft(empty)
    setBaselineDraft(empty)
    setError(null)
    setConflictId(undefined)
    setPreviewStates({})
    setTranslationStale(false)
    translationStaleRef.current = false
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
      if (!controller.signal.aborted) setError(loadErrorRef.current)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, contentId, isCreating, module, reloadKey, newKind])

  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setTimeout(() => setCooldownSeconds((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldownSeconds])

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
    const assets = module === 'news' && selected ? ([['detail', selected.coverAssetId], ['home', homeCoverAssetId(selected)]] as const).filter((entry): entry is [NewsImageUsage, string] => Boolean(entry[1])) : []
    if (!selected || assets.length === 0) { setCoverStatuses({}); return }
    return startBoundedPolling({
      poll: async (signal) => {
        const values = await Promise.all(assets.map(async ([usage, assetId]) => [usage, await cmsApi.getNewsCoverStatus(selected.id, assetId, signal)] as const))
        const statuses = Object.fromEntries(values) as Partial<Record<NewsImageUsage, AssetStatus>>
        setCoverStatuses(statuses)
        setCoverStatusError(null)
        return values.some(([, status]) => isAssetActive(status))
      },
      onError: () => setCoverStatusError(messages.coverStatusError),
      onTimeout: () => setCoverStatusError(messages.coverStatusError),
    })
  }, [cmsApi, coverPollingRevision, messages.coverStatusError, module, selected])

  useEffect(() => {
    if (!pollingContentID || !pollingContentStatus || !isPublicationPending(pollingContentStatus)) return
    return startBoundedPolling({
      poll: async (signal) => {
        const next = await cmsApi.getContent(module, pollingContentID, signal)
        if (signal.aborted) return false
        setSelected(next)
        const nextDraft = draftFromItem(module, next)
        setDraft(nextDraft)
        setBaselineDraft(nextDraft)
        if (next.status === 'publish_failed' || next.operationProgress?.status === 'failed') {
          setError(messages.publicationFailed)
          return false
        }
        return isPublicationPending(next.status) ? next.operationProgress?.retryAfterMs ?? true : false
      },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, messages.publicationFailed, messages.refreshPublicationError, module, pollingContentID, pollingContentStatus])

  async function saveDraft(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite) return
    const source = draft.translations.find((translation) => translation.locale === 'zh-Hant')!
    if (module === 'history' ? !hasEditableTranslationContent(module, source) : !source.title.trim()) { toast.add({ message: messages.traditionalChineseRequired, tone: 'danger' }); return }
    if (module === 'news' && !validStatementWindow(draft.popupStartsAt, draft.popupEndsAt)) {toast.add({ message: messages.statementWindowInvalid, tone: 'danger' }); return}
    setSaving(true)
    setError(null)
    setConflictId(undefined)
    try {
      const pendingIds = [...new Set(draft.translations.flatMap((translation) => translation.bodyJson?.blocks.flatMap((block) => block.type === 'image' && block.assetId.startsWith('pending:') ? [block.assetId] : []) ?? []))]
      setImageUploadProgress(pendingIds.length ? {completed: 0, total: pendingIds.length} : null)
      let saved = selected
      if (!saved) {
        const initial = pendingIds.length ? withStatementImageIds(draft, () => null) : draft
        saved = await cmsApi.createContent(module, cleanInput(module, initial), crypto.randomUUID())
        setSelected(saved)
      }
      const imageOwner = saved
      const uploads = await mapWithConcurrency(pendingIds, 2, async (pendingId) => {
        const pending = pendingStatementImages.current.get(pendingId)
        if (!pending) throw new Error('A selected image is no longer available.')
        if (!pending.uploadedAssetId) pending.uploadedAssetId = await uploadStatementImage(pending.file, imageOwner)
        uploadedStatementImages.current.set(pending.uploadedAssetId, pending.file)
        setImageUploadProgress((progress) => progress && {...progress, completed: progress.completed + 1})
      })
      const failedUpload = uploads.find((result) => result.status === 'rejected')
      if (failedUpload?.status === 'rejected') throw failedUpload.reason
      const finalDraft = pendingIds.length ? withStatementImageIds(draft, (id) => pendingStatementImages.current.get(id)?.uploadedAssetId ?? null) : draft
      if (selected || pendingIds.length) saved = await cmsApi.updateContent(module, saved.id, saved.version, cleanInput(module, finalDraft, saved.translations.map((translation) => translation.locale as ContentLocale)))
      if (!saved) return
      replaceItem(saved)
      for (const {previewUrl} of pendingStatementImages.current.values()) URL.revokeObjectURL(previewUrl)
      pendingStatementImages.current.clear()
      toast.add({ message: messages.saveDraftSuccess, tone: 'success' })
      if (isCreating) { allowNavigation.current = true; navigate(`${basePath}/${saved.id}`, { replace: true }) }
    } catch {
      toast.add({ message: messages.saveDraftError, tone: 'danger' })
    } finally {
      setSaving(false)
      setImageUploadProgress(null)
    }
  }

  async function changePublication(action: 'publish' | 'unpublish') {
    if (!selected || !canPublish || isDirty || isSaving || nested || module !== 'news') return
    setSaving(true)
    setError(null)
    setConflictId(undefined)
    try {
      const next = action === 'publish' ? await cmsApi.publishContent('news', selected.id, selected.version) : await cmsApi.unpublishContent('news', selected.id, selected.version)
      replaceItem(next)
      toast.add({ message: action === 'publish' && module === 'news' ? messages.publicationQueued : action === 'unpublish' && module === 'news' ? messages.unpublishQueued : action === 'publish' ? messages.publishedSuccess : messages.unpublishedSuccess, tone: 'success' })
    } catch (error) {
      setConflictId(error instanceof CmsApiError ? error.contentId : undefined)
      setError(error instanceof CmsApiError && error.code === 'statement_window_conflict' ? messages.statementWindowConflict : error instanceof CmsApiError && error.code === 'summary_processing' ? messages.summaryPending : action === 'publish' && module === 'news' ? messages.newsPublishError : action === 'publish' ? messages.publishContentError : messages.unpublishContentError)
    } finally {
      setSaving(false)
    }
  }

  async function deleteContent() {
    if (!selected || !canWrite) return
    const requestRemoval = nested && selected.isPublished
    setSaving(true)
    setError(null)
    setConflictId(undefined)
    try {
      await cmsApi.deleteContent(module, selected.id, selected.version)
      toast.add({ message: requestRemoval ? messages.requestRemovalSuccess : messages.contentDeleted, tone: 'success' })
      allowNavigation.current = true
      navigate(parentPath, { replace: true })
    } catch {
      setError(requestRemoval ? messages.requestRemovalError : messages.deleteContentError)
    } finally {
      setSaving(false)
    }
  }

  async function cancelRemoval() {
    if (!selected || !canWrite || selected.status !== 'pending_removal') return
    setSaving(true)
    setError(null)
    setConflictId(undefined)
    try {
      replaceItem(await cmsApi.updateContent(module, selected.id, selected.version, cleanInput(module, draft, selected.translations.map((translation) => translation.locale as ContentLocale))))
      toast.add({ message: messages.saveDraftSuccess, tone: 'success' })
    } catch {
      toast.add({ message: messages.saveDraftError, tone: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  function replaceItem(next: ContentItem, { preserveDraft = false }: { preserveDraft?: boolean } = {}) {
    setSelected(next)
    const nextDraft = draftFromItem(module, next)
    if (preserveDraft) {
      setDraft((current) => ({ ...current, coverAssetId: nextDraft.coverAssetId, homeCoverAssetId: nextDraft.homeCoverAssetId }))
      setBaselineDraft((current) => ({ ...current, coverAssetId: nextDraft.coverAssetId, homeCoverAssetId: nextDraft.homeCoverAssetId }))
      return
    }
    setDraft(nextDraft)
    setBaselineDraft(nextDraft)
    setPreviewStates({})
    setTranslationStale(false)
    translationStaleRef.current = false
  }

  function reloadTranslationSource() {
    setConfirmReload(false)
    setPreviewStates({})
    setTranslationStale(false)
    translationStaleRef.current = false
    setReloadKey((value) => value + 1)
  }

  async function generateTranslation(locale: TranslationTargetLocale, replaceExisting: boolean) {
    if (!canWrite || !selected || isPublicationPending(selected.status) || translationStaleRef.current || !hasSavedAISource) return
    setPreviewStates((current) => ({ ...current, [locale]: { status: 'loading' } }))
    try {
      const preview = await cmsApi.previewContentTranslation(module, selected.id, selected.version, locale, replaceExisting)
      if (preview.sourceVersion !== selected.version) throw new CmsApiError(412, 'version_mismatch', '')
      setDraft((current) => applyContentPreview(module, current, preview))
      setPreviewStates((current) => ({ ...current, [locale]: { status: 'generated' } }))
      const previewCooldown = preview.retryAfterSeconds
      if (previewCooldown) setCooldownSeconds((seconds) => Math.max(seconds, previewCooldown))
    } catch (nextError) {
      if (nextError instanceof CmsApiError && nextError.status === 412) { translationStaleRef.current = true; setTranslationStale(true) }
      const retryAfter = translationRetryAfter(nextError)
      if (retryAfter > 0) setCooldownSeconds(retryAfter)
      const message = translationErrorMessage(nextError, messages)
      setPreviewStates((current) => ({ ...current, [locale]: { status: 'error', message, replaceExisting, retryable: !(nextError instanceof CmsApiError && nextError.code === 'translation_content_filtered') } }))
    }
  }

  async function generateAITranslations(replaceExisting: boolean) {
    if (!selected) return
    setDraft((current) => convertDraftZhHans(module, current, replaceExisting))
    await mapWithConcurrency(aiTranslationTargets, 2, (locale) => generateTranslation(locale, replaceExisting))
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
    if (!selected || !canWrite || restoringRevision !== null || isDirty || nested || module !== 'news') return
    const sequence = revisionRequestSequence.current
    setRestoringRevision(revision)
    try {
      const next = await cmsApi.restoreContentRevision('news', selected.id, revision, selected.version)
      if (sequence === revisionRequestSequence.current) { replaceItem(next); toast.add({ message: formatMessage(messages.revisionRestored, { version: String(revision) }), tone: 'success' }) }
    } catch {
      if (sequence === revisionRequestSequence.current) setError(messages.restoreRevisionError)
    } finally {
      if (sequence === revisionRequestSequence.current) setRestoringRevision(null)
    }
  }

  async function uploadCover(file: File, usage: NewsImageUsage) {
    if (!canUpload || module !== 'news' || !selected) { setError(messages.saveNewsBeforeCover); return }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1 || file.size > 10 << 20) { setError(messages.coverValidationError); return }
    setUploadingCover(usage)
    setError(null)
    setConflictId(undefined)
    try {
      const mimeType = file.type as 'image/jpeg' | 'image/png' | 'image/webp'
      const created = await cmsApi.createNewsCoverUpload(selected.id, { usage, fileName: file.name, mimeType, sizeBytes: file.size }, crypto.randomUUID())
      await cmsApi.uploadFile(created.uploadTarget, file)
      const updated = await cmsApi.completeNewsCoverUpload(selected.id, created.asset.id, selected.version, { fileName: file.name, mimeType, sizeBytes: file.size, checksumSha256: await sha256(file) })
      replaceItem(updated, { preserveDraft: true })
      toast.add({ message: messages.coverUploaded, tone: 'success' })
    } catch {
      setError(messages.coverUploadError)
    } finally {
      setUploadingCover(null)
    }
  }

  async function retryCoverScan(usage: NewsImageUsage) {
    if (!canUpload || !selected) return
    const assetId = usage === 'detail' ? selected.coverAssetId : homeCoverAssetId(selected)
    if (!assetId) return
    try {
      const status = await cmsApi.retryNewsCoverScan(selected.id, assetId)
      setCoverStatuses((current) => ({ ...current, [usage]: status }))
      setCoverStatusError(null)
      setCoverPollingRevision((value) => value + 1)
    } catch {
      setCoverStatusError(messages.coverStatusError)
    }
  }

  const loadStatementImage = useCallback(async (assetId: string, signal: AbortSignal) => {
    if (assetId.startsWith('pending:')) return pendingStatementImages.current.get(assetId)?.previewUrl ?? ''
    const uploaded = uploadedStatementImages.current.get(assetId)
    if (uploaded) return URL.createObjectURL(uploaded)
    if (!selected) throw new Error('Save the statement before loading images.')
    try {
      await waitForImageReady(cmsApi as CmsApi, selected.id, assetId, signal)
      return URL.createObjectURL(await cmsApi.previewStatementInlineImage(selected.id, assetId, signal))
    } catch (error) {
      if (!signal.aborted) setError(messages.coverStatusError)
      throw error
    }
  }, [cmsApi, selected, messages.coverStatusError])

  function selectStatementImage(file: File) {
    setError(null)
    if (!canUpload || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1 || file.size > 10 << 20) {setError(messages.coverValidationError); throw new Error(messages.coverValidationError)}
    const assetId = `pending:${crypto.randomUUID()}`
    const previewUrl = URL.createObjectURL(file)
    pendingStatementImages.current.set(assetId, {file, previewUrl})
    return {assetId, previewUrl}
  }

  async function uploadStatementImage(file: File, item: ContentItem) {
    try {
      const mimeType = file.type as 'image/jpeg' | 'image/png' | 'image/webp'
      const created = await cmsApi.createNewsCoverUpload(item.id, {usage: 'inline', fileName: file.name, mimeType, sizeBytes: file.size}, crypto.randomUUID())
      await cmsApi.uploadFile(created.uploadTarget, file)
      await cmsApi.completeNewsCoverUpload(item.id, created.asset.id, item.version, {fileName: file.name, mimeType, sizeBytes: file.size, checksumSha256: await sha256(file)})
      return created.asset.id
    } catch (error) {
      setError(error instanceof Error && error.message === messages.coverValidationError ? messages.coverValidationError : messages.coverUploadError)
      throw error
    }
  }

  const leaveEditor = () => navigate(parentPath)

  const selectedAITarget = aiTranslationTargets.find((locale) => locale === selectedLocale)
  const selectedTargetHasContent = Boolean(selectedAITarget && hasEditableTranslationContent(module, draft.translations.find((translation) => translation.locale === selectedAITarget)!))
  const selectedTranslationAction = selectedAITarget
    ? selectedTargetHasContent
      ? <AlertDialog trigger={<Button type="button" variant="primary" isDisabled={aiActionDisabled}>{formatMessage(messages.translateLocale, { language: '' }).trim()}</Button>} title={messages.replaceAITranslationsTitle} description={formatMessage(messages.replaceAITranslationsDescription, { languages: contentLocaleLabel(selectedAITarget) })} confirmLabel={messages.replaceAITranslations} cancelLabel={messages.cancel} onConfirm={() => generateTranslation(selectedAITarget, true)} />
      : <Button type="button" variant="primary" isDisabled={aiActionDisabled} onPress={() => void generateTranslation(selectedAITarget, false)}>{formatMessage(messages.translateLocale, { language: '' }).trim()}</Button>
    : null
  const bulkTranslationAction = replacementLocales.length
    ? <AlertDialog trigger={<Button type="button" variant="primary" isDisabled={aiActionDisabled}>{translationInFlight ? <LoaderCircle className="translation-spinner" size={16} aria-hidden="true" /> : null}{translationInFlight ? messages.generatingTranslations : cooldownSeconds > 0 ? formatMessage(messages.translationRetryAfter, { seconds: String(cooldownSeconds) }) : messages.generateMissingTranslations}</Button>} title={messages.replaceAITranslationsTitle} description={formatMessage(messages.replaceAITranslationsDescription, { languages: replacementLocales.map(contentLocaleLabel).join(', ') })} confirmLabel={messages.replaceAITranslations} cancelLabel={messages.cancel} onConfirm={() => generateAITranslations(true)} />
    : <Button type="button" variant="primary" isDisabled={aiActionDisabled} onPress={() => void generateAITranslations(false)}>{translationInFlight ? <LoaderCircle className="translation-spinner" size={16} aria-hidden="true" /> : null}{translationInFlight ? messages.generatingTranslations : cooldownSeconds > 0 ? formatMessage(messages.translationRetryAfter, { seconds: String(cooldownSeconds) }) : messages.generateMissingTranslations}</Button>
  const translationActions = selected ? <div className="page-actions">{selectedLocale === 'zh-Hant' ? bulkTranslationAction : selectedLocale === 'zh-Hans' ? <Button type="button" isDisabled={aiActionDisabled} onPress={() => setDraft((current) => convertDraftZhHans(module, current, true))}>{formatMessage(messages.translateLocale, {language:''}).trim()}</Button> : selectedTranslationAction}</div> : null

  const headerActions = <div className="editor-header-actions">
    {selected && !nested ? <Dialog trigger={<span title={messages.revisions}><IconButton aria-label={messages.revisions}  type="button" variant="ghost" onPress={() => void loadRevisions()} icon={<RotateCcw size={16} aria-hidden="true" />} /></span>} title={messages.revisionHistory}>{isLoadingRevisions ? <p>{messages.loadingRevisions}</p> : revisionError ? <p role="alert">{revisionError}</p> : revisions.length ? revisions.map((revision) => <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{canWrite ? <Button variant="secondary" isDisabled={restoringRevision !== null || isDirty} onPress={() => void restoreRevision(revision.version)}>{restoringRevision === revision.version ? messages.restoring : messages.restore}</Button> : null}</div>) : <p>{messages.noRevisions}</p>}</Dialog> : null}
    {canEdit ? <Button aria-label={isSaving ? messages.saving : messages.saveDraft} className="mobile-icon-action" type="submit" form="content-editor-form" isDisabled={isSaving || (!isDirty && summaryStatus === "ready")}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{isSaving ? messages.saving : messages.save}</span></Button> : null}
    <span ref={setStatementActions} className="editor-header-actions" />
    {!nested && canPublish && selected && module !== 'news' && !isPublicationPending(selected.status) && selected.status !== 'published' ? <AlertDialog trigger={<Button aria-label={messages.publish} className="mobile-icon-action" type="button" variant="secondary" isDisabled={isSaving || isDirty}><Send size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.publish}</span></Button>} title={selected.isPublished ? messages.publishChangesTitle : messages.publishContentTitle} description={selected.isPublished ? messages.publishChangesDescription : messages.publishContentDescription} confirmLabel={selected.isPublished ? messages.publishChanges : messages.publish} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => changePublication('publish')} /> : null}
    {!nested && canPublish && selected?.isPublished && !isPublicationPending(selected.status) ? <AlertDialog trigger={<Button aria-label={messages.unpublish} className="mobile-icon-action" type="button" variant="danger" isDisabled={isSaving || isDirty}><CloudOff size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.unpublish}</span></Button>} title={messages.unpublishLiveTitle} description={messages.unpublishLiveDescription} confirmLabel={messages.unpublish} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => changePublication('unpublish')} /> : null}
    {!nested && module === 'news' && selected?.isPublished && selected.slug ? <a href={`https://www.alive.org.tw/zh-Hant/${selected.kind === 'statement' ? 'statements' : 'news'}/${encodeURIComponent(selected.slug)}`} target="_blank" rel="noopener noreferrer" aria-label={messages.frontSite} title={messages.frontSite} className="hhc-button hhc-button--ghost hhc-button--md"><ExternalLink size={16} aria-hidden="true" /></a> : null}
    {!nested && canPublish && selected && isPublicationPending(selected.status) ? <Button type="button" isDisabled>{selected.status === 'publishing' ? messages.publishingStatus : messages.unpublishingStatus}</Button> : null}
  </div>

  if (isCreating && module === 'news' && !validNewKind) return <Navigate to={`${basePath}?create=1`} replace />

  return (
    <section className="page-stack">
      <header className="editor-page-header">
        <Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={leaveEditor}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button>
        <div className="editor-title-group"><h1>{isCreating ? formatMessage(messages.newItem, { module: module === 'news' && draft.kind === 'statement' ? messages.churchStatement : moduleLabel }) : selected?.translations.find((value) => value.locale === 'zh-Hant')?.title ?? selected?.translations[0]?.title ?? messages.untitled}</h1>{selected ? <StatusBadge tone={selected.status === 'pending_removal' ? 'warning' : selected.isPublished ? 'success' : 'neutral'}>{publicationLabel(selected, messages)}</StatusBadge> : null}{module === 'news' && (selected || draft.kind) ? <StatusBadge>{draft.kind === 'statement' ? messages.churchStatement : messages.latestNews}</StatusBadge> : null}</div>
        {headerActions}
      </header>
      {selected?.status === 'publishing' && selected.operationProgress ? <PublicationProgress progress={selected.operationProgress} messages={messages} /> : null}
      {imageUploadProgress ? <p role="status">{formatMessage(messages.statementImageUploadProgress, {completed: String(imageUploadProgress.completed), total: String(imageUploadProgress.total)})}</p> : null}
      {error ? <div className="error-notice" role="alert"><span>{error}</span>{conflictId ? <a href={`/content/news/${encodeURIComponent(conflictId)}`} target="_blank" rel="noreferrer">{messages.churchStatement}</a> : null}<Button variant="secondary" onPress={() => error === messages.coverUploadError && draft.kind === 'statement' ? (document.getElementById('content-editor-form') as HTMLFormElement | null)?.requestSubmit() : isDirty ? setConfirmReload(true) : reloadTranslationSource()}>{messages.retry}</Button></div> : null}

      {isLoading ? <p>{messages.loadingContent}</p> : (
        <form id="content-editor-form" className="content-editor" onSubmit={(event) => void saveDraft(event)}>
          <fieldset className="content-editor-fields" disabled={!canEdit || isSaving}>
            <EditorSection title={messages.basicSettings}><ModuleFields module={module} draft={draft} onChange={setDraft} /></EditorSection>
            <EditorSection title={messages.contentSection} action={translationActions}>
              {!hasSavedAISource ? <p className="form-hint">{messages.saveBeforeAITranslation}</p> : null}
              {translationStale ? <div className="error-notice" role="alert"><span>{messages.translationSourceChanged}</span><Button type="button" variant="secondary" onPress={() => isDirty ? setConfirmReload(true) : reloadTranslationSource()}>{messages.reloadContent}</Button></div> : null}
              <Tabs label={messages.contentLocale} selectedKey={selectedLocale} onSelectionChange={setSelectedLocale} items={contentLocales.map((locale) => ({ id: locale, label: contentLocaleLabel(locale), content: <TranslationFields key={locale} module={module} locale={locale} draft={draft} previewState={aiTranslationTargets.includes(locale as typeof aiTranslationTargets[number]) ? previewStates[locale as TranslationTargetLocale] : undefined} onRetry={locale === 'zh-Hant' || locale === 'zh-Hans' ? undefined : (replaceExisting) => generateTranslation(locale, replaceExisting)} onChange={setDraft} statementEditor={draft.kind === 'statement' ? {disabled: !canEdit || isSaving, onSelectImage: selectStatementImage, onPasteImageError: () => toast.add({message: messages.pasteImageFileRequired, tone: 'danger'}), onImageLimitError: () => toast.add({message: messages.statementImageLimit, tone: 'danger'}), loadPreview: loadStatementImage} : undefined} /> }))} />
            </EditorSection>
            {module === 'news' && draft.kind !== 'statement' ? <EditorSection title={messages.coverImage}><NewsLayoutPicker value={draft.detailLayout ?? 'top'} onChange={(detailLayout) => setDraft({ ...draft, detailLayout })} /><div className="news-image-list"><NewsImageField usage="detail" label={messages.detailImage} hint={messages.detailImageHint} assetId={selected?.coverAssetId} status={coverStatuses.detail} disabled={!canUpload || !selected || uploadingCover !== null} uploading={uploadingCover === 'detail'} messages={messages} onUpload={uploadCover} onRetry={retryCoverScan} /><NewsImageField usage="home" label={messages.homeImage} hint={messages.homeImageHint} assetId={selected ? homeCoverAssetId(selected) : undefined} status={coverStatuses.home} disabled={!canUpload || !selected || uploadingCover !== null} uploading={uploadingCover === 'home'} messages={messages} onUpload={uploadCover} onRetry={retryCoverScan} /></div>{coverStatusError ? <span className="form-error" role="alert">{coverStatusError}</span> : null}</EditorSection> : null}
          </fieldset>
          {nested && canWrite && selected?.status === 'pending_removal' ? <div className="content-editor-danger"><Button type="button" variant="secondary" isDisabled={isSaving} onPress={() => void cancelRemoval()}><RotateCcw size={16} aria-hidden="true" />{messages.cancelRemoval}</Button></div> : null}
        </form>
      )}
      {module === 'news' && selected ? <StatementPublicationPanel item={selected} dirty={isDirty} onUpdated={replaceItem} actionsContainer={statementActions} /> : null}
          {canWrite && selected && !isPublicationPending(selected.status) && selected.status !== 'pending_removal' && (nested || !selected.isPublished) ? <div className="content-editor-danger"><AlertDialog trigger={<Button aria-label={messages.delete} className="mobile-icon-action" type="button" variant="danger"><Trash2 size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.delete}</span></Button>} title={nested && selected.isPublished ? messages.requestRemovalTitle : messages.deleteContentTitle} description={nested && selected.isPublished ? messages.requestRemovalDescription : messages.deleteContentDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={deleteContent} /></div> : null}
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
      <AlertDialog isOpen={confirmReload} onOpenChange={setConfirmReload} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={reloadTranslationSource} />
    </section>
  )
}

function ModuleFields({ module, draft, onChange }: { module: GenericContentModule; draft: Draft; onChange: (draft: Draft) => void }) {
  const { messages } = useLocale()
  const dateLabels = { calendar: messages.displayDate, previous: messages.previous, next: messages.next }
  if (module === 'news') return <div className="content-fields">
    {draft.kind === 'statement' ? <>
      <DatePicker label={messages.statementStart} value={taipeiInput(draft.popupStartsAt)} onChange={(value) => onChange({...draft, popupStartsAt:fromTaipeiInput(value)})} labels={{...dateLabels, calendar:messages.statementStart}} />
      <DatePicker label={messages.statementEnd} value={taipeiInput(draft.popupEndsAt, true)} onChange={(value) => onChange({...draft, popupEndsAt:fromTaipeiInput(value, true)})} labels={{...dateLabels, calendar:messages.statementEnd}} />
    </> : null}
    <DatePicker label={messages.displayDate} value={draft.displayDate} onChange={(displayDate) => onChange({ ...draft, displayDate: displayDate ?? '' })} labels={dateLabels} />
    <LabeledInput label={messages.author} maxLength={200} value={draft.authorName ?? ''} onChange={(authorName) => onChange({ ...draft, authorName })} />
  </div>
  if (module === 'history') return <div className="content-fields"><Field label={messages.date} value={draft.eventDate ?? ''} placeholder="YYYY / YYYY-MM / YYYY-MM-DD" onChange={(eventDate) => onChange({ ...draft, eventDate })} /></div>
  const videoID = youtubeVideoID(draft.youtubeVideoId ?? '')
  return <><div className="content-fields"><LabeledInput label={messages.youtubeVideoId} value={draft.youtubeVideoId ?? ''} onChange={(youtubeVideoId) => onChange({ ...draft, youtubeVideoId })} /><LabeledCheckbox label={messages.eligibleForHome} checked={draft.homeEligible ?? true} onChange={(homeEligible) => onChange({ ...draft, homeEligible })} /></div>{videoID ? <div className="video-preview"><h3>{messages.videoPreview}</h3><iframe title={messages.videoPreview} src={`https://www.youtube-nocookie.com/embed/${videoID}`} loading="lazy" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div> : null}</>
}

function TranslationFields({ module, locale, draft, previewState, onRetry, onChange, statementEditor }: { module: GenericContentModule; locale: Draft['translations'][number]['locale']; draft: Draft; previewState?: PreviewState; onRetry?: (replaceExisting: boolean) => Promise<void>; onChange: (draft: Draft) => void; statementEditor?: {disabled: boolean; onSelectImage: (file: File) => {assetId: string; previewUrl: string}; onPasteImageError: () => void; onImageLimitError: () => void; loadPreview: (assetId: string, signal: AbortSignal) => Promise<string>} }) {
  const { messages } = useLocale()
  const value = draft.translations.find((item) => item.locale === locale)!
  const language = contentLocaleLabel(locale)
  const update = (patch: Partial<typeof value>) => onChange({ ...draft, translations: draft.translations.map((item) => item.locale === locale ? { ...item, ...patch } : item) })
  const previewControls = onRetry ? <>
    {value.translationSourceStatus === 'stale' ? <StatusBadge tone="warning">{messages.translationStale}</StatusBadge> : null}
    {previewState?.status === 'generated' ? <StatusBadge tone="warning">{messages.generatedPreviewNotSaved}</StatusBadge> : null}
    {previewState?.status === 'error' ? <div className="error-notice" role="alert"><span>{previewState.message}</span>{previewState.retryable ? <Button type="button" variant="secondary" aria-label={formatMessage(messages.retryTranslationPreviewFor, { language })} onPress={() => void onRetry(previewState.replaceExisting)}>{messages.retry}</Button> : null}</div> : null}
  </> : null
  if (module === 'history') {
    const event = value.body || value.title
    return <div className="translation-fields"><LabeledTextArea label={messages.event} value={event} onChange={(next) => update({ title: next, body: next })} />{previewControls}</div>
  }
  return <div className="translation-fields"><LabeledInput isRequired={locale === 'zh-Hant'} label={messages.title} value={value.title} onChange={(title) => update({ title })} />{module === 'news' ? <>{draft.kind === 'statement' && statementEditor ? <StatementEditor disabled={statementEditor.disabled} value={value.bodyJson ?? statementDocumentFromText(value.body)} onChange={(bodyJson) => update({bodyJson, body: statementDocumentText(bodyJson)})} onSelectImage={statementEditor.onSelectImage} onPasteImageError={statementEditor.onPasteImageError} onImageLimitError={statementEditor.onImageLimitError} loadPreview={statementEditor.loadPreview} /> : <LabeledTextArea label={messages.body} value={value.body} onChange={(body) => update({ body })} />}{draft.kind !== 'statement' ? <LabeledInput label={messages.imageDescription} value={value.imageAlt} onChange={(imageAlt) => update({ imageAlt })} /> : null}</> : null}{previewControls}</div>
}

function NewsImageField({ usage, label, hint, assetId, status, disabled, uploading, messages, onUpload, onRetry }: {
  usage: NewsImageUsage
  label: string
  hint: string
  assetId?: string
  status?: AssetStatus
  disabled: boolean
  uploading: boolean
  messages: ReturnType<typeof useLocale>['messages']
  onUpload: (file: File, usage: NewsImageUsage) => Promise<void>
  onRetry: (usage: NewsImageUsage) => Promise<void>
}) {
  const statusText = uploading ? messages.processingPending : status ? assetStatusLabel(status, messages) : assetId ? messages.checkingImageStatus : messages.imageFileHint
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  return <div className="news-image-row"><div className="news-image-copy"><strong>{label}</strong><span>{hint}</span></div><div className="news-image-upload"><span role="status">{statusText}</span><Button type="button" aria-label={`${messages.upload} ${label}`} isDisabled={disabled} onPress={() => inputRef.current?.click()}>{messages.upload}</Button><input ref={inputRef} hidden aria-label={label} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={(event) => { const file = event.target.files?.[0]; if (file) { setFileName(file.name); void onUpload(file, usage) } event.target.value = '' }} />{fileName ? <span>{fileName}</span> : null}</div>{status?.retryable ? <Button type="button" variant="secondary" onPress={() => void onRetry(usage)}>{messages.retry}</Button> : null}</div>
}

function NewsLayoutPicker({ value, onChange }: { value: NewsDetailLayout; onChange: (value: NewsDetailLayout) => void }) {
  const { messages } = useLocale()
  const options = [
    { value: 'top', label: messages.layoutTop },
    { value: 'left', label: messages.layoutLeft },
    { value: 'right', label: messages.layoutRight },
  ] as const
  return <fieldset className="news-layout-picker"><legend>{messages.detailLayout}</legend><div className="news-layout-options">{options.map((option) => <label className="news-layout-option" key={option.value}><input type="radio" name="news-detail-layout" value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} /><span className={`news-layout-preview news-layout-preview--${option.value}`} aria-hidden="true"><i /><b /></span><span>{option.label}</span></label>)}</div></fieldset>
}

function EditorSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) { return <section className="content-editor-section"><div className="content-editor-section-header"><h2>{title}</h2>{action}</div>{children}</section> }
function LabeledInput({ label, isRequired, value, description, disabled, maxLength, onChange }: { label: string; isRequired?: boolean; value: string; description?: string; disabled?: boolean; maxLength?: number; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><input aria-label={label} aria-required={isRequired || undefined} disabled={disabled} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />{description ? <small className="form-hint">{description}</small> : null}</label> }
function LabeledTextArea({ label, value, description, maxLength, onChange }: { label: string; value: string; description?: string; maxLength?: number; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><textarea aria-label={label} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />{description || maxLength ? <small className="form-hint">{description ? <span>{description}</span> : null}{maxLength ? <span>{value.length} / {maxLength}</span> : null}</small> : null}</label> }
function LabeledCheckbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="content-checkbox"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{label}</span></label> }
function emptyDraft(_module: GenericContentModule): Draft { return { slug: '', displayDate: '', eventDate: '', youtubeVideoId: '', coverAssetId: '', homeCoverAssetId: '', detailLayout: 'top', featured: false, homeEligible: true, translations: contentLocales.map((locale) => ({ locale, title: '', summary: '', body: '', dateLabel: '', imageAlt: '' })) } }
function draftFromItem(module: GenericContentModule, item: ContentItem): Draft {
  const draft = emptyDraft(module)
  return { ...draft, ...item, homeCoverAssetId: homeCoverAssetId(item), translations: draft.translations.map((translation) => { const saved = item.translations.find((value) => value.locale === translation.locale) as (typeof item.translations[number] & {bodyJson?: StatementDocument}) | undefined; return saved ? { ...translation, ...saved, summary: saved.summary ?? '', body: saved.body ?? '', bodyJson: saved.bodyJson, dateLabel: saved.dateLabel ?? '', imageAlt: saved.imageAlt ?? '' } : translation }) }
}
function stableStringify(value: unknown) {
  return JSON.stringify(value, (_key, current) => current && typeof current === 'object' && !Array.isArray(current)
    ? Object.fromEntries(Object.entries(current).sort(([left], [right]) => left.localeCompare(right)))
    : current)
}
function withStatementImageIds(draft: Draft, resolve: (assetId: string) => string | null): Draft {
  return {...draft, translations: draft.translations.map((translation) => {
    if (!translation.bodyJson) return translation
    const bodyJson = mapStatementImages(translation.bodyJson, resolve)
    return {...translation, bodyJson, body: statementDocumentText(bodyJson)}
  })}
}
function cleanInput(module: GenericContentModule, draft: Draft, persistedLocales: readonly ContentLocale[] = []): ContentWriteInput {
  const source = draft.translations.find((value) => value.locale === 'zh-Hant')
  const target = draft.translations.find((value) => value.locale === 'zh-Hans')
  let completed = source && target
    ? draft.translations.map((value) => value.locale === 'zh-Hans' ? {...value, ...fillBlankZhHans(stringTranslation(source), stringTranslation(target), simplifiedFields[module])} : value)
    : draft.translations
  if (module === 'news' && draft.kind === 'statement' && source?.bodyJson) completed = completed.map((value) => {
    const blank = value.bodyJson?.blocks.length === 1 && value.bodyJson.blocks[0].type === 'paragraph' && value.bodyJson.blocks[0].content.length === 0
    if (value.locale !== 'zh-Hans' || (value.bodyJson && !blank)) return value
    const bodyJson = mapStatementText(source.bodyJson!, tw2s)
    return {...value, bodyJson, body: statementDocumentText(bodyJson)}
  })
  const translations = completed.flatMap((value) => {
    if (module === 'history') {
      const event = (value.body || value.title).trim()
      return event ? [{ ...value, title: event, body: event }] : []
    }
    if (!value.title.trim()) return []
    if (module === 'news') return [{ locale: value.locale, title: value.title.trim(), body: value.body, ...(draft.kind === 'statement' && value.bodyJson ? {bodyJson: value.bodyJson, ...(value.translatedFromSourceHash ? {translatedFromSourceHash: value.translatedFromSourceHash} : {})} : {}), dateLabel: value.dateLabel, imageAlt: value.imageAlt }]
    return [{ ...value, title: value.title.trim() }]
  })
  const deleteLocales = persistedLocales.filter((locale) => aiTranslationTargets.includes(locale as typeof aiTranslationTargets[number]) && !hasEditableTranslationContent(module, draft.translations.find((translation) => translation.locale === locale)!))
  const input = {
    ...(module === 'news' ? {kind: draft.kind ?? 'general', popupStartsAt: draft.popupStartsAt ?? null, popupEndsAt: draft.popupEndsAt ?? null} : {}),
    authorName: module === 'news' ? draft.authorName?.trim() || undefined : undefined,
    displayDate: draft.displayDate || undefined,
    eventDate: draft.eventDate || undefined,
    youtubeVideoId: draft.youtubeVideoId || undefined,
    coverAssetId: draft.coverAssetId || undefined,
    homeCoverAssetId: draft.homeCoverAssetId || undefined,
    detailLayout: draft.detailLayout ?? 'top',
    featured: false,
    homeEligible: draft.homeEligible,
    translations,
    deleteLocales: deleteLocales.length ? deleteLocales : undefined,
  }
  return input as ContentWriteInput
}
function convertDraftZhHans(module: GenericContentModule, draft: Draft, replace: boolean) {
  const source = draft.translations.find((value) => value.locale === 'zh-Hant')
  const target = draft.translations.find((value) => value.locale === 'zh-Hans')
  if (!source || !target) return draft
  return { ...draft, translations: draft.translations.map((value) => {
    if (value.locale !== 'zh-Hans') return value
    const converted = {...value, ...convertZhHans(stringTranslation(source), stringTranslation(target), simplifiedFields[module], replace)}
    if (module === 'news' && draft.kind === 'statement' && source.bodyJson && (replace || !target.bodyJson)) converted.bodyJson = mapStatementText(source.bodyJson, tw2s)
    return converted
  }) }
}
function homeCoverAssetId(item: ContentItem) { return item.homeCoverAssetId }
function isPublicationPending(status: ContentStatus) { return status === 'publishing' || status === 'unpublishing' }
function PublicationProgress({progress, messages}: {progress: OperationProgress; messages: ReturnType<typeof useLocale>['messages']}) {
  const value = Math.min(100, Math.max(0, progress.percent))
  const label = progress.stage === 'security_check'
    ? formatMessage(messages.publicationSecurityCheck, {completed: String(progress.completed ?? 0), total: String(progress.total ?? 0)})
    : progress.stage === 'image_processing'
      ? formatMessage(messages.publicationImageProcessing, {completed: String(progress.completed ?? 0), total: String(progress.total ?? 0)})
      : formatMessage(messages.publicationProgress, {percent: String(value)})
  return <div className="upload-progress" role="status"><ProgressBar value={value} aria-label={label} size="sm"><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar><span>{label}</span></div>
}
function newsSummaryStatus(item: ContentItem): 'ready' | 'pending' | 'failed' {
  if (item.kind === 'statement') return 'ready'
  const statuses = item.translations.map((value) => 'summaryStatus' in value ? value.summaryStatus : 'pending')
  if (statuses.includes('failed')) return 'failed'
  return statuses.length > 0 && statuses.every((value) => value === 'ready') ? 'ready' : 'pending'
}
function isAssetActive(status: AssetStatus) { return status.scanStatus === 'pending' || (status.scanStatus === 'clean' && status.processingStatus === 'pending') }
function assetStatusLabel(status: AssetStatus, messages: ReturnType<typeof useLocale>['messages']) { return status.scanStatus === 'pending' ? messages.scanPending : status.scanStatus === 'clean' && status.processingStatus === 'pending' ? messages.processingPending : status.scanStatus === 'clean' ? messages.scanClean : status.scanStatus === 'infected' ? messages.scanInfected : messages.scanFailed }
function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { if (item.isPublished && item.status === 'draft') return messages.draftChangesLive; if (item.status === 'publishing' && item.isPublished) return messages.publishingChangesLive; return contentStatusLabel(item.status, messages) }
function contentLocaleLabel(locale: ContentLocale) { return localeMetadata.find((item) => item.code === locale)!.nativeLabel }
function hasEditableTranslationContent(module: GenericContentModule, value: Draft['translations'][number]) { return simplifiedFields[module].some((field) => value[field].trim()) }
function applyContentPreview(module: GenericContentModule, draft: Draft, preview: TranslationPreview): Draft {
  const translation = draft.translations.find((value) => value.locale === preview.targetLocale)!
  const allowed = module === 'news'
    ? { ...(draft.kind === 'statement' ? {summary: preview.translation.summary ?? translation.summary, bodyJson: preview.bodyJson ?? translation.bodyJson, translatedFromSourceHash: preview.sourceHash ?? translation.translatedFromSourceHash, translationSourceStatus: preview.sourceHash ? 'current' as const : translation.translationSourceStatus} : {}), title: preview.translation.title ?? translation.title, body: preview.translation.body ?? (preview.bodyJson ? statementDocumentText(preview.bodyJson) : translation.body), imageAlt: preview.translation.imageAlt ?? translation.imageAlt }
    : module === 'history'
      ? { ...(draft.kind === 'statement' ? {summary: preview.translation.summary ?? translation.summary} : {}), title: preview.translation.title ?? translation.title, body: preview.translation.body ?? translation.body }
      : { title: preview.translation.title ?? translation.title }
  return { ...draft, translations: draft.translations.map((value) => value.locale === preview.targetLocale ? { ...value, ...allowed } : value) }
}
function translationRetryAfter(error: unknown) { return error instanceof CmsApiError && 'retryAfterSeconds' in error && typeof error.retryAfterSeconds === 'number' ? Math.max(0, Math.ceil(error.retryAfterSeconds)) : 0 }
function translationErrorMessage(error: unknown, messages: ReturnType<typeof useLocale>['messages']) {
  if (!(error instanceof CmsApiError)) return messages.translationPreviewError
  if (error.code === 'translation_content_filtered') return messages.translationContentFiltered
  if (error.status === 412) return messages.translationSourceChanged
  if (error.status === 429) return messages.translationRateLimited
  if (error.status === 503 && error.code === 'translation_disabled') return messages.translationUnavailable
  if (error.status === 504) return messages.translationTimeout
  if (error.status === 502 || error.status === 503) return messages.translationProviderError
  return messages.translationPreviewError
}
function contentStatusLabel(status: ContentStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, publish_failed: messages.publishFailedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus, pending_removal: messages.pendingRemovalStatus }[status] }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
async function sha256(file: File) { const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('') }
function stringTranslation(value: TranslationDraft): StringTranslationDraft { const {bodyJson: _, translatedFromSourceHash: __, translationSourceStatus: ___, ...strings} = value; return strings }
async function waitForImageReady(api: CmsApi, contentId: string, assetId: string, signal: AbortSignal) {
  signal.throwIfAborted()
  let stop: () => void = () => {}
  let cancel: () => void = () => {}
  try { await new Promise<void>((resolve, reject) => {
    cancel = () => { stop(); reject(signal.reason) }
    signal.addEventListener('abort', cancel, {once: true})
    stop = startBoundedPolling({
      poll: async (signal) => {
        const status = await api.getNewsCoverStatus(contentId, assetId, signal)
        if (status.scanStatus === 'clean' && (status.processingStatus === 'ready' || status.processingStatus === 'not_required')) { resolve(); return false }
        if (status.scanStatus === 'infected' || status.scanStatus === 'failed' || status.processingStatus === 'failed') { reject(new Error('Image processing failed.')); return false }
        return true
      },
      onError: (error) => { reject(error); stop() },
      onTimeout: () => reject(new Error('Image processing timed out.')),
    })
  }) } finally { stop(); signal.removeEventListener('abort', cancel) }
}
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
