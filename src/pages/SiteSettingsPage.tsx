import { AlertDialog, Button, Dialog, Field, StatusBadge, Tabs, useToast } from '@hallelujahhomechurch/ui'
import { RotateCcw, Save, Send } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import { type SiteSettings, type SiteSettingsRevision, type SiteSettingsWriteInput } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'
import { contentLocales, localeMetadata, type ContentLocale } from '../preferences/preferences'

type Draft = SiteSettingsWriteInput
type LocaleDraft = SiteSettings['locales'][number]

export function SiteSettingsPage() {
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [settings, setSettings] = useState<SiteSettings | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [baseline, setBaseline] = useState<Draft | null>(null)
  const [selectedLocale, setSelectedLocale] = useState<ContentLocale>('zh-Hant')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [revisions, setRevisions] = useState<SiteSettingsRevision[]>([])
  const [revisionLoading, setRevisionLoading] = useState(false)
  const allowNavigation = useRef(false)
  const isDirty = useMemo(() => Boolean(draft && baseline && JSON.stringify(draft) !== JSON.stringify(baseline)), [baseline, draft])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void cmsApi.getSiteSettings(controller.signal).then(replaceSettings).catch((nextError) => {
      if (!controller.signal.aborted) setError(errorMessage(nextError, messages.loadSiteSettingsError))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [cmsApi, messages.loadSiteSettingsError])

  useEffect(() => {
    if (!isDirty) return
    const guard = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [isDirty])

  function replaceSettings(next: SiteSettings) {
    const nextDraft = normalizeDraft(next)
    setSettings(next)
    setDraft(nextDraft)
    setBaseline(structuredClone(nextDraft))
    setError(null)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!settings || !draft || !canWrite || !isDirty) return
    await run(() => cmsApi.saveSiteSettings(settings.version, normalizeDraft(draft)), messages.siteSettingsSaved, messages.saveSiteSettingsError)
  }

  async function changePublication(action: 'publish' | 'unpublish') {
    if (!settings || !canPublish || isDirty) return
    if (action === 'publish' ? settings.status === 'published' : settings.status === 'unpublished') return
    await run(
      () => action === 'publish' ? cmsApi.publishSiteSettings(settings.version) : cmsApi.unpublishSiteSettings(settings.version),
      action === 'publish' ? messages.siteSettingsPublished : messages.siteSettingsUnpublished,
      action === 'publish' ? messages.publishSiteSettingsError : messages.unpublishSiteSettingsError,
    )
  }

  async function run(request: () => Promise<SiteSettings>, success: string, fallback: string) {
    setPending(true)
    setError(null)
    try {
      replaceSettings(await request())
      toast.add({ message: success, tone: 'success' })
    } catch (nextError) {
      setError(errorMessage(nextError, fallback))
    } finally {
      setPending(false)
    }
  }

  async function loadRevisions() {
    setRevisionLoading(true)
    setError(null)
    try { setRevisions(await cmsApi.listSiteSettingsRevisions()) }
    catch (nextError) { setError(errorMessage(nextError, messages.loadRevisionError)) }
    finally { setRevisionLoading(false) }
  }

  async function restore(revision: number) {
    if (!settings || !canWrite || isDirty) return
    await run(() => cmsApi.restoreSiteSettingsRevision(revision, settings.version), messages.siteSettingsRestored, messages.restoreRevisionError)
  }

  const localeDraft = draft?.locales.find((item) => item.locale === selectedLocale)
  const updateLocale = (update: (current: LocaleDraft) => LocaleDraft) => setDraft((current) => current ? { ...current, locales: current.locales.map((item) => item.locale === selectedLocale ? update(item) : item) as Draft['locales'] } : current)

  if (loading) return <p>{messages.loading}</p>
  if (!settings || !draft || !localeDraft) return <div className="error-notice" role="alert">{error ?? messages.loadSiteSettingsError}</div>

  return (
    <section className="page-stack">
      <header className="editor-page-header">
        <div className="editor-title-group"><h1>{messages.siteSettings}</h1><StatusBadge tone={settings.status === 'published' ? 'success' : 'neutral'}>{settings.status === 'published' ? messages.publishedStatus : settings.status === 'unpublished' ? messages.unpublishedStatus : messages.draftStatus}</StatusBadge></div>
        <div className="editor-header-actions">
          <Dialog trigger={<Button aria-label={messages.revisions} variant="ghost" onPress={() => void loadRevisions()}><RotateCcw size={16} aria-hidden="true" />{messages.revisions}</Button>} title={messages.revisionHistory}>
            {revisionLoading ? <p>{messages.loadingRevisions}</p> : revisions.length ? revisions.map((revision) => <div className="revision-row" key={revision.revision}><span>{messages.version} {revision.revision}</span><Button variant="secondary" isDisabled={!canWrite || pending || isDirty} aria-label={`${messages.restoreRevision} ${revision.revision}`} onPress={() => void restore(revision.revision)}>{messages.restore}</Button></div>) : <p>{messages.noRevisions}</p>}
          </Dialog>
          <Button type="submit" form="site-settings-form" isDisabled={!canWrite || pending || !isDirty}><Save size={16} aria-hidden="true" />{messages.saveDraft}</Button>
          {settings.status !== 'published' ? <AlertDialog trigger={<Button variant="secondary" isDisabled={!canPublish || pending || isDirty}><Send size={16} aria-hidden="true" />{messages.publishChanges}</Button>} title={messages.publishSiteSettingsTitle} description={messages.publishSiteSettingsDescription} confirmLabel={messages.publishChanges} cancelLabel={messages.cancel} onConfirm={() => changePublication('publish')} /> : null}
          {settings.status !== 'unpublished' ? <AlertDialog trigger={<Button variant="danger" isDisabled={!canPublish || pending || isDirty}>{messages.unpublish}</Button>} title={messages.unpublishSiteSettingsTitle} description={messages.unpublishSiteSettingsDescription} confirmLabel={messages.unpublish} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => changePublication('unpublish')} /> : null}
        </div>
      </header>
      {error ? <div className="error-notice" role="alert">{error}</div> : null}
      <form id="site-settings-form" className="content-editor" onSubmit={(event) => void save(event)}>
        <fieldset className="content-editor-fields" disabled={!canWrite || pending}>
          <section className="content-editor-section">
            <h2>{messages.localizedSiteLayout}</h2>
            <Tabs label={messages.contentLocale} selectedKey={selectedLocale} onSelectionChange={(key) => setSelectedLocale(key as ContentLocale)} items={contentLocales.map((locale) => ({ id: locale, label: localeMetadata.find((item) => item.code === locale)?.nativeLabel ?? locale, content: locale === selectedLocale ? <LocaleFields value={localeDraft} messages={messages} onChange={updateLocale} /> : null }))} />
          </section>
          <section className="content-editor-section">
            <h2>{messages.externalLinks}</h2>
            <div className="content-fields">
              <Field label={messages.churchYoutubeUrl} value={draft.links.churchYoutube} onChange={(churchYoutube) => setDraft({ ...draft, links: { ...draft.links, churchYoutube } })} />
              <Field label={messages.churchFacebookUrl} value={draft.links.churchFacebook} onChange={(churchFacebook) => setDraft({ ...draft, links: { ...draft.links, churchFacebook } })} />
              <Field label={messages.musicYoutubeUrl} value={draft.links.musicYoutube} onChange={(musicYoutube) => setDraft({ ...draft, links: { ...draft.links, musicYoutube } })} />
            </div>
          </section>
        </fieldset>
      </form>
      <AlertDialog isOpen={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset() }} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }} />
    </section>
  )
}

