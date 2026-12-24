import { useReleaseHold } from '../../lib/use-release-hold'
import { IconButton, AlertDialog, Button, Dialog, Field, Select, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, CloudOff, RotateCcw, Save, Send } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { LocaleTabs } from '../../components/LocaleTabs'
import { hasPermission } from '../../lib/access-control'
import { startBoundedPolling } from '../../lib/bounded-polling'
import { translationErrorMessage } from '../../lib/translation-previews'
import { CmsApiError } from '../../lib/cms-api'
import type { AssetStatus, ContentItem, ContentRevision, HomePageWriteInputV2, PageWriteInput } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { contentLocales, type ContentLocale } from '../../preferences/preferences'
import { ContentModulePage } from '../content/ContentModulePage'
import { AboutFields } from './AboutFields'
import { HomeFields } from './HomeFields'
import { LegalTranslationFields } from './LegalTranslationFields'
import { applyLegalTranslation, legalTranslationFields } from './page-translation'

type PageBody = PageWriteInput['translations'][number]['bodyJson']
type OutlineItem = { id: string; label: string }
type GroupSummary = { additions: number; changes: number; removals: number; missingLocales: number }

export function PageEditorPage() {
  const { pageId } = useParams<{ pageId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const loadErrorRef = useRef(messages.loadContentItemError.replace('{module}', messages.pages))
  useEffect(() => { loadErrorRef.current = messages.loadContentItemError.replace('{module}', messages.pages) }, [messages.loadContentItemError, messages.pages])
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:pages:write')
  const canUpload = canWrite
  const canPublish = hasPermission(profile, 'cms:pages:publish')
  const [item, setItem] = useState<ContentItem | null>(null)
  const [draft, setDraft] = useState<PageWriteInput | null>(null)
  const [baseline, setBaseline] = useState<PageWriteInput | null>(null)
  const [selectedLocale, setSelectedLocale] = useState<ContentLocale>('zh-Hans')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [revisions, setRevisions] = useState<ContentRevision[]>([])
  const [loadingRevisions, setLoadingRevisions] = useState(false)
  const [bannerStatus, setBannerStatus] = useState<AssetStatus>()
  const [bannerPollingRevision, setBannerPollingRevision] = useState(0)
  const [uploadingBanner, setUploadingBanner] = useState(false)
  const [groupItems, setGroupItems] = useState<ContentItem[]>([])
  const [groupLoading, setGroupLoading] = useState(true)
  const [groupReady, setGroupReady] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [groupRefreshKey, setGroupRefreshKey] = useState(0)
  const [translating, setTranslating] = useState(false)
  const allowNavigation = useRef(false)
  const loadSequence = useRef(0)
  const isLegacyHome = draft?.pageTemplate === 'home.v1'
  const canEdit = canWrite && !isLegacyHome
  const isDirty = useMemo(() => Boolean(draft && baseline && JSON.stringify(draft) !== JSON.stringify(baseline)), [baseline, draft])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)
  const replaceItem = useCallback((next: ContentItem) => {
    try {
      const nextDraft = pageDraft(next)
      setItem(next)
      setDraft(nextDraft)
      setBaseline(structuredClone(nextDraft))
      setError(null)
    } catch (nextError) {
      setError(errorMessage(nextError, loadErrorRef.current))
    }
  }, [])

  useEffect(() => {
    if (!pageId) return
    const controller = new AbortController()
    const sequence = ++loadSequence.current
    setItem(null); setDraft(null); setBaseline(null); setError(null); setRevisions([]); setLoadingRevisions(false); setPending(false); setTranslating(false); setSelectedLocale('zh-Hans'); setBannerStatus(undefined); setGroupLoading(true); setGroupReady(false); setLoading(true)
    void cmsApi.getContent('pages', pageId, controller.signal).then((next) => {
      if (!controller.signal.aborted && sequence === loadSequence.current) replaceItem(next)
    }).catch((nextError) => {
      if (!controller.signal.aborted && sequence === loadSequence.current) setError(errorMessage(nextError, loadErrorRef.current))
    }).finally(() => {
      if (!controller.signal.aborted && sequence === loadSequence.current) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, pageId, reloadKey, replaceItem])

  const groupModule = item?.pageKey === 'home' ? 'videos' : item?.pageKey === 'about' ? 'history' : null
  useEffect(() => {
    if (!groupModule) { setGroupItems([]); setGroupLoading(false); setGroupReady(true); return }
    const controller = new AbortController()
    setGroupLoading(true)
    setGroupReady(false)
    void (async () => {
      const values: ContentItem[] = []
      for (let page = 1; ; page++) {
        const response = await cmsApi.listContent(groupModule, { page, pageSize: 100, signal: controller.signal })
        values.push(...response.data)
        if (values.length >= response.meta.total) break
        if (response.data.length === 0) throw new Error('Incomplete group response.')
      }
      if (!controller.signal.aborted) { setGroupItems(values); setGroupReady(true) }
    })().catch(() => {
      if (!controller.signal.aborted) setError(messages.loadContentItemError.replace('{module}', groupModule === 'videos' ? messages.kingdomJoy : messages.history))
    }).finally(() => {
      if (!controller.signal.aborted) setGroupLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, groupModule, groupRefreshKey, messages.history, messages.kingdomJoy, messages.loadContentItemError, reloadKey])

  useReleaseHold(isDirty || pending || uploadingBanner)
  useEffect(() => {
    if (!isDirty) return
    const guard = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [isDirty])

  const pollingID = item?.id
  const pollingStatus = item?.status
  useEffect(() => {
    if (!pollingID || !pollingStatus || !isPublicationPending(pollingStatus)) return
    return startBoundedPolling({
      poll: async (signal) => { const next = await cmsApi.getContent('pages', pollingID, signal); replaceItem(next); const active = isPublicationPending(next.status); if (!active) refreshGroup(); return active },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, messages.refreshPublicationError, pollingID, pollingStatus, replaceItem])

  const bannerAssetID = item?.pageTemplate === 'home.v2' ? item.bannerAssetId : undefined
  const itemID = item?.id
  useEffect(() => {
    if (!itemID || !bannerAssetID) { setBannerStatus(undefined); return }
    return startBoundedPolling({
      poll: async (signal) => { const next = await cmsApi.getHomeBannerStatus(itemID, bannerAssetID, signal); setBannerStatus(next); return next.scanStatus === 'pending' },
      onError: () => setError(messages.bannerStatusError),
      onTimeout: () => setError(messages.bannerStatusError),
    })
  }, [bannerAssetID, bannerPollingRevision, cmsApi, itemID, messages.bannerStatusError])

  function reloadGroup() { setGroupLoading(true); setGroupReady(false); setReloadKey((value) => value + 1) }
  function refreshGroup() { setGroupLoading(true); setGroupReady(false); setGroupRefreshKey((value) => value + 1) }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!item || !draft || !canEdit || !isDirty) return
    const validation = legalValidationError(draft, messages.legalRequired)
    if (validation) { setError(validation); return }
    await run(() => cmsApi.updatePage(item.id, item.version, normalizeDraft(draft)), messages.saveDraftSuccess, messages.saveDraftError)
  }

  async function changePublication(action: 'publish' | 'unpublish') {
    if (!item || !canPublish || isLegacyHome || isDirty) return
    if (await run(
      () => action === 'publish' ? cmsApi.publishContent('pages', item.id, item.version) : cmsApi.unpublishContent('pages', item.id, item.version),
      action === 'publish' ? messages.publishedSuccess : messages.unpublishedSuccess,
      action === 'publish' ? messages.publishContentError : messages.unpublishContentError,
    )) refreshGroup()
  }

  async function run(request: () => Promise<ContentItem>, success: string, fallback: string) {
    const sequence = loadSequence.current
    setPending(true); setError(null)
    try { const next = await request(); if (sequence === loadSequence.current) { replaceItem(next); toast.add({ message: success, tone: 'success' }); return true } }
    catch (nextError) { if (sequence === loadSequence.current) setError(errorMessage(nextError, fallback)) }
    finally { if (sequence === loadSequence.current) setPending(false) }
    return false
  }

  async function loadRevisions() {
    if (!item) return
    const sequence = loadSequence.current
    setLoadingRevisions(true); setError(null)
    try { const next = await cmsApi.listContentRevisions('pages', item.id); if (sequence === loadSequence.current) setRevisions(next) }
    catch (nextError) { if (sequence === loadSequence.current) setError(errorMessage(nextError, messages.loadRevisionError)) }
    finally { if (sequence === loadSequence.current) setLoadingRevisions(false) }
  }

  async function restore(revision: number) {
    if (!item || !canEdit || isDirty) return
    if (await run(() => cmsApi.restoreContentRevision('pages', item.id, revision, item.version), messages.revisionRestored.replace('{version}', String(revision)), messages.restoreRevisionError)) refreshGroup()
  }

  async function uploadBanner(blob: Blob) {
    if (!item || !canUpload || draft?.pageTemplate !== 'home.v2') throw new Error('Banner upload unavailable.')
    setUploadingBanner(true); setError(null)
    try {
      const file = new File([blob], 'home-banner.jpg', { type: 'image/jpeg' })
      const created = await cmsApi.createHomeBannerUpload(item.id, { usage: 'home_banner', fileName: file.name, mimeType: 'image/jpeg', sizeBytes: file.size }, crypto.randomUUID())
      await cmsApi.uploadFile(created.uploadTarget, file)
      const next = await cmsApi.completeHomeBannerUpload(item.id, created.asset.id, item.version, { mimeType: 'image/jpeg', sizeBytes: file.size, checksumSha256: await sha256(file) })
      setItem(next)
      setDraft((current) => current?.pageTemplate === 'home.v2' ? { ...current, bannerAssetId: next.bannerAssetId } : current)
      setBaseline((current) => current?.pageTemplate === 'home.v2' ? { ...current, bannerAssetId: next.bannerAssetId } : current)
      setBannerStatus(undefined); setBannerPollingRevision((value) => value + 1)
      toast.add({ message: messages.bannerUploaded, tone: 'success' })
      return created.asset.id
    } catch (nextError) { setError(errorMessage(nextError, messages.bannerUploadError)); throw nextError }
    finally { setUploadingBanner(false) }
  }

  async function retryBanner() {
    if (!item?.bannerAssetId || !canUpload) return
    try { setBannerStatus(await cmsApi.retryHomeBannerScan(item.id, item.bannerAssetId)); setBannerPollingRevision((value) => value + 1) }
    catch { setError(messages.bannerStatusError) }
  }

  const sourceTranslation = draft?.translations.find((current) => current.locale === 'zh-Hant')
  const translation = draft?.translations.find((current) => current.locale === selectedLocale)
  const updateContent = (locale: ContentLocale, bodyJson: PageBody) => setDraft((current) => current ? { ...current, translations: current.translations.map((value) => value.locale === locale ? { ...value, bodyJson } : value) } as PageWriteInput : current)
  const translateLegal = async () => {
    if (!canEdit || pending || translating || !item || !draft || draft.pageTemplate !== 'legal.v1' || selectedLocale === 'zh-Hant') return
    const source = draft.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson
    const fields = legalTranslationFields(source)
    if (Object.keys(fields).length === 0) return
    const sequence = loadSequence.current
    setTranslating(true); setError(null)
    try {
      const preview = await cmsApi.previewContentTranslation('pages', item.id, item.version, selectedLocale, true, fields)
      if (sequence !== loadSequence.current) return
      if (preview.sourceVersion !== item.version) throw new Error(messages.translationSourceChanged)
      const translated = applyLegalTranslation(source, preview.translation)
      setDraft((current) => current?.pageTemplate === 'legal.v1' ? { ...current, translations: current.translations.map((translation) => translation.locale === selectedLocale ? { ...translation, bodyJson: translated } : translation) } : current)
      toast.add({ message: `${localeLabels[selectedLocale]} · ${messages.generatedPreviewNotSaved}`, tone: 'success' })
    } catch (nextError) { if (sequence === loadSequence.current) setError(nextError instanceof CmsApiError ? translationErrorMessage(nextError, messages) : errorMessage(nextError, messages.translationPreviewError)) }
    finally { if (sequence === loadSequence.current) setTranslating(false) }
  }

  if (loading) return <p>{messages.loadingContent}</p>
  if (!item || !draft || !sourceTranslation || !translation) return <div className="error-notice" role="alert">{error ?? messages.loadContentItemError.replace('{module}', messages.pages)}</div>

  const title = fixedPageTitle(item, messages)
  const localeLabels = { 'zh-Hant': '繁中', 'zh-Hans': '簡中', en: 'EN', ja: '日本語', ko: '한국어' } as const
  const localeItems = contentLocales.filter((locale) => locale !== 'zh-Hant').map((locale) => ({ id: locale, label: localeLabels[locale] }))
  const outline = outlineItems(draft, sourceTranslation.bodyJson, messages)
  const groupSummary = summarizeGroup(groupItems)
  const bannerReady = draft.pageTemplate !== 'home.v2' || Boolean(draft.bannerAssetId && bannerStatus?.uploadStatus === 'completed' && bannerStatus.scanStatus === 'clean' && bannerStatus.processingStatus === 'not_required')
  const publishReady = bannerReady && !groupLoading && groupReady && groupSummary.missingLocales === 0
  const groupDescription = groupModule ? formatGroupDescription(messages.groupPublicationDescription, title, groupSummary) : item.isPublished ? messages.publishChangesDescription : messages.publishContentDescription
  const groupContent = groupModule ? <fieldset className="embedded-content-group" disabled={isDirty || pending}><ContentModulePage key={groupRefreshKey} module={groupModule} embedded basePath={`/content/pages/${item.id}/${groupModule}`} onItemsChanged={reloadGroup} /></fieldset> : null
  const bannerImageUrl = draft.pageTemplate === 'home.v2' && draft.bannerAssetId ? `https://www.alive.org.tw/assets/${encodeURIComponent(draft.bannerAssetId)}` : ''
  return <section className="fixed-page-editor">
    <div className="fixed-editor-heading">
    <header className="editor-page-header fixed-editor-header">
      <Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/content/pages')}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button>
      <div className="editor-title-group"><h1>{title}</h1><StatusBadge tone={item.isPublished ? 'success' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge></div>
      <div className="locale-comparison-selector"><LocaleTabs label={messages.contentLocale} items={localeItems} selectedKey={selectedLocale} onSelectionChange={(key) => setSelectedLocale(key as ContentLocale)} /></div>
      <div className="editor-header-actions">
        {draft.pageTemplate === 'legal.v1' ? <Button type="button" variant="secondary" isDisabled={!canEdit || pending || translating || selectedLocale === 'zh-Hant'} onPress={() => void translateLegal()}>{translating ? messages.generatingTranslations : messages.translateLocale.replace('{language}', '')}</Button> : null}
        <Dialog trigger={<span title={messages.revisions}><IconButton aria-label={messages.revisions} type="button" variant="ghost" onPress={() => void loadRevisions()} icon={<RotateCcw size={16} aria-hidden="true" />} /></span>} title={messages.revisionHistory}>{loadingRevisions ? <p>{messages.loadingRevisions}</p> : revisions.length ? revisions.map((revision) => <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{canEdit ? <Button aria-label={`Restore revision ${revision.version}`} variant="secondary" isDisabled={pending || translating || isDirty} onPress={() => void restore(revision.version)}>{messages.restore}</Button> : null}</div>) : <p>{messages.noRevisions}</p>}</Dialog>
        {canEdit ? <Button aria-label={messages.saveDraft} className="mobile-icon-action" type="submit" form="page-editor-form" isDisabled={pending || translating || !isDirty}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button> : null}
        {canPublish && !isLegacyHome && !isPublicationPending(item.status) && item.status !== 'published' ? <AlertDialog trigger={<Button aria-label={messages.publish} className="mobile-icon-action" type="button" variant="secondary" isDisabled={pending || translating || isDirty || !publishReady}><Send size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.publish}</span></Button>} title={item.isPublished ? messages.publishChangesTitle : messages.publishContentTitle} description={groupDescription} confirmLabel={item.isPublished ? messages.publishChanges : messages.publish} cancelLabel={messages.cancel} onConfirm={() => changePublication('publish')} /> : null}
        {canPublish && !isLegacyHome && item.isPublished && !isPublicationPending(item.status) ? <AlertDialog trigger={<Button aria-label={messages.unpublish} className="mobile-icon-action" type="button" variant="danger" isDisabled={pending || translating || isDirty}><CloudOff size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.unpublish}</span></Button>} title={messages.unpublishLiveTitle} description={messages.unpublishLiveDescription} confirmLabel={messages.unpublish} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => changePublication('unpublish')} /> : null}
      </div>
    </header>
    {error ? <div className="error-notice" role="alert">{error}</div> : null}
    {isLegacyHome ? <p className="migration-pending" role="status">{messages.migrationPending}</p> : null}
    </div>
    <div className="fixed-editor-body">
      <EditorOutline items={outline} />
      <form id="page-editor-form" className="fixed-editor-content" onSubmit={(event) => void save(event)}>
        <fieldset disabled={!canEdit || pending || translating}>
          <div aria-labelledby={localeTabID(selectedLocale)} id={localePanelID(selectedLocale)} role="tabpanel">
            <TemplateFields sourceValue={sourceTranslation.bodyJson} value={translation.bodyJson} draft={draft} locale={selectedLocale} sourceLabel={localeLabels['zh-Hant']} targetLabel={localeLabels[selectedLocale]} bannerStatus={bannerStatus} bannerImageUrl={bannerImageUrl} bannerPreviewRevision={item.version} uploadingBanner={uploadingBanner} canUpload={canUpload} groupContent={groupContent} onSourceChange={(value) => updateContent('zh-Hant', value)} onChange={(value) => updateContent(selectedLocale, value)} onDraftChange={setDraft} onUploadBanner={uploadBanner} onRetryBanner={retryBanner} onError={setError} />
          </div>
        </fieldset>
      </form>
    </div>
    <AlertDialog isOpen={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset() }} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }} />
  </section>
}

