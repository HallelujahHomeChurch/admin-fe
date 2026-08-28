import { AlertDialog, Button, Dialog, StatusBadge, Tabs, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, CloudOff, RotateCcw, Save, Send } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { startBoundedPolling } from '../../lib/bounded-polling'
import type { ContentItem, ContentRevision, PageContent, PageWriteInput } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { contentLocales, localeMetadata, type ContentLocale } from '../../preferences/preferences'
import { AboutFields } from './AboutFields'
import { HomeFields } from './HomeFields'
import { LegalFields } from './LegalFields'

export function PageEditorPage() {
  const { contentId } = useParams<{ contentId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [item, setItem] = useState<ContentItem | null>(null)
  const [draft, setDraft] = useState<PageWriteInput | null>(null)
  const [baseline, setBaseline] = useState<PageWriteInput | null>(null)
  const [selectedLocale, setSelectedLocale] = useState<ContentLocale>('zh-Hant')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [revisions, setRevisions] = useState<ContentRevision[]>([])
  const [loadingRevisions, setLoadingRevisions] = useState(false)
  const allowNavigation = useRef(false)
  const loadSequence = useRef(0)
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
      setError(errorMessage(nextError, messages.loadContentItemError.replace('{module}', messages.pages)))
    }
  }, [messages.loadContentItemError, messages.pages])

  useEffect(() => {
    if (!contentId) return
    const controller = new AbortController()
    const sequence = ++loadSequence.current
    setItem(null)
    setDraft(null)
    setBaseline(null)
    setError(null)
    setRevisions([])
    setLoadingRevisions(false)
    setPending(false)
    setSelectedLocale('zh-Hant')
    setLoading(true)
    void cmsApi.getContent('pages', contentId, controller.signal).then((next) => {
      if (!controller.signal.aborted && sequence === loadSequence.current) replaceItem(next)
    }).catch((nextError) => {
      if (!controller.signal.aborted && sequence === loadSequence.current) setError(errorMessage(nextError, messages.loadContentItemError.replace('{module}', messages.pages)))
    }).finally(() => {
      if (!controller.signal.aborted && sequence === loadSequence.current) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, contentId, messages.loadContentItemError, messages.pages, replaceItem])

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
      poll: async (signal) => {
        const next = await cmsApi.getContent('pages', pollingID, signal)
        replaceItem(next)
        return isPublicationPending(next.status)
      },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, messages.refreshPublicationError, pollingID, pollingStatus, replaceItem])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!item || !draft || !canWrite || !isDirty) return
    const validation = legalValidationError(draft, messages.legalRequired)
    if (validation) { setError(validation); return }
    await run(() => cmsApi.updatePage(item.id, item.version, draft), messages.saveDraftSuccess, messages.saveDraftError)
  }

  async function changePublication(action: 'publish' | 'unpublish') {
    if (!item || !canPublish || isDirty) return
    await run(
      () => action === 'publish' ? cmsApi.publishContent('pages', item.id, item.version) : cmsApi.unpublishContent('pages', item.id, item.version),
      action === 'publish' ? messages.publishedSuccess : messages.unpublishedSuccess,
      action === 'publish' ? messages.publishContentError : messages.unpublishContentError,
    )
  }

  async function run(request: () => Promise<ContentItem>, success: string, fallback: string) {
    const sequence = loadSequence.current
    setPending(true)
    setError(null)
    try {
      const next = await request()
      if (sequence !== loadSequence.current) return
      replaceItem(next)
      toast.add({ message: success, tone: 'success' })
    } catch (nextError) {
      if (sequence === loadSequence.current) setError(errorMessage(nextError, fallback))
    } finally {
      if (sequence === loadSequence.current) setPending(false)
    }
  }

  async function loadRevisions() {
    if (!item) return
    const sequence = loadSequence.current
    setLoadingRevisions(true)
    setError(null)
    try { const next = await cmsApi.listContentRevisions('pages', item.id); if (sequence === loadSequence.current) setRevisions(next) }
    catch (nextError) { if (sequence === loadSequence.current) setError(errorMessage(nextError, messages.loadRevisionError)) }
    finally { if (sequence === loadSequence.current) setLoadingRevisions(false) }
  }

  async function restore(revision: number) {
    if (!item || !canWrite || isDirty) return
    await run(() => cmsApi.restoreContentRevision('pages', item.id, revision, item.version), messages.revisionRestored.replace('{version}', String(revision)), messages.restoreRevisionError)
  }

  const translation = draft?.translations.find((current) => current.locale === selectedLocale)
  const updateContent = (bodyJson: PageContent) => setDraft((current) => current ? { ...current, translations: current.translations.map((value) => value.locale === selectedLocale ? { ...value, bodyJson } : value) } as PageWriteInput : current)

  if (loading) return <p>{messages.loadingContent}</p>
  if (!item || !draft || !translation) return <div className="error-notice" role="alert">{error ?? messages.loadContentItemError.replace('{module}', messages.pages)}</div>

  const title = item.pageKey ? { home: messages.fixedPageHome, about: messages.fixedPageAbout, 'privacy-policy': messages.fixedPagePrivacy, 'terms-of-use': messages.fixedPageTerms }[item.pageKey] : messages.untitled
  return <section className="page-stack">
    <header className="editor-page-header">
      <Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/content/pages')}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button>
      <div className="editor-title-group"><h1>{title}</h1><StatusBadge tone={item.isPublished ? 'success' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge></div>
      <div className="editor-header-actions">
        <Dialog trigger={<Button aria-label={messages.revisions} type="button" variant="ghost" onPress={() => void loadRevisions()}><RotateCcw size={16} aria-hidden="true" />{messages.revisions}</Button>} title={messages.revisionHistory}>
          {loadingRevisions ? <p>{messages.loadingRevisions}</p> : revisions.length ? revisions.map((revision) => <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{canWrite ? <Button aria-label={`Restore revision ${revision.version}`} variant="secondary" isDisabled={pending || isDirty} onPress={() => void restore(revision.version)}>{messages.restore}</Button> : null}</div>) : <p>{messages.noRevisions}</p>}
        </Dialog>
        {canWrite ? <Button type="submit" form="page-editor-form" isDisabled={pending || !isDirty}><Save size={16} aria-hidden="true" />{messages.saveDraft}</Button> : null}
        {canPublish && !isPublicationPending(item.status) && item.status !== 'published' ? <AlertDialog trigger={<Button type="button" variant="secondary" isDisabled={pending || isDirty}><Send size={16} aria-hidden="true" />{item.isPublished ? messages.publishChanges : messages.publish}</Button>} title={item.isPublished ? messages.publishChangesTitle : messages.publishContentTitle} description={item.isPublished ? messages.publishChangesDescription : messages.publishContentDescription} confirmLabel={item.isPublished ? messages.publishChanges : messages.publish} cancelLabel={messages.cancel} onConfirm={() => changePublication('publish')} /> : null}
        {canPublish && item.isPublished && !isPublicationPending(item.status) ? <AlertDialog trigger={<Button type="button" variant="danger" isDisabled={pending || isDirty}><CloudOff size={16} aria-hidden="true" />{messages.unpublish}</Button>} title={messages.unpublishLiveTitle} description={messages.unpublishLiveDescription} confirmLabel={messages.unpublish} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => changePublication('unpublish')} /> : null}
      </div>
    </header>
    {error ? <div className="error-notice" role="alert">{error}</div> : null}
    <form id="page-editor-form" className="content-editor" onSubmit={(event) => void save(event)}>
      <fieldset className="content-editor-fields" disabled={!canWrite || pending}>
        <section className="content-editor-section">
          <h2>{messages.contentSection}</h2>
          <Tabs label={messages.contentLocale} selectedKey={selectedLocale} onSelectionChange={(key) => setSelectedLocale(key as ContentLocale)} items={contentLocales.map((locale) => ({ id: locale, label: localeMetadata.find((metadata) => metadata.code === locale)!.nativeLabel, content: locale === selectedLocale ? <TemplateFields key={`${item.id}-${item.version}-${locale}`} value={translation.bodyJson!} onChange={updateContent} /> : null }))} />
        </section>
      </fieldset>
    </form>
    <AlertDialog isOpen={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset() }} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }} />
  </section>
}

