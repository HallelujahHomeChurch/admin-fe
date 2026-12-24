import { useReleaseHold } from '../lib/use-release-hold'
import { NoFilterMatches } from '../components/patterns/NoFilterMatches'
import { AlertDialog, Button, DataTableFrame, Field, PaginationBar, Select, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Copy, Pencil, Plus, RefreshCw, Save, Send } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { CmsApiError } from '../lib/cms-api'
import { useAuth } from '../auth/auth-context'
import { AdminListPageLayout } from '../components/patterns'
import { CampaignDeliveryFields } from '../components/CampaignDeliveryFields'
import { CampaignTranslationSection } from '../components/CampaignTranslationSection'
import { TemplateSelectorDialog } from '../components/TemplateSelectorDialog'
import { hasPermission } from '../lib/access-control'
import { notificationCommands, validateCampaignTarget, type NotificationTarget, type NotificationTemplate } from '../lib/campaign-contract'
import { cleanCampaignTranslations, fillBlankCampaignZhHans } from '../lib/campaign-click-behavior'
import { campaignPollDelay } from '../lib/campaign-polling'
import type { BulletinIssue, BulletinNotificationPreview, BulletinSeries, Campaign, CampaignDelivery, CampaignDeliveryPage, CampaignInput, CampaignStatus, NotificationSummary } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'

const PAGE_SIZE = 20
type CampaignSort = 'name' | 'status' | 'deliveryResult' | 'updatedAt'
type DeliverySort = 'recipient' | 'channel' | 'locale' | 'status' | 'attempts' | 'failure'
const emptyInput = (): CampaignInput => ({ name: '', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], translations: { 'zh-Hant': { subject: '', body: '' } } })