function TemplateFields({ sourceValue, value, draft, locale, sourceLabel, targetLabel, bannerStatus, bannerImageUrl, bannerPreviewRevision, uploadingBanner, canUpload, groupContent, onSourceChange, onChange, onDraftChange, onUploadBanner, onRetryBanner, onError }: {
  sourceValue: PageBody
  value: PageBody
  draft: PageWriteInput
  locale: ContentLocale
  sourceLabel: string
  targetLabel: string
  bannerStatus?: AssetStatus
  bannerImageUrl: string
  bannerPreviewRevision: number
  uploadingBanner: boolean
  canUpload: boolean
  groupContent?: ReactNode
  onSourceChange: (value: PageBody) => void
  onChange: (value: PageBody) => void
  onDraftChange: (value: PageWriteInput) => void
  onUploadBanner: (blob: Blob) => Promise<string>
  onRetryBanner: () => Promise<void>
  onError: (message: string) => void
}) {
  if (sourceValue.template !== value.template) return null
  if (value.template === 'home.v2' && sourceValue.template === 'home.v2' && draft.pageTemplate === 'home.v2') return <HomeFields sourceValue={sourceValue} value={value} draft={draft} locale={locale} sourceLabel={sourceLabel} targetLabel={targetLabel} bannerStatus={bannerStatus} bannerImageUrl={bannerImageUrl} bannerPreviewRevision={bannerPreviewRevision} uploading={uploadingBanner} disabled={!canUpload} kingdomJoyContent={groupContent} onSourceChange={onSourceChange} onChange={onChange} onDraftChange={onDraftChange} onUploadBanner={onUploadBanner} onRetryBanner={onRetryBanner} onError={onError} />
  if (value.template === 'home.v1' && sourceValue.template === 'home.v1') return <LegacyHomeFields value={sourceValue} />
  if (value.template === 'about.v1' && sourceValue.template === 'about.v1') return <AboutFields sourceValue={sourceValue} value={value} sourceLabel={sourceLabel} targetLabel={targetLabel} historyContent={groupContent} onSourceChange={onSourceChange} onChange={onChange} />
  if (value.template === 'legal.v1' && sourceValue.template === 'legal.v1') return <LegalTranslationFields sourceValue={sourceValue} value={value} sourceLabel={sourceLabel} targetLabel={targetLabel} onSourceChange={onSourceChange} onChange={onChange} onAddSection={() => onDraftChange(updateLegalSections(draft, (sections) => [...sections, { title: '', body: [''] }]))} onRemoveSection={(index) => onDraftChange(updateLegalSections(draft, (sections) => sections.filter((_, current) => current !== index)))} onAddParagraph={(index) => onDraftChange(updateLegalSections(draft, (sections) => sections.map((section, current) => current === index ? { ...section, body: [...section.body, ''] } : section)))} onRemoveParagraph={(sectionIndex, paragraphIndex) => onDraftChange(updateLegalSections(draft, (sections) => sections.map((section, current) => current === sectionIndex ? { ...section, body: section.body.filter((_, paragraph) => paragraph !== paragraphIndex) } : section)))} />
  return null
}