function TemplateFields({ value, onChange }: { value: PageContent; onChange: (value: PageContent) => void }) {
  if (value.template === 'home.v1') return <HomeFields value={value} onChange={onChange} />
  if (value.template === 'about.v1') return <AboutFields value={value} onChange={onChange} />
  return <LegalFields value={value} onChange={onChange} />
}

function pageDraft(item: ContentItem): PageWriteInput {
  const pageKey = item.pageKey
  if (!pageKey) throw new Error('Missing fixed page key.')
  const metadata = {
    home: { pageTemplate: 'home.v1', routePath: '/' },
    about: { pageTemplate: 'about.v1', routePath: '/about' },
    'privacy-policy': { pageTemplate: 'legal.v1', routePath: '/privacy-policy' },
    'terms-of-use': { pageTemplate: 'legal.v1', routePath: '/terms-of-use' },
  } as const
  const expected = metadata[pageKey]
  if (item.pageTemplate !== expected.pageTemplate || item.routePath !== expected.routePath) throw new Error('Fixed page metadata does not match its key.')
  const translations = contentLocales.map((locale) => {
    const bodyJson = item.translations.find((translation) => translation.locale === locale)?.bodyJson
    if (!bodyJson || bodyJson.template !== expected.pageTemplate) throw new Error(`Missing ${locale} page content.`)
    return { locale, bodyJson }
  })
  return { pageKey, pageTemplate: expected.pageTemplate, routePath: expected.routePath, indexable: item.indexable ?? true, translations } as PageWriteInput
}

function legalValidationError(draft: PageWriteInput, message: string) {
  if (draft.pageTemplate !== 'legal.v1') return null
  return draft.translations.some(({ bodyJson }) => bodyJson.data.sections.length === 0 || bodyJson.data.sections.some((section) => !section.title.trim() || section.body.length === 0 || section.body.some((paragraph) => !paragraph.trim())))
    ? message
    : null
}

function isPublicationPending(status: ContentItem['status']) { return status === 'publishing' || status === 'unpublishing' }
function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { if (item.isPublished && item.status === 'draft') return messages.draftChangesLive; return item.status === 'published' ? messages.publishedStatus : item.status === 'unpublished' ? messages.unpublishedStatus : item.status === 'publishing' ? messages.publishingStatus : item.status === 'unpublishing' ? messages.unpublishingStatus : messages.draftStatus }
function errorMessage(error: unknown, fallback: string) { return error instanceof Error && error.message ? error.message : fallback }
