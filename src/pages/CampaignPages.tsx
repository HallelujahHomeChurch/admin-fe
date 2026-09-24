import { AlertDialog, Button, DataTableFrame, Field, PaginationBar, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Copy, Pencil, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { CampaignDeliveryFields } from '../components/CampaignDeliveryFields'
import { CampaignTranslationSection } from '../components/CampaignTranslationSection'
import { hasPermission } from '../lib/access-control'
import { validateCampaignTarget } from '../lib/campaign-contract'
import { cleanCampaignTranslations, fillBlankCampaignZhHans } from '../lib/campaign-click-behavior'
import { campaignPollDelay } from '../lib/campaign-polling'
import type { Campaign, CampaignDeliveryPage, CampaignInput, CampaignStatus } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'
import { contentLocales } from '../preferences/preferences'

const PAGE_SIZE = 20
type CampaignSort = 'name' | 'channel' | 'audience' | 'languages' | 'status' | 'deliveryResult' | 'updated'
type DeliverySort = 'recipient' | 'channel' | 'locale' | 'status' | 'attempts' | 'failure'
const emptyInput = (): CampaignInput => ({ name: '', channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], translations: { 'zh-Hant': { subject: '', body: '' } } })

export function CampaignsPage() {
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'campaigns:write')
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const query = params.get('q')?.trim() ?? ''
  const sort = campaignSort(params.get('sort'))
  const direction = params.get('direction') === 'asc' ? 'asc' : 'desc'
  const [items, setItems] = useState<Campaign[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(false)
    void cmsApi.listCampaigns(page, PAGE_SIZE, query, controller.signal, undefined, sort, direction).then((result) => {
      if (!active) return
      setItems(result.items)
      setTotal(result.total)
      const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
      if (page > lastPage) setCampaignPage(params, setParams, lastPage, true)
    }).catch((cause) => { if (active && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [cmsApi, direction, page, params, query, reload, setParams, sort])

  const changeSort = (key: CampaignSort, firstDirection: 'asc' | 'desc' = 'asc') => { const next = new URLSearchParams(params); next.set('sort', key); next.set('direction', sort === key ? (direction === 'asc' ? 'desc' : 'asc') : firstDirection); next.delete('page'); setParams(next, { replace: true }) }

  async function remove(item: Campaign) {
    try {
      await cmsApi.deleteCampaign(item.id)
      setItems((current) => current.filter((value) => value.id !== item.id))
      setTotal((current) => current - 1)
      toast.add({ message: messages.notificationDeleted, tone: 'success' })
    } catch { toast.add({ message: messages.deleteContentError, tone: 'danger' }) }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return <section className="page-stack cms-list-page">
    <h1 className="sr-only">{messages.newsletters}</h1>
    <div className="list-toolbar"><span />{canWrite ? <Link aria-label={messages.createNewsletter} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to="/campaigns/new"><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.create}</span></Link> : null}</div>
    {error ? <div className="error-notice" role="alert"><span>{messages.loadNewslettersError}</span><Button variant="secondary" onPress={() => setReload((value) => value + 1)}>{messages.retry}</Button></div> : null}
    <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${total} ${messages.items}`} page={page} totalPages={pages} onPageChange={(next) => setCampaignPage(params, setParams, next)} labels={{ previous: messages.previous, next: messages.next }} />}>
      <table className="data-table" aria-busy={loading}><thead><tr><SortableColumnHeader direction={sort === 'name' ? direction : undefined} onSort={() => changeSort('name')}>{messages.newsletterName}</SortableColumnHeader><SortableColumnHeader direction={sort === 'channel' ? direction : undefined} onSort={() => changeSort('channel')}>{messages.channel}</SortableColumnHeader><SortableColumnHeader direction={sort === 'audience' ? direction : undefined} onSort={() => changeSort('audience')}>{messages.audience}</SortableColumnHeader><SortableColumnHeader direction={sort === 'languages' ? direction : undefined} onSort={() => changeSort('languages', 'desc')}>{messages.languages}</SortableColumnHeader><SortableColumnHeader direction={sort === 'status' ? direction : undefined} onSort={() => changeSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sort === 'deliveryResult' ? direction : undefined} onSort={() => changeSort('deliveryResult', 'desc')}>{messages.deliveryResult}</SortableColumnHeader><SortableColumnHeader direction={sort === 'updated' ? direction : undefined} onSort={() => changeSort('updated', 'desc')}>{messages.recentlyUpdated}</SortableColumnHeader><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{messages.selectItem}</span></th></tr></thead>
        <tbody>{items.map((item) => <tr key={item.id}><td data-column-kind="primary"><Link className="table-row-action" to={`/campaigns/${item.id}`}>{item.name}</Link></td><td>{channelLabel(item.channel ?? 'email', messages)}</td><td>{audienceLabel(item.audienceType ?? 'newsletter', messages)}</td><td>{Object.keys(item.translations).length}/{contentLocales.length}</td><td><StatusBadge tone={campaignTone(item.status)}>{campaignStatusLabel(item.status, messages)}</StatusBadge></td><td>{deliverySummaryLabel(item, messages)}</td><td>{formatDate(item.updatedAt, locale)}</td><td className="data-table-actions"><div className="table-row-actions"><Link className="table-icon-action" to={`/campaigns/${item.id}`} aria-label={messages.selectItem}><Pencil size={16} aria-hidden="true" /></Link>{canWrite ? <AlertDialog trigger={<Button aria-label={messages.delete} className="table-icon-action table-icon-action--danger" size="sm" type="button" variant="ghost"><Trash2 size={16} aria-hidden="true" /></Button>} title={messages.deleteNotificationTitle} description={messages.deleteNotificationDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => remove(item)} /> : null}</div></td></tr>)}{!loading && items.length === 0 ? <tr><td className="empty-table-cell" colSpan={8}>{messages.noContent}</td></tr> : null}</tbody>
      </table>
    </DataTableFrame>
  </section>
}

export function CampaignEditorPage() {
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
  const allowNavigation = useRef(false)
  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [baseline, draft])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)
  const editable = canWrite && (isCreating || item?.status === 'draft')
  const sourceDirty = JSON.stringify(draft.translations['zh-Hant'] ?? {}) !== JSON.stringify(baseline.translations['zh-Hant'] ?? {})
  const itemStatus = item?.status

  const loadResults = useCallback(async (id: string, page: number) => {
    const result = await cmsApi.listCampaignDeliveries(id, page, PAGE_SIZE, deliverySort, deliveryDirection)
    setDeliveries(result)
    setItem((current) => current ? {
      ...current,
      ...(result.campaignStatus ? { status: result.campaignStatus } : {}),
      deliverySummary: result.summary,
    } : current)
    return result.campaignStatus
  }, [cmsApi, deliveryDirection, deliverySort])

  useEffect(() => {
    if (isCreating || !campaignId) { setLoading(false); return }
    let active = true
    setLoading(true)
    void cmsApi.getCampaign(campaignId).then((value) => {
      if (!active) return
      setItem(value)
      const input = inputFromCampaign(value)
      setDraft(input); setBaseline(input)
    }).catch(() => { if (active) setError(messages.loadNewslettersError) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [campaignId, cmsApi, isCreating, messages.loadNewslettersError])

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
      if (active) setSiblings(campaigns.filter((campaign) => campaign.source?.notificationGeneration === bulletinGeneration))
    })().catch((cause) => {
      if (active && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(messages.loadNewslettersError)
    })
    return () => { active = false; controller.abort() }
  }, [bulletinGeneration, bulletinIssueId, cmsApi, messages.loadNewslettersError, siblingReload])

  useEffect(() => {
    if (!campaignId || isCreating || !itemStatus || itemStatus === 'draft') return
    let active = true
    let timer: number | undefined
    let attempt = 0
    const refresh = async () => {
      try {
        if (!active) return
        const status = await loadResults(campaignId, deliveryPage) ?? itemStatus
        if (active && (status === 'queued' || status === 'sending')) {
          timer = window.setTimeout(() => void refresh(), campaignPollDelay(attempt++))
        }
      } catch {
        if (active) setError(messages.loadNewslettersError)
      }
    }
    void refresh()
    return () => { active = false; if (timer) window.clearTimeout(timer) }
  }, [campaignId, deliveryPage, isCreating, itemStatus, loadResults, messages.loadNewslettersError])

  useEffect(() => { if (!isDirty) return; const guard = (event: BeforeUnloadEvent) => event.preventDefault(); window.addEventListener('beforeunload', guard); return () => window.removeEventListener('beforeunload', guard) }, [isDirty])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const targetError = validateCampaignTarget(draft)
    if (targetError) { setError(targetErrorMessage(targetError, messages)); return }
    setSaving(true); setError(null)
    try {
      const value = isCreating ? await cmsApi.createCampaign(cleanInput(draft)) : await cmsApi.updateCampaign(item!.id, cleanInput(draft))
      setItem(value)
      const input = inputFromCampaign(value)
      setDraft(input); setBaseline(input)
      toast.add({ message: messages.newsletterSaved, tone: 'success' })
      if (isCreating) { allowNavigation.current = true; navigate(`/campaigns/${value.id}`, { replace: true }) }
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

  async function retryFailed(target = item) {
    if (!target || !item || !canSend) return
    setSaving(true); setError(null)
    try {
      await cmsApi.retryFailedCampaignDeliveries(target.id)
      const refreshed = await cmsApi.getCampaign(item.id)
      setItem(refreshed)
      await loadResults(item.id, 1)
      setDeliveryPage(1)
      setSiblingReload((value) => value + 1)
      toast.add({ message: messages.retryQueued, tone: 'success' })
    } catch { setError(messages.sendNewsletterError) } finally { setSaving(false) }
  }

  const leave = () => navigate('/campaigns')
  return <section className="page-stack">
    <header className="editor-page-header"><Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={leave}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button><div className="editor-title-group"><h1>{isCreating ? messages.createNewsletter : item?.name ?? messages.newsletters}</h1>{item ? <StatusBadge tone={campaignTone(item.status)}>{campaignStatusLabel(item.status, messages)}</StatusBadge> : null}</div><div className="editor-header-actions">{canWrite && item && item.status !== 'draft' ? <Button aria-label={messages.duplicateCampaign} className="mobile-icon-action" variant="secondary" isDisabled={saving} onPress={() => void duplicate()}><Copy size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.duplicateCampaign}</span></Button> : null}{editable ? <Button aria-label={messages.saveDraft} className="mobile-icon-action" type="submit" form="campaign-form" isDisabled={!isDirty || saving}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button> : null}{canSend && item?.status === 'draft' ? <AlertDialog trigger={<Button aria-label={messages.sendNewsletter} className="mobile-icon-action" variant="primary" isDisabled={isDirty || saving}><Send size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.sendNewsletter}</span></Button>} title={messages.sendNewsletterTitle} description={messages.sendNewsletterDescription} confirmLabel={messages.sendNewsletter} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={send} /> : null}</div></header>
    {error ? <div className="error-notice" role="alert">{error}</div> : null}
    {loading ? <p>{messages.loading}</p> : item && item.status !== 'draft' ? <CampaignResults item={item} siblings={siblings} deliveries={deliveries} page={deliveryPage} sort={deliverySort} direction={deliveryDirection} onSort={(key, first = 'asc') => { setDeliverySort(key); setDeliveryDirection(key === deliverySort ? (deliveryDirection === 'asc' ? 'desc' : 'asc') : first); setDeliveryPage(1) }} onPageChange={setDeliveryPage} onRetry={retryFailed} canSend={canSend} saving={saving} /> : <form id="campaign-form" className="campaign-editor" onSubmit={(event) => void save(event)}><fieldset className="content-editor-fields campaign-editor-layout" disabled={!editable}><div className="campaign-editor-sidebar"><section className="content-editor-section campaign-editor-basics campaign-editor-card"><h2>{messages.basicSettings}</h2><div className="content-fields"><Field isRequired maxLength={120} label={messages.newsletterName} description={messages.newsletterNameHint} value={draft.name} onChange={(name) => setDraft({ ...draft, name })} /><CampaignDeliveryFields value={draft} onChange={(target) => setDraft({ ...draft, ...target })} canManageRoles={canReadRoles} canManageUsers={canReadUsers} /></div></section></div><CampaignTranslationSection resourceId={item?.id} version={item?.version} channel={draft.channel} translations={draft.translations} hasSavedSource={Boolean(item?.translations['zh-Hant']?.subject.trim() || item?.translations['zh-Hant']?.body.trim())} sourceDirty={sourceDirty} canWrite={editable} selectedLocale={selectedLocale} onSelectedLocaleChange={setSelectedLocale} onChange={(update) => setDraft((current) => ({ ...current, translations: update(current.translations) }))} preview={(id, version, locale, replaceExisting) => cmsApi.previewCampaignTranslation(id, version, locale, replaceExisting)} /></fieldset></form>}
    <AlertDialog isOpen={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset() }} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }} />
  </section>
}

function CampaignResults({ item, siblings, deliveries, page, sort, direction, onSort, onPageChange, onRetry, canSend, saving }: { item: Campaign; siblings: Campaign[] | null; deliveries: CampaignDeliveryPage | null; page: number; sort: DeliverySort; direction: 'asc' | 'desc'; onSort: (key: DeliverySort, firstDirection?: 'asc' | 'desc') => void; onPageChange: (page: number) => void; onRetry: (campaign?: Campaign) => void; canSend: boolean; saving: boolean }) {
  const { messages } = useLocale()
  const summary = deliveries?.summary ?? item.deliverySummary
  const pages = Math.max(1, Math.ceil((deliveries?.total ?? 0) / PAGE_SIZE))
  const translation = item.translations['zh-Hant'] ?? Object.values(item.translations)[0]
  return <div className="campaign-results">
    {siblings ? <CampaignSiblingChannels campaigns={siblings} canSend={canSend} saving={saving} onRetry={onRetry} /> : null}
    <section className="content-editor-section campaign-summary-section"><h2>{messages.deliveryResult}</h2><div className="campaign-summary-grid"><Summary value={summary?.sent ?? 0} label={messages.delivered} tone="success" /><Summary value={summary?.failed ?? 0} label={messages.deliveryFailed} tone="danger" /><Summary value={summary?.suppressed ?? 0} label={messages.suppressed} /><Summary value={(summary?.pending ?? 0) + (summary?.processing ?? 0) + (summary?.submitted ?? 0)} label={messages.pendingDelivery} /></div>{!siblings && canSend && (summary?.failed ?? 0) > 0 ? <AlertDialog trigger={<Button variant="secondary" isDisabled={saving}><RefreshCw size={16} aria-hidden="true" />{messages.retryFailed}</Button>} title={messages.retryFailedTitle} description={messages.retryFailedDescription} confirmLabel={messages.retryFailed} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => onRetry()} /> : null}</section>
    <section className="content-editor-section"><h2>{messages.contentPreview}</h2><div className="campaign-content-preview"><strong>{translation?.subject}</strong><p>{translation?.body}</p></div></section>
    <section className="content-editor-section"><h2>{messages.deliveryDetails}</h2><DataTableFrame footer={deliveries ? <PaginationBar countLabel={`${deliveries.total} ${messages.items}`} page={page} totalPages={pages} onPageChange={onPageChange} labels={{ previous: messages.previous, next: messages.next }} /> : undefined}><table className="data-table"><thead><tr><SortableColumnHeader direction={sort === 'recipient' ? direction : undefined} onSort={() => onSort('recipient')}>{messages.recipients}</SortableColumnHeader><SortableColumnHeader direction={sort === 'channel' ? direction : undefined} onSort={() => onSort('channel')}>{messages.channel}</SortableColumnHeader><SortableColumnHeader direction={sort === 'locale' ? direction : undefined} onSort={() => onSort('locale')}>{messages.languages}</SortableColumnHeader><SortableColumnHeader direction={sort === 'status' ? direction : undefined} onSort={() => onSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sort === 'attempts' ? direction : undefined} onSort={() => onSort('attempts', 'desc')}>{messages.attempts}</SortableColumnHeader><SortableColumnHeader direction={sort === 'failure' ? direction : undefined} onSort={() => onSort('failure')}>{messages.failureReason}</SortableColumnHeader></tr></thead><tbody>{deliveries?.items.map((delivery) => <tr key={delivery.recipientId}><td data-column-kind="primary"><code>{delivery.userId || delivery.recipientId}</code></td><td>{channelLabel(delivery.channel, messages)}</td><td>{delivery.locale}</td><td><StatusBadge tone={delivery.status === 'sent' ? 'success' : delivery.status === 'failed' ? 'danger' : 'neutral'}>{delivery.status}</StatusBadge></td><td>{delivery.attemptCount}</td><td>{delivery.failureCode || '—'}</td></tr>)}{deliveries && deliveries.items.length === 0 ? <tr><td colSpan={6} className="empty-table-cell">{messages.noDeliveryResults}</td></tr> : null}</tbody></table></DataTableFrame></section>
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
    return <article className={`campaign-channel-card campaign-channel-card--${channel.replace('_', '-')}`} key={channel}><header><strong>{label}</strong><StatusBadge tone={campaignTone(campaign.status)}>{campaignStatusLabel(campaign.status, messages)}</StatusBadge></header><div className="campaign-channel-facts"><span>{messages.recipients} {campaign.recipientCount}</span><span className={failed > 0 ? 'campaign-channel-failure' : undefined}>{messages.deliveryFailed} {failed}</span></div><footer><Link to={`/campaigns/${campaign.id}`} aria-label={channel === 'email' ? messages.viewEmailDetails : messages.viewWebPushDetails}>{channel === 'email' ? messages.viewEmailDetails : messages.viewWebPushDetails}</Link>{canSend && failed > 0 ? <AlertDialog trigger={<Button size="sm" variant="secondary" isDisabled={saving}><RefreshCw size={14} aria-hidden="true" />{retryLabel}</Button>} title={messages.retryFailedTitle} description={messages.retryFailedDescription} confirmLabel={retryLabel} cancelLabel={messages.cancel} confirmVariant="primary" onConfirm={() => onRetry(campaign)} /> : null}</footer></article>
  })}</div></section>
}

function Summary({ value, label, tone = 'neutral' }: { value: number; label: string; tone?: 'neutral' | 'success' | 'danger' }) { return <div className={`campaign-summary campaign-summary--${tone}`}><strong>{value}</strong><span>{label}</span></div> }

function cleanInput(input: CampaignInput): CampaignInput { return { ...input, name: input.name.trim(), roleId: input.audienceType === 'role' ? input.roleId : '', userIds: input.audienceType === 'users' ? input.userIds : [], translations: cleanCampaignTranslations(input.channel, fillBlankCampaignZhHans(input.translations)) } }
function inputFromCampaign(value: Campaign): CampaignInput { return { name: value.name, channel: value.channel ?? 'email', audienceType: value.audienceType ?? 'newsletter', roleId: value.roleId ?? '', userIds: value.userIds ?? [], translations: value.translations } }
function targetErrorMessage(error: NonNullable<ReturnType<typeof validateCampaignTarget>>, messages: ReturnType<typeof useLocale>['messages']) { return error === 'role' ? messages.roleRequired : error === 'users' ? messages.usersRequired : messages.usersLimit }
function campaignStatusLabel(status: CampaignStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, queued: messages.queuedStatus, sending: messages.sendingStatus, completed: messages.completedStatus, completed_with_failures: messages.deliveryFailed, failed: messages.publishFailedStatus }[status] }
function campaignTone(status: CampaignStatus) { return status === 'completed' ? 'success' : status === 'queued' || status === 'sending' ? 'warning' : status === 'failed' || status === 'completed_with_failures' ? 'danger' : 'neutral' }
function campaignSort(value: string | null): CampaignSort { return ['name', 'channel', 'audience', 'languages', 'status', 'deliveryResult'].includes(value ?? '') ? value as CampaignSort : 'updated' }
function deliverySummaryLabel(item: Campaign, messages: ReturnType<typeof useLocale>['messages']) { const summary = item.deliverySummary; return summary && summary.total > 0 ? `${messages.delivered} ${summary.sent} / ${messages.deliveryFailed} ${summary.failed} / ${summary.total}` : item.status === 'draft' ? '—' : String(item.recipientCount) }
function channelLabel(channel: 'email' | 'web_push', messages: ReturnType<typeof useLocale>['messages']) { return channel === 'email' ? messages.emailChannel : messages.webPushChannel }
function audienceLabel(audience: 'newsletter' | 'all' | 'role' | 'users', messages: ReturnType<typeof useLocale>['messages']) { return { newsletter: messages.newsletterSubscribers, all: messages.allPushSubscribers, role: messages.roleAudience, users: messages.selectedUsers }[audience] }
function formatDate(value: string, locale: string) { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
function setCampaignPage(params: URLSearchParams, setParams: ReturnType<typeof useSearchParams>[1], page: number, replace = false) { const next = new URLSearchParams(params); if (page === 1) next.delete('page'); else next.set('page', String(page)); setParams(next, { replace }) }