function LegacyHomeFields({ value }: { value: Extract<PageBody, { template: 'home.v1' }> }) {
  const { messages } = useLocale()
  const keys = ['heroTitle', 'heroSubtitle', 'newsTitle', 'moreNews', 'weeklyTitle', 'downloadWeekly', 'videosTitle', 'videosSubtitle', 'watchMore', 'aboutTitle', 'aboutBody', 'aboutCta', 'locationsTitle', 'mapLink'] as const
  return <section className="fixed-editor-card" id="home-banner"><h2>{messages.banner}</h2>{keys.map((key) => <Field key={key} label={messages[key]} value={value.data[key]} onChange={() => undefined} />)}</section>
}

function EditorOutline({ items }: { items: OutlineItem[] }) {
  const { messages } = useLocale()
  const [active, setActive] = useState(items[0]?.id ?? '')
  useEffect(() => { if (!items.some((item) => item.id === active)) setActive(items[0]?.id ?? '') }, [active, items])
  const jump = (id: string) => {
    setActive(id)
    const target = document.getElementById(id)
    if (!target) return
    const heading = target.matches('[tabindex],h2,h3') ? target : target.querySelector<HTMLElement>('h2,h3,legend') ?? target
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1
    heading.focus({ preventScroll: true })
    if (target.scrollIntoView) target.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  }
  const go = (event: MouseEvent<HTMLAnchorElement>, id: string) => { event.preventDefault(); jump(id) }
  return <><Select className="fixed-editor-jump" label={messages.jumpToSection} items={items} selectedKey={active} onSelectionChange={(id) => jump(String(id))} /><nav aria-label="Page outline" className="fixed-editor-outline">{items.map((item) => <a aria-current={active === item.id ? 'location' : undefined} href={`#${item.id}`} key={item.id} onClick={(event) => go(event, item.id)}>{item.label}</a>)}</nav></>
}