function LocaleFields({ value, messages, onChange }: { value: LocaleDraft; messages: ReturnType<typeof useLocale>['messages']; onChange: (update: (current: LocaleDraft) => LocaleDraft) => void }) {
  const patch = (next: Partial<LocaleDraft>) => onChange((current) => ({ ...current, ...next }))
  const headerNames = { about: messages.aboutNavigation, news: messages.newsNavigation, 'literature-ministry': messages.literatureNavigation }
  const legalNames = { 'privacy-policy': messages.privacyNavigation, 'terms-of-use': messages.termsNavigation }
  return <div className="translation-fields">
    <div className="content-fields">
      <Field label={messages.siteName} value={value.siteName} onChange={(siteName) => patch({ siteName })} />
      <Field label={messages.englishName} value={value.englishName} onChange={(englishName) => patch({ englishName })} />
      <Field label={messages.copyrightHolder} value={value.copyrightHolder} onChange={(copyrightHolder) => patch({ copyrightHolder })} />
      <Field label={messages.allRightsReserved} value={value.allRightsReserved} onChange={(allRightsReserved) => patch({ allRightsReserved })} />
      <Field label={messages.seoTitleSuffix} value={value.seoTitleSuffix} onChange={(seoTitleSuffix) => patch({ seoTitleSuffix })} />
      <Field label={messages.seoDescriptionFallback} value={value.seoDescriptionFallback} onChange={(seoDescriptionFallback) => patch({ seoDescriptionFallback })} />
    </div>
    <FixedRows label={messages.headerNavigation} names={headerNames} rows={value.header} itemLabel={messages.navigationLabel} routeLabel={messages.route} visibleLabel={messages.visible} showLabel={messages.showNavigationItem} onChange={(header) => patch({ header: header as LocaleDraft['header'] })} />
    <FixedRows label={messages.legalNavigation} names={legalNames} rows={value.legal} itemLabel={messages.navigationLabel} routeLabel={messages.route} visibleLabel={messages.visible} showLabel={messages.showNavigationItem} onChange={(legal) => patch({ legal: legal as LocaleDraft['legal'] })} />
  </div>
}