export function CampaignsPage() {
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const navigate = useNavigate()
  const canWrite = hasPermission(profile, 'campaigns:write')
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const query = params.get('q')?.trim() ?? ''
  const sort = campaignSort(params.get('sort'))
  const direction = params.get('direction') === 'asc' ? 'asc' : 'desc'
  const [items, setItems] = useState<NotificationSummary[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  const [templateOpen, setTemplateOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(false)
    void cmsApi.listNotificationSummaries(page, PAGE_SIZE, query, controller.signal, sort, direction).then((result) => {
      if (!active) return
      setItems(result.items)
      setTotal(result.total)
      const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
      if (page > lastPage) setCampaignPage(params, setParams, lastPage, true)
    }).catch((cause) => { if (active && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [cmsApi, direction, page, params, query, reload, setParams, sort])

  const changeSort = (key: CampaignSort, firstDirection: 'asc' | 'desc' = 'asc') => { const next = new URLSearchParams(params); next.set('sort', key); next.set('direction', sort === key ? (direction === 'asc' ? 'desc' : 'asc') : firstDirection); next.delete('page'); setParams(next, { replace: true }) }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return (
    <>
      <AdminListPageLayout
        title={messages.newsletters}
        countLabel={`${total} ${messages.items}`}
        headerActions={canWrite ? <Button aria-label={messages.createNewsletter} className="mobile-icon-action" onPress={() => hasPermission(profile, 'campaigns:send') ? setTemplateOpen(true) : navigate('/campaigns/new')}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.create}</span></Button> : null}
        notices={error ? <div className="error-notice" role="alert"><span>{messages.loadNewslettersError}</span><Button variant="secondary" onPress={() => setReload((value) => value + 1)}>{messages.retry}</Button></div> : null}
      >
        <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${total} ${messages.items}`} page={page} totalPages={pages} onPageChange={(next) => setCampaignPage(params, setParams, next)} labels={{ previous: messages.previous, next: messages.next }} />}>
          <table className="data-table" aria-busy={loading}><thead><tr><SortableColumnHeader direction={sort === 'name' ? direction : undefined} onSort={() => changeSort('name')}>{messages.newsletterName}</SortableColumnHeader><th data-sort-excluded="channel">{messages.channel}</th><SortableColumnHeader direction={sort === 'status' ? direction : undefined} onSort={() => changeSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sort === 'deliveryResult' ? direction : undefined} onSort={() => changeSort('deliveryResult', 'desc')}>{messages.deliveryResult}</SortableColumnHeader><SortableColumnHeader direction={sort === 'updatedAt' ? direction : undefined} onSort={() => changeSort('updatedAt', 'desc')}>{messages.recentlyUpdated}</SortableColumnHeader><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{messages.selectItem}</span></th></tr></thead>
            <tbody>{items.map((item) => <tr key={item.key}><td data-column-kind="primary"><Link className="table-row-action" to={`/campaigns/${item.primaryCampaignId}`}>{item.name}</Link></td><td>{summaryChannelLabel(item, messages)}</td><td><StatusBadge tone={notificationTone(item.status)}>{notificationStatusLabel(item.status, messages)}</StatusBadge></td><td>{item.deliverySummary.sent} / {item.deliverySummary.total}</td><td>{formatDate(item.updatedAt, locale)}</td><td className="data-table-actions"><Link className="table-icon-action" to={`/campaigns/${item.primaryCampaignId}`} aria-label={messages.selectItem}><Pencil size={16} aria-hidden="true" /></Link></td></tr>)}{!loading && !error && items.length === 0 ? <tr><td className="empty-table-cell" colSpan={6}>{query ? <NoFilterMatches filters={['q']} /> : messages.noContent}</td></tr> : null}</tbody>
          </table>
        </DataTableFrame>
      </AdminListPageLayout>
      <TemplateSelectorDialog canReadBulletins={hasPermission(profile, 'cms:bulletins:read')} isOpen={templateOpen} onOpenChange={setTemplateOpen} onSelect={(template) => { setTemplateOpen(false); navigate(`/campaigns/new?template=${template}`) }} />
    </>
  )
}

export function CampaignEditorPage() {
  const { campaignId } = useParams<{ campaignId: string }>()
  const [params] = useSearchParams()
  const template = notificationTemplate(params.get('template'))
  if ((!campaignId || campaignId === 'new') && template) return <NotificationComposer key={template} template={template} />
  return <CampaignDraftEditorPage key={campaignId} />
}

function CampaignDraftEditorPage() {
  const { campaignId } = useParams<{ campaignId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const isCreating = !campaignId || campaignId === 'new'
  const canWrite = hasPermission(profile, 'campaigns:write')
  const canSend = hasPermission(profile, 'campaigns:send')
  const canReadUsers = hasPermission(profile, 'users:read')
  const canReadRoles = canReadUsers || hasPermission(profile, 'rbac:read')
  const [item, setItem] = useState<Campaign | null>(null)
  const [draft, setDraft] = useState<CampaignInput>(emptyInput)
  const [baseline, setBaseline] = useState<CampaignInput>(emptyInput)
  const [selectedLocale, setSelectedLocale] = useState('zh-Hant')
  const [loading, setLoading] = useState(!isCreating)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deliveries, setDeliveries] = useState<CampaignDeliveryPage | null>(null)
  const [deliveryPage, setDeliveryPage] = useState(1)
  const [deliverySort, setDeliverySort] = useState<DeliverySort>('recipient')
  const [deliveryDirection, setDeliveryDirection] = useState<'asc' | 'desc'>('asc')
  const [siblings, setSiblings] = useState<Campaign[] | null>(null)
  const [siblingReload, setSiblingReload] = useState(0)
  const loadErrorRef = useRef(messages.loadNewslettersError)
  useEffect(() => { loadErrorRef.current = messages.loadNewslettersError }, [messages.loadNewslettersError])
  const allowNavigation = useRef(false)
  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [baseline, draft])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)
  const editable = canWrite && (isCreating || item?.status === 'draft')
  const sourceDirty = JSON.stringify(draft.translations['zh-Hant'] ?? {}) !== JSON.stringify(baseline.translations['zh-Hant'] ?? {})
  const itemStatus = item?.status

  // A bulletin retry is not reconciled until both independent reads have finished.
  const pendingRetryReads = useRef(new Set<'siblings' | 'deliveries'>())
  const [readProblem, setReadProblem] = useState<'queuedRefreshError' | 'retryUnknown' | 'loadNewslettersError' | null>(null)
  useEffect(() => {
    if (isCreating || !campaignId) { setLoading(false); return }
    let active = true
    setLoading(true)
    void cmsApi.getCampaign(campaignId).then((value) => {
      if (!active) return
      setItem(value)
      const input = inputFromCampaign(value)
      setDraft(input); setBaseline(input)
    }).catch(() => { if (active) setError(loadErrorRef.current) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [campaignId, cmsApi, isCreating])

  const bulletinIssueId = item?.source?.kind === 'bulletin' ? item.source.issueId : undefined
  const bulletinGeneration = item?.source?.kind === 'bulletin' ? item.source.notificationGeneration : undefined
  useEffect(() => {
    if (!bulletinIssueId || bulletinGeneration === undefined) { setSiblings(null); return }
    const controller = new AbortController()
    let active = true
    setSiblings(null)
    void (async () => {
      const campaigns: Campaign[] = []
      for (let page = 1; ; page++) {
        const result = await cmsApi.listCampaigns(page, PAGE_SIZE, '', controller.signal, bulletinIssueId)
        campaigns.push(...result.items)
        if (campaigns.length >= result.total || result.items.length === 0) break
      }
      if (active) {
        setSiblings(campaigns.filter((campaign) => campaign.source?.notificationGeneration === bulletinGeneration))
        pendingRetryReads.current.delete('siblings')
      }
    })().catch(() => {
      if (active && !controller.signal.aborted) setReadProblem(pendingRetryReads.current.size ? 'queuedRefreshError' : 'loadNewslettersError')
    })
    return () => { active = false; controller.abort() }
  }, [bulletinGeneration, bulletinIssueId, cmsApi, messages.loadNewslettersError, siblingReload])

  useEffect(() => {
    if (saving || readProblem || !campaignId || isCreating || !itemStatus || itemStatus === 'draft') return
    let active = true
    let timer: number | undefined
    let attempt = 0
    const refresh = async () => {
      try {
        if (!active) return
        const result = await cmsApi.listCampaignDeliveries(campaignId, deliveryPage, PAGE_SIZE, deliverySort, deliveryDirection)
        if (!active) return
        const status = result.campaignStatus ?? itemStatus
        setDeliveries(result)
        setItem(current => current ? { ...current, status, deliverySummary: result.summary } : current)
        pendingRetryReads.current.delete('deliveries')
        if (active && (status === 'queued' || status === 'sending')) {
          timer = window.setTimeout(() => void refresh(), campaignPollDelay(attempt++))
        }
      } catch {
        if (active) setReadProblem(pendingRetryReads.current.size ? 'queuedRefreshError' : 'loadNewslettersError')
      }
    }
    void refresh()
    return () => { active = false; if (timer) window.clearTimeout(timer) }
  }, [campaignId, deliveryPage, isCreating, itemStatus, cmsApi, deliverySort, deliveryDirection, saving, readProblem])

  useReleaseHold(isDirty || saving)
  useEffect(() => { if (!isDirty) return; const guard = (event: BeforeUnloadEvent) => event.preventDefault(); window.addEventListener('beforeunload', guard); return () => window.removeEventListener('beforeunload', guard) }, [isDirty])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const targetError = validateCampaignTarget(draft)
    if (targetError) { setError(targetErrorMessage(targetError, messages)); return }
    setSaving(true); setError(null)
    try {
      const value = isCreating ? await cmsApi.createCampaign(cleanInput(draft)) : await cmsApi.updateCampaign(item!.id, cleanInput(draft))
      toast.add({ message: messages.newsletterSaved, tone: 'success' })
      if (isCreating) {
        allowNavigation.current = true
        navigate(`/campaigns/${value.id}`, { replace: true })
        return
      }
      setItem(value)
      const input = inputFromCampaign(value)
      setDraft(input); setBaseline(input)
    } catch { setError(messages.saveNewsletterError) } finally { setSaving(false) }
  }

  async function send() {
    if (!item || !canSend) return
    setSaving(true); setError(null)
    try { const value = await cmsApi.sendCampaign(item.id); setItem(value); toast.add({ message: messages.newsletterQueued, tone: 'success' }) }
    catch { setError(messages.sendNewsletterError) } finally { setSaving(false) }
  }

  async function duplicate() {
    if (!item || !canWrite) return
    setSaving(true); setError(null)
    try {
      const copy = await cmsApi.createCampaign({ ...inputFromCampaign(item), name: `${item.name} - Copy` })
      toast.add({ message: messages.campaignDuplicated, tone: 'success' })
      allowNavigation.current = true
      navigate(`/campaigns/${copy.id}`)
    } catch { setError(messages.saveNewsletterError) } finally { setSaving(false) }
  }

  async function refreshResults(queued = false) {
    if (!item) return
    setSaving(true)
    try {
      const refreshed = await cmsApi.getCampaign(item.id)
      setItem(refreshed)
      setDeliveries(null)
      setSiblings(null)
      setDeliveryPage(1)
      setSiblingReload(value => value + 1)
      setReadProblem(null)
      if (queued) toast.add({ message: messages.retryQueued, tone: 'success' })
    } catch {
      setReadProblem(previous => queued ? 'queuedRefreshError' : previous ?? 'loadNewslettersError')
    } finally { setSaving(false) }
  }

  async function retryFailed(target = item) {
    if (!target || !item || !canSend || saving || readProblem) return
    setSaving(true)
    setError(null)
    try {
      await cmsApi.retryFailedCampaignDeliveries(target.id)
    } catch (cause) {
      if (cause instanceof CmsApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408) setError(messages.sendNewsletterError)
      else setReadProblem('retryUnknown')
      setSaving(false)
      return
    }
    pendingRetryReads.current.add('deliveries')
    if (bulletinIssueId && bulletinGeneration !== undefined) pendingRetryReads.current.add('siblings')
    await refreshResults(true)
  }

  const leave = () => navigate('/campaigns')
  return <section className="page-stack">
    <header className="editor-page-header admin-context-header"><Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={leave}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button><div className="editor-title-group"><h1>{isCreating ? messages.createNewsletter : item?.name ?? messages.newsletters}</h1>{item ? <StatusBadge tone={campaignTone(item.status)}>{campaignStatusLabel(item.status, messages)}</StatusBadge> : null}</div><div className="editor-header-actions">{canWrite && item && item.status !== 'draft' ? <Button aria-label={messages.duplicateCampaign} className="mobile-icon-action" variant="secondary" isDisabled={saving} onPress={() => void duplicate()}><Copy size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.duplicateCampaign}</span></Button> : null}{editable ? <Button aria-label={messages.saveDraft} className="mobile-icon-action" type="submit" form="campaign-form" isDisabled={!isDirty || saving}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button> : null}{canSend && item?.status === 'draft' ? <AlertDialog trigger={<Button aria-label={messages.sendNewsletter} className="mobile-icon-action" variant="primary" isDisabled={isDirty || saving}><Send size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.sendNewsletter}</span></Button>} title={messages.sendNewsletterTitle} description={deliveryScope([inputFromCampaign(item)], messages) + ' · ' + messages.sendScope} confirmLabel={messages.sendNewsletter} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={send} /> : null}</div></header>
    {error ? <div className="error-notice" role="alert">{error}</div> : null}
    {readProblem ? <div className="error-notice" role="alert">
      <span>{messages[readProblem]}</span>
      <Button variant="secondary" isDisabled={saving} onPress={() => void refreshResults()}>{messages.refreshResults}</Button>
    </div> : null}
    {loading ? <p>{messages.loading}</p> : item && item.status !== 'draft' ? <CampaignResults item={item} siblings={siblings} deliveries={deliveries} page={deliveryPage} sort={deliverySort} direction={deliveryDirection} onSort={(key, first = 'asc') => { setDeliverySort(key); setDeliveryDirection(key === deliverySort ? (deliveryDirection === 'asc' ? 'desc' : 'asc') : first); setDeliveryPage(1) }} onPageChange={setDeliveryPage} onRetry={retryFailed} canSend={canSend && deliveries !== null && !readProblem && (!bulletinIssueId || siblings !== null)} saving={saving} /> : <form id="campaign-form" className="campaign-editor" onSubmit={(event) => void save(event)}><fieldset className="content-editor-fields campaign-editor-layout" disabled={!editable}><div className="campaign-editor-sidebar"><section className="content-editor-section campaign-editor-basics campaign-editor-card"><h2>{messages.basicSettings}</h2><div className="content-fields"><Field isRequired maxLength={120} label={messages.newsletterName} description={messages.newsletterNameHint} value={draft.name} onChange={(name) => setDraft({ ...draft, name })} /><CampaignDeliveryFields value={draft} onChange={(target) => setDraft({ ...draft, ...target })} canManageRoles={canReadRoles} canManageUsers={canReadUsers} /></div></section></div><CampaignTranslationSection resourceId={item?.id} version={item?.version} channel={draft.channel} translations={draft.translations} hasSavedSource={Boolean(item?.translations['zh-Hant']?.subject.trim() || item?.translations['zh-Hant']?.body.trim())} sourceDirty={sourceDirty} canWrite={editable} selectedLocale={selectedLocale} onSelectedLocaleChange={setSelectedLocale} onChange={(update) => setDraft((current) => ({ ...current, translations: update(current.translations) }))} preview={(id, version, locale, replaceExisting) => cmsApi.previewCampaignTranslation(id, version, locale, replaceExisting)} /></fieldset></form>}
    <AlertDialog isOpen={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset() }} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }} />
  </section>
}

function deliveryScope(commands: ReadonlyArray<{ channel: string; audienceType: string }>, messages: ReturnType<typeof useLocale>['messages']) {
  const audience: Record<string, string> = {
    newsletter: messages.newsletterSubscribers,
    all: messages.allPushSubscribers,
    bulletin_members: messages.bulletinMembers,
    role: messages.roleAudience,
    users: messages.selectedUsers,
  }
  return commands.map(command => (command.channel === 'email' ? messages.emailChannel : messages.webPushChannel)
    + ' · ' + audience[command.audienceType]).join(' / ')
}

function NotificationComposer({ template }: { template: NotificationTemplate }) {
  const { profile } = useAuth()
  const { messages } = useLocale()
  if (!hasPermission(profile, 'campaigns:write') || !hasPermission(profile, 'campaigns:send')
      || (template !== 'custom' && !hasPermission(profile, 'cms:bulletins:read'))) {
    return <section className="page-stack"><h1>{messages.accessDenied}</h1><Link to="/campaigns">{messages.back}</Link></section>
  }
  return template === 'custom' ? <CustomNotificationComposer /> : <BulletinNotificationComposer series={template === 'weekly_bulletin_general' ? 'general' : 'children'} />
}

function CustomNotificationComposer() {
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const canReadUsers = hasPermission(profile, 'users:read')
  const canReadRoles = canReadUsers || hasPermission(profile, 'rbac:read')
  const [target, setTarget] = useState<NotificationTarget>({ channel: 'both', audienceType: 'newsletter', roleId: '', userIds: [] })
  const [name, setName] = useState('')
  const [translations, setTranslations] = useState<CampaignInput['translations']>({ 'zh-Hant': { subject: '', body: '' } })
  const [selectedLocale, setSelectedLocale] = useState('zh-Hant')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = useRef<string | null>(null)
  const sent = useRef(false)
  const dirty = Boolean(name || Object.values(translations).some(value => value.subject || value.body)
    || target.audienceType !== 'newsletter' || target.channel !== 'both')
  useReleaseHold(dirty || saving)
  const blocker = useBlocker(() => dirty && !sent.current)
  useEffect(() => {
    if (!dirty) return
    const guard = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  const cleaned = cleanCampaignTranslations(target.channel === 'web_push' ? 'web_push' : 'email', fillBlankCampaignZhHans(translations))
  const valid = Boolean(name.trim() && Object.keys(cleaned).length && !validateCampaignTarget(target))

  async function submit() {
    if (!valid || saving) return
    setSaving(true); setError(null)
    try {
      key.current ??= crypto.randomUUID()
      await cmsApi.submitCustomNotifications({ name: name.trim(), notifications: notificationCommands(target, cleaned) }, key.current)
      sent.current = true
      key.current = null
      toast.add({ message: messages.newsletterQueued, tone: 'success' })
      navigate('/campaigns')
    } catch { setError(messages.sendNewsletterError) } finally { setSaving(false) }
  }

  return <section className="page-stack">
    <header className="editor-page-header admin-context-header"><Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/campaigns')}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button><div className="editor-title-group"><h1>{messages.blankNotification}</h1></div><AlertDialog trigger={<Button variant="primary" isDisabled={!valid || saving}><Send size={16} aria-hidden="true" />{messages.sendNewsletter}</Button>} title={messages.sendNewsletterTitle} description={deliveryScope(notificationCommands(target, cleaned), messages) + ' · ' + messages.sendScope} confirmLabel={messages.sendNewsletter} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={submit} /></header>
    {error ? <div className="error-notice" role="alert">{error}</div> : null}
    <div className="campaign-editor"><fieldset className="content-editor-fields campaign-editor-layout" disabled={saving}><div className="campaign-editor-sidebar"><section className="content-editor-section campaign-editor-basics campaign-editor-card"><h2>{messages.basicSettings}</h2><div className="content-fields"><Field isRequired maxLength={120} label={messages.newsletterName} description={messages.newsletterNameHint} value={name} onChange={setName} /><CampaignDeliveryFields value={target} onChange={setTarget} canManageRoles={canReadRoles} canManageUsers={canReadUsers} allowBoth /></div></section></div><CampaignTranslationSection channel={target.channel === 'web_push' ? 'web_push' : 'email'} translations={translations} hasSavedSource={false} sourceDirty canWrite selectedLocale={selectedLocale} onSelectedLocaleChange={setSelectedLocale} onChange={(update) => setTranslations(update)} preview={() => Promise.reject(new Error('unavailable'))} /></fieldset></div>
    <AlertDialog isOpen={blocker.state === 'blocked'} onOpenChange={open => { if (!open && blocker.state === 'blocked') blocker.reset() }}
      title={messages.discardChangesTitle} description={messages.unsavedChangesDescription}
      confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing}
      onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }} />
  </section>
}

function BulletinNotificationComposer({ series }: { series: BulletinSeries }) {
  const navigate = useNavigate()
  const { cmsApi } = useAuth()
  const { locale, messages } = useLocale()
  const toast = useToast()
  const [issues, setIssues] = useState<BulletinIssue[]>([])
  const [issueId, setIssueId] = useState('')
  const [preview, setPreview] = useState<BulletinNotificationPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = useRef<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void cmsApi.listBulletins({ pageSize: 100, status: 'published', signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return
      const available = result.data.filter((issue) => issue.versions.some((version) => version.series === series && version.status === 'published'))
      setIssues(available)
      if (available.length === 1) setIssueId(available[0].id)
    }).catch((cause) => { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError(messages.loadBulletinsError) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [cmsApi, messages.loadBulletinsError, series])

  useEffect(() => {
    setPreview(null); setError(null); key.current = null
    if (!issueId) return
    const controller = new AbortController()
    setLoading(true)
    void cmsApi.previewBulletinNotification(issueId, series, controller.signal).then(value => { if (!controller.signal.aborted) setPreview(value) }).catch((cause) => { if (!controller.signal.aborted && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(messages.loadBulletinsError) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [cmsApi, issueId, messages.loadBulletinsError, series])

  async function submit() {
    if (!issueId || !preview || saving) return
    setSaving(true); setError(null)
    try {
      key.current ??= crypto.randomUUID()
      await cmsApi.submitBulletinNotification(issueId, series, key.current)
      key.current = null
      toast.add({ message: messages.newsletterQueued, tone: 'success' })
      navigate('/campaigns')
    } catch { setError(messages.sendNewsletterError) } finally { setSaving(false) }
  }

  const title = series === 'general' ? messages.generalBulletinNotification : messages.childrenBulletinNotification
  return <section className="page-stack">
    <header className="editor-page-header admin-context-header"><Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/campaigns')}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button><div className="editor-title-group"><h1>{title}</h1></div>{preview ? <AlertDialog trigger={<Button variant="primary" isDisabled={saving}><Send size={16} aria-hidden="true" />{messages.sendNewsletter}</Button>} title={messages.sendNewsletterTitle} description={deliveryScope(preview.notifications, messages) + ' · ' + (preview.hasPreviousNotification ? messages.sendBothChannelsAgain : messages.sendScope)} confirmLabel={messages.sendNewsletter} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={submit} /> : null}</header>
    {error ? <div className="error-notice" role="alert">{error}</div> : null}
    <section className="content-editor-section campaign-editor-card"><Select label={messages.selectBulletinIssue} placeholder={messages.selectBulletinIssue} items={issues.map((issue) => ({ id: issue.id, label: `#${issue.issueNumber ?? '—'} · ${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(`${issue.issueDate}T00:00:00`))}` }))} selectedKey={issueId} onSelectionChange={(id) => { if (id !== issueId) { setPreview(null); setIssueId(String(id)) } }} isDisabled={loading || issues.length === 0} />{!loading && !error && issues.length === 0 ? <p>{messages.noPublishedBulletins}</p> : null}</section>
    {loading && issueId ? <p>{messages.loading}</p> : null}
    {preview ? <fieldset className="content-editor-fields campaign-editor-layout" disabled><div className="campaign-editor-sidebar"><section className="content-editor-section campaign-editor-basics campaign-editor-card"><h2>{messages.basicSettings}</h2><div className="content-fields"><Field label={messages.newsletterName} value={preview.name} isReadOnly /><Field label={messages.channel} value={messages.bothChannels} isReadOnly /><Field label={messages.audience} value={messages.bulletinMembers} isReadOnly />{preview.hasPreviousNotification && preview.latestGeneration !== undefined && preview.latestAt ? <p className="form-hint">{formatMessage(messages.previousNotificationSummary, { generation: String(preview.latestGeneration), time: formatDate(preview.latestAt, locale) })}</p> : null}</div></section></div><section className="content-editor-section campaign-editor-content campaign-editor-card"><h2>{messages.contentSection}</h2>{preview.notifications[0] ? Object.entries(preview.notifications[0].translations).map(([language, translation]) => <article className="campaign-content-preview" key={language}><strong>{language} · {translation.subject}</strong><p>{translation.body}</p></article>) : null}</section></fieldset> : null}
  </section>
}

function CampaignResults({ item, siblings, deliveries, page, sort, direction, onSort, onPageChange, onRetry, canSend, saving }: { item: Campaign; siblings: Campaign[] | null; deliveries: CampaignDeliveryPage | null; page: number; sort: DeliverySort; direction: 'asc' | 'desc'; onSort: (key: DeliverySort, firstDirection?: 'asc' | 'desc') => void; onPageChange: (page: number) => void; onRetry: (campaign?: Campaign) => void; canSend: boolean; saving: boolean }) {
  const { locale, messages } = useLocale()
  const summary = deliveries?.summary ?? item.deliverySummary
  const pages = Math.max(1, Math.ceil((deliveries?.total ?? 0) / PAGE_SIZE))
  const translation = item.translations['zh-Hant'] ?? Object.values(item.translations)[0]
  return <div className="campaign-results-layout"><div className="campaign-results-main">
    <section className="content-editor-section campaign-summary-section"><h2>{messages.deliveryResult}</h2><div className="campaign-summary-grid"><Summary value={summary?.sent ?? 0} label={messages.delivered} tone="success" /><Summary value={summary?.failed ?? 0} label={messages.deliveryFailed} tone="danger" /><Summary value={summary?.suppressed ?? 0} label={messages.suppressed} /><Summary value={(summary?.pending ?? 0) + (summary?.processing ?? 0) + (summary?.submitted ?? 0)} label={messages.pendingDelivery} /></div>{!siblings && canSend && (summary?.retryableFailed ?? 0) > 0 ? <AlertDialog trigger={<Button variant="secondary" isDisabled={saving}><RefreshCw size={16} aria-hidden="true" />{messages.retryFailed}</Button>} title={messages.retryFailedTitle} description={messages.retryFailedDescription} confirmLabel={messages.retryFailed} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => onRetry()} /> : null}</section>
    <section className="content-editor-section campaign-delivery-section"><h2>{messages.deliveryDetails}</h2><DataTableFrame footer={deliveries ? <PaginationBar countLabel={`${deliveries.total} ${messages.items}`} page={page} totalPages={pages} onPageChange={onPageChange} labels={{ previous: messages.previous, next: messages.next }} /> : undefined}><table className="data-table"><thead><tr><SortableColumnHeader direction={sort === 'recipient' ? direction : undefined} onSort={() => onSort('recipient')}>{messages.recipients}</SortableColumnHeader><SortableColumnHeader direction={sort === 'channel' ? direction : undefined} onSort={() => onSort('channel')}>{messages.channel}</SortableColumnHeader><SortableColumnHeader direction={sort === 'locale' ? direction : undefined} onSort={() => onSort('locale')}>{messages.languages}</SortableColumnHeader><SortableColumnHeader direction={sort === 'status' ? direction : undefined} onSort={() => onSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sort === 'attempts' ? direction : undefined} onSort={() => onSort('attempts', 'desc')}>{messages.attempts}</SortableColumnHeader><SortableColumnHeader direction={sort === 'failure' ? direction : undefined} onSort={() => onSort('failure')}>{messages.failureReason}</SortableColumnHeader></tr></thead><tbody>{deliveries?.items.map((delivery) => <tr key={delivery.recipientId}><td data-column-kind="primary">{recipientLabel(delivery, locale)}</td><td>{channelLabel(delivery.channel, messages)}</td><td>{delivery.locale}</td><td><StatusBadge tone={delivery.status === 'sent' ? 'success' : delivery.status === 'failed' ? 'danger' : 'neutral'}>{delivery.status}</StatusBadge></td><td>{delivery.attemptCountKnown === false ? deliveryCopy(locale).unknownAttempts : delivery.attemptCount}</td><td>{delivery.failureCode || '—'}</td></tr>)}{deliveries && deliveries.items.length === 0 ? <tr><td colSpan={6} className="empty-table-cell">{messages.noDeliveryResults}</td></tr> : null}</tbody></table></DataTableFrame></section>
  </div><aside className="campaign-results-aside">{siblings ? <CampaignSiblingChannels campaigns={siblings} canSend={canSend} saving={saving} onRetry={onRetry} /> : null}<section className="content-editor-section"><h2>{messages.contentPreview}</h2><div className="campaign-content-preview"><strong>{translation?.subject}</strong><p>{translation?.body}</p></div></section></aside>
  </div>
}

function CampaignSiblingChannels({ campaigns, canSend, saving, onRetry }: { campaigns: Campaign[]; canSend: boolean; saving: boolean; onRetry: (campaign: Campaign) => void }) {
  const { messages } = useLocale()
  return <section className="content-editor-section campaign-channel-section"><h2>{messages.notificationChannels}</h2><div className="campaign-channel-grid">{(['email', 'web_push'] as const).map((channel) => {
    const campaign = campaigns.find((candidate) => candidate.channel === channel)
    const label = channelLabel(channel, messages)
    const retryLabel = channel === 'email' ? messages.retryFailedEmailDeliveries : messages.retryFailedWebPushDeliveries
    if (!campaign) return <article className="campaign-channel-card campaign-channel-card--missing" key={channel}><header><strong>{label}</strong><StatusBadge tone="neutral">{messages.channelNotCreated}</StatusBadge></header></article>
    const failed = campaign.deliverySummary?.failed ?? 0
    const retryableFailed = campaign.deliverySummary?.retryableFailed ?? 0
    return <article className={`campaign-channel-card campaign-channel-card--${channel.replace('_', '-')}`} key={channel}><header><strong>{label}</strong><StatusBadge tone={campaignTone(campaign.status)}>{campaignStatusLabel(campaign.status, messages)}</StatusBadge></header><div className="campaign-channel-facts"><span>{messages.recipients} {campaign.recipientCount}</span><span className={failed > 0 ? 'campaign-channel-failure' : undefined}>{messages.deliveryFailed} {failed}</span></div><footer><Link to={`/campaigns/${campaign.id}`} aria-label={channel === 'email' ? messages.viewEmailDetails : messages.viewWebPushDetails}>{channel === 'email' ? messages.viewEmailDetails : messages.viewWebPushDetails}</Link>{canSend && retryableFailed > 0 ? <AlertDialog trigger={<Button size="sm" variant="secondary" isDisabled={saving}><RefreshCw size={14} aria-hidden="true" />{retryLabel}</Button>} title={messages.retryFailedTitle} description={messages.retryFailedDescription} confirmLabel={retryLabel} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => onRetry(campaign)} /> : null}</footer></article>
  })}</div></section>
}

function Summary({ value, label, tone = 'neutral' }: { value: number; label: string; tone?: 'neutral' | 'success' | 'danger' }) { return <div className={`campaign-summary campaign-summary--${tone}`}><strong>{value}</strong><span>{label}</span></div> }

function cleanInput(input: CampaignInput): CampaignInput { return { ...input, name: input.name.trim(), roleId: input.audienceType === 'role' ? input.roleId : '', userIds: input.audienceType === 'users' ? input.userIds : [], translations: cleanCampaignTranslations(input.channel, fillBlankCampaignZhHans(input.translations)) } }
function inputFromCampaign(value: Campaign): CampaignInput { return { name: value.name, channel: value.channel ?? 'email', audienceType: value.audienceType ?? 'newsletter', roleId: value.roleId ?? '', userIds: value.userIds ?? [], translations: value.translations } }
function targetErrorMessage(error: NonNullable<ReturnType<typeof validateCampaignTarget>>, messages: ReturnType<typeof useLocale>['messages']) { return error === 'role' ? messages.roleRequired : error === 'users' ? messages.usersRequired : messages.usersLimit }
function campaignStatusLabel(status: CampaignStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, queued: messages.queuedStatus, sending: messages.sendingStatus, completed: messages.completedStatus, completed_with_failures: messages.deliveryFailed, failed: messages.publishFailedStatus, cancelled: messages.cancel }[status] }
function campaignTone(status: CampaignStatus) { return status === 'completed' ? 'success' : status === 'queued' || status === 'sending' ? 'warning' : status === 'failed' || status === 'completed_with_failures' ? 'danger' : 'neutral' }
function campaignSort(value: string | null): CampaignSort { return ['name', 'status', 'deliveryResult'].includes(value ?? '') ? value as CampaignSort : 'updatedAt' }
function channelLabel(channel: 'email' | 'web_push', messages: ReturnType<typeof useLocale>['messages']) { return channel === 'email' ? messages.emailChannel : messages.webPushChannel }
function summaryChannelLabel(item: NotificationSummary, messages: ReturnType<typeof useLocale>['messages']) { const channels = new Set(item.channels.map((entry) => entry.channel)); return (['web_push', 'email'] as const).filter((channel) => channels.has(channel)).map((channel) => channelLabel(channel, messages)).join(' / ') }
function notificationStatusLabel(status: NotificationSummary['status'], messages: ReturnType<typeof useLocale>['messages']) { return status === 'partial_failure' ? messages.deliveryFailed : campaignStatusLabel(status, messages) }
function notificationTone(status: NotificationSummary['status']) { return status === 'partial_failure' ? 'danger' : status === 'cancelled' ? 'neutral' : campaignTone(status) }
function recipientLabel(delivery: CampaignDelivery, locale: string) { const copy = deliveryCopy(locale); const account = delivery.accountAvailable === false ? copy.unavailableAccount : delivery.displayName || copy.unresolvedAccount; return delivery.channel === 'web_push' ? `${delivery.userId ? account : copy.anonymousDevice} · ${shortId(delivery.recipientId)}` : account }
function deliveryCopy(locale: string) { return locale.startsWith('zh') ? { unavailableAccount: '帳號已停用或刪除', unresolvedAccount: '名稱暫時無法載入', anonymousDevice: '匿名裝置', unknownAttempts: '歷史次數不明' } : { unavailableAccount: 'Inactive or deleted account', unresolvedAccount: 'Name temporarily unavailable', anonymousDevice: 'Anonymous device', unknownAttempts: 'Historical count unavailable' } }
function shortId(value: string) { return value.length > 12 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value }
function notificationTemplate(value: string | null): NotificationTemplate | null { return value === 'custom' || value === 'weekly_bulletin_general' || value === 'weekly_bulletin_children' ? value : null }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
function formatDate(value: string, locale: string) { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
function setCampaignPage(params: URLSearchParams, setParams: ReturnType<typeof useSearchParams>[1], page: number, replace = false) { const next = new URLSearchParams(params); if (page === 1) next.delete('page'); else next.set('page', String(page)); setParams(next, { replace }) }