function outlineItems(draft: PageWriteInput, value: PageBody, messages: ReturnType<typeof useLocale>['messages']): OutlineItem[] {
  if (draft.pageTemplate === 'home.v2') return [{ id: 'home-banner', label: messages.banner }, { id: 'home-kingdom-joy', label: messages.kingdomJoy }, { id: 'home-about', label: messages.fixedPageAbout }, { id: 'home-locations', label: messages.locations }, { id: 'home-external-links', label: messages.externalLinks }]
  if (draft.pageTemplate === 'home.v1') return [{ id: 'home-banner', label: messages.banner }]
  if (draft.pageTemplate === 'about.v1') return [{ id: 'about-page-header', label: messages.contentPageTitle }, { id: 'about-vision', label: messages.visionIntro }, { id: 'about-scripture', label: messages.scriptureQuote.replace(' {number}', '') }, { id: 'about-history', label: messages.history }]
  if (value.template !== 'legal.v1') return []
  return [{ id: 'legal-page-header', label: messages.pageInformation }, ...value.data.sections.map((section, index) => ({ id: `legal-section-${index}`, label: section.title || messages.legalSection.replace('{number}', String(index + 1)) }))]
}

function pageDraft(item: ContentItem): PageWriteInput {
  const pageKey = item.pageKey
  if (!pageKey) throw new Error('Missing fixed page key.')
  const routePath = { home: '/', about: '/about', 'privacy-policy': '/privacy-policy', 'terms-of-use': '/terms-of-use' } as const
  const allowedTemplate = { home: ['home.v1', 'home.v2'], about: ['about.v1'], 'privacy-policy': ['legal.v1'], 'terms-of-use': ['legal.v1'] } as const
  if (item.routePath !== routePath[pageKey] || !allowedTemplate[pageKey].includes(item.pageTemplate as never)) throw new Error('Fixed page metadata does not match its key.')
  const translations = contentLocales.map((locale) => {
    const bodyJson = item.translations.find((translation) => translation.locale === locale)?.bodyJson
    if (!bodyJson || !('template' in bodyJson) || bodyJson.template !== item.pageTemplate) throw new Error(`Missing ${locale} page content.`)
    return { locale, bodyJson }
  })
  if (item.pageTemplate === 'home.v2') {
    if (!item.links || !item.locations || translations.some(({ bodyJson }) => bodyJson.template !== 'home.v2')) throw new Error('Missing Home v2 content.')
    return { pageKey: 'home', pageTemplate: 'home.v2', routePath: '/', indexable: item.indexable ?? true, bannerAssetId: item.bannerAssetId, links: structuredClone(item.links), locations: structuredClone(item.locations), translations: translations as HomePageWriteInputV2['translations'] }
  }
  return { pageKey, pageTemplate: item.pageTemplate, routePath: routePath[pageKey], indexable: item.indexable ?? true, translations } as PageWriteInput
}