function FixedRows({ label, names, rows, itemLabel, routeLabel, visibleLabel, showLabel, onChange }: { label: string; names: Record<string, string>; rows: Array<{ key: string; label: string; href: string; visible: boolean }>; itemLabel: string; routeLabel: string; visibleLabel: string; showLabel: string; onChange: (rows: Array<{ key: string; label: string; href: string; visible: boolean }>) => void }) {
  return <fieldset className="content-editor-section" aria-label={label}><legend><h3>{label}</h3></legend>{rows.map((row, index) => <div className="content-fields" data-fixed-row key={row.key}><Field label={itemLabel.replace('{item}', names[row.key])} value={row.label} onChange={(next) => onChange(rows.map((item, itemIndex) => itemIndex === index ? { ...item, label: next } : item))} /><Field isReadOnly label={routeLabel} value={row.href} /><label className="content-checkbox"><input type="checkbox" checked={row.visible} aria-label={showLabel.replace('{item}', names[row.key])} onChange={(event) => onChange(rows.map((item, itemIndex) => itemIndex === index ? { ...item, visible: event.target.checked } : item))} /><span>{visibleLabel}</span></label></div>)}</fieldset>
}

function errorMessage(error: unknown, fallback: string) { return error instanceof Error && error.message ? error.message : fallback }

function normalizeDraft(value: Pick<SiteSettings, 'locales' | 'links'>): Draft {
  const locales = structuredClone(value.locales).map((locale) => ({
    ...locale,
    header: (['about', 'news', 'literature-ministry'] as const).map((key) => locale.header.find((item) => item.key === key)!),
    legal: (['privacy-policy', 'terms-of-use'] as const).map((key) => locale.legal.find((item) => item.key === key)!),
  })) as Draft['locales']
  return { locales, links: structuredClone(value.links) }
}