function normalizeDraft(draft: PageWriteInput): PageWriteInput { return draft.pageTemplate === 'home.v2' ? { ...draft, locations: [...draft.locations].sort((left, right) => left.sortOrder - right.sortOrder) } : draft }
function updateLegalSections(draft: PageWriteInput, update: (sections: Extract<PageBody, { template: 'legal.v1' }>['data']['sections']) => Extract<PageBody, { template: 'legal.v1' }>['data']['sections']): PageWriteInput {
  if (draft.pageTemplate !== 'legal.v1') return draft
  return { ...draft, translations: draft.translations.map((translation) => ({ ...translation, bodyJson: { ...translation.bodyJson, data: { ...translation.bodyJson.data, sections: update(translation.bodyJson.data.sections) } } })) }
}
function legalValidationError(draft: PageWriteInput, message: string) { if (draft.pageTemplate !== 'legal.v1') return null; return draft.translations.some(({ bodyJson }) => bodyJson.data.sections.length === 0 || bodyJson.data.sections.some((section) => !section.title.trim() || section.body.length === 0 || section.body.some((paragraph) => !paragraph.trim()))) ? message : null }
function fixedPageTitle(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { return item.pageKey ? { home: messages.fixedPageHome, about: messages.fixedPageAbout, 'privacy-policy': messages.fixedPagePrivacy, 'terms-of-use': messages.fixedPageTerms }[item.pageKey] : messages.untitled }
function isPublicationPending(status: ContentItem['status']) { return status === 'publishing' || status === 'unpublishing' }
function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { if (item.isPublished && item.status === 'draft') return messages.draftChangesLive; return item.status === 'published' ? messages.publishedStatus : item.status === 'unpublished' ? messages.unpublishedStatus : item.status === 'publishing' ? messages.publishingStatus : item.status === 'unpublishing' ? messages.unpublishingStatus : messages.draftStatus }
function errorMessage(error: unknown, fallback: string) { return error instanceof Error && error.message ? error.message : fallback }
async function sha256(file: File) { const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('') }
function localeTabID(locale: string) { return `locale-tab-${locale}` }
function localePanelID(locale: string) { return `locale-panel-${locale}` }

function summarizeGroup(items: ContentItem[]): GroupSummary {
  return items.reduce((summary, item) => {
    if (item.status === 'pending_removal') summary.removals++
    else if (item.status === 'unpublished') return summary
    else if (!item.isPublished) summary.additions++
    else if (item.status === 'draft') summary.changes++
    if (!['pending_removal', 'unpublished'].includes(item.status) && item.translations.length !== contentLocales.length) summary.missingLocales++
    return summary
  }, { additions: 0, changes: 0, removals: 0, missingLocales: 0 })
}

function formatGroupDescription(template: string, page: string, summary: GroupSummary) {
  return template.replace('{page}', page).replace('{additions}', String(summary.additions)).replace('{changes}', String(summary.changes)).replace('{removals}', String(summary.removals))
}
