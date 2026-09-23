import { AlertDialog, Button, Dialog, DataTableFrame, PaginationBar, Select, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ContentItem, ContentModule, ContentStatus } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { contentLocales } from '../../preferences/preferences'

const contentStatuses: ContentStatus[] = ['draft', 'publishing', 'published', 'publish_failed', 'unpublishing', 'unpublish_failed', 'unpublished', 'pending_removal']
const PAGE_SIZE = 20
type GenericContentModule = Exclude<ContentModule, 'locations' | 'pages'>

export function ContentModulePage({ module, basePath = `/content/${module}`, embedded = false, onItemsChanged }: { module: GenericContentModule; basePath?: string; embedded?: boolean; onItemsChanged?: () => void }) {
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const toast = useToast()
  const moduleLabel = module === 'news' ? messages.latestNews : module === 'history' ? messages.history : messages.kingdomJoy
  const canWrite = hasPermission(profile, module === 'news' ? 'cms:news:write' : 'cms:pages:write')
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(searchParams.get('create') === '1')
  const [newKind, setNewKind] = useState<'general' | 'statement'>('general')
  function closeCreation() {
    setCreating(false)
    if (searchParams.has('create')) { const next = new URLSearchParams(searchParams); next.delete('create'); setSearchParams(next, {replace:true}) }
  }
  const page = positiveInteger(searchParams.get('page'), 1)
  const query = searchParams.get('q')?.trim() ?? ''
  const status = contentStatus(searchParams.get('status'))
  const kind = module === 'news' && ['general', 'statement'].includes(searchParams.get('kind') ?? '') ? searchParams.get('kind') as 'general' | 'statement' : undefined
  const [sort, direction] = contentSort(searchParams.get('sort'))
  const [items, setItems] = useState<ContentItem[]>([])
  const [isLoading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const requestSequence = useRef(0)
  const updateSearchParams = useCallback((updates: { kind?: string; page?: number; status?: ContentStatus | ''; sort?: string }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.kind !== undefined) setOptionalParam(next, 'kind', updates.kind)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.status !== undefined) setOptionalParam(next, 'status', updates.status)
    if (updates.sort !== undefined) setOptionalParam(next, 'sort', updates.sort === 'updatedAt:desc' ? '' : updates.sort)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    setLoading(true)
    setError(null)
    void cmsApi.listContent(module, { kind, page, pageSize: PAGE_SIZE, query: query || undefined, status, sort, direction, signal: controller.signal }).then((response) => {
      if (sequence !== requestSequence.current) return
      setItems(response.data)
      setTotal(response.meta.total)
      const lastPage = Math.max(1, Math.ceil(response.meta.total / PAGE_SIZE))
      if (page > lastPage) updateSearchParams({ page: lastPage })
    }).catch(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setError(formatMessage(messages.loadContentError, { module: moduleLabel }))
    }).finally(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, kind, direction, messages.loadContentError, module, moduleLabel, page, query, reloadKey, sort, status, updateSearchParams])

  async function deleteItem(item: ContentItem) {
    const requestRemoval = embedded && item.isPublished
    try {
      await cmsApi.deleteContent(module, item.id, item.version)
      setReloadKey((value) => value + 1)
      onItemsChanged?.()
      toast.add({ message: requestRemoval ? messages.requestRemovalSuccess : messages.contentDeleted, tone: 'success' })
    } catch {
      toast.add({ message: requestRemoval ? messages.requestRemovalError : messages.deleteContentError, tone: 'danger' })
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return (
    <section className={embedded ? 'cms-list-page cms-list-page--embedded' : 'page-stack cms-list-page'}>
      {!embedded ? <h1 className="sr-only">{moduleLabel}</h1> : null}
      <div className="list-toolbar">
        <div className="toolbar-left">{module === 'news' ? <Select label={messages.statementKind} hideLabel items={[{id:'all',label:messages.statementKind},{id:'general',label:messages.latestNews},{id:'statement',label:messages.churchStatement}]} selectedKey={kind ?? 'all'} onSelectionChange={(key)=>updateSearchParams({kind:key === 'all' ? '' : key,page:1})} /> : null}
          <Select label={messages.status} hideLabel items={[{ id: 'all', label: messages.allStatuses }, ...contentStatuses.map((value) => ({ id: value, label: contentStatusLabel(value, messages) }))]} selectedKey={status ?? 'all'} onSelectionChange={(key) => updateSearchParams({ status: key === 'all' ? '' : key as ContentStatus, page: 1 })} />
          <Select label={messages.sort} hideLabel items={sortOptions(module, messages)} selectedKey={`${sort}:${direction}`} onSelectionChange={(key) => updateSearchParams({ sort: key, page: 1 })} />
        </div>
        {canWrite && module === 'news' ? <Button aria-label={messages.create} onPress={() => setCreating(true)}><Plus size={17} aria-hidden="true" />{messages.create}</Button> : canWrite ? <Link aria-label={messages.create} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to={`${basePath}/new`}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.create}</span></Link> : null}
      </div>
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button variant="secondary" onPress={() => setReloadKey((value) => value + 1)}>{messages.retry}</Button></div> : null}
      {module === 'news' && canWrite ? <Dialog isOpen={creating} onOpenChange={(open) => {if (!open) closeCreation()}} title={messages.statementKind} closeLabel={messages.cancel}>
        <div className="page-stack">
          <Select label={messages.statementKind} items={[{id:'general',label:messages.latestNews},{id:'statement',label:messages.churchStatement}]} selectedKey={newKind} onSelectionChange={(kind) => setNewKind(kind as 'general' | 'statement')} />
          <Button onPress={() => navigate(`${basePath}/new?kind=${newKind}`)}>{messages.create}</Button>
        </div>
      </Dialog> : null}
      <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${total} ${messages.items}`} page={page} totalPages={totalPages} onPageChange={(nextPage) => updateSearchParams({ page: nextPage })} labels={{ previous: messages.previous, next: messages.next }} />}>
        <table className="data-table" aria-busy={isLoading}>
          <thead><TableHead module={module} /></thead>
          <tbody>
            {items.map((item) => <ContentRow key={item.id} module={module} item={item} basePath={basePath} canDelete={canWrite && !isPublicationPending(item.status) && item.status !== 'pending_removal' && (embedded || !item.isPublished)} requestRemoval={embedded && item.isPublished} onDelete={deleteItem} />)}
            {!isLoading && items.length === 0 ? <tr><td className="empty-table-cell" colSpan={7}>{messages.noContent}</td></tr> : null}
          </tbody>
        </table>
      </DataTableFrame>
    </section>
  )
}

function TableHead({ module }: { module: GenericContentModule }) {
  const { messages } = useLocale()
  if (module === 'news') return <tr><th data-column-kind="primary">{messages.title}</th><th>{messages.languages}</th><th>{messages.status}</th><th>{messages.displayDate}</th><th>{messages.recentlyUpdated}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr>
  if (module === 'history') return <tr><th data-column-kind="primary">{messages.event}</th><th>{messages.date}</th><th>{messages.languages}</th><th>{messages.status}</th><th>{messages.recentlyUpdated}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr>
  return <tr><th data-column-kind="primary">{messages.title}</th><th>{messages.youtubeVideoId}</th><th>{messages.languages}</th><th>{messages.eligibleForHome}</th><th>{messages.status}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr>
}

function ContentRow({ module, item, basePath, canDelete, requestRemoval, onDelete }: { module: GenericContentModule; item: ContentItem; basePath: string; canDelete: boolean; requestRemoval: boolean; onDelete: (item: ContentItem) => Promise<void> }) {
  const { messages } = useLocale()
  const translation = item.translations.find((value) => value.locale === 'zh-Hant') ?? item.translations[0]
  const title = translation?.title || messages.untitled
  return (
    <tr>
      <td data-column-kind="primary"><Link className="table-row-action" to={`${basePath}/${item.id}`}>{title}</Link>{item.kind === 'statement' ? <StatusBadge>{messages.churchStatement}</StatusBadge> : null}</td>
      {module === 'history' ? <td>{item.eventDate || translation?.dateLabel || messages.none}</td> : null}
      {module === 'videos' ? <td>{item.youtubeVideoId}</td> : null}
      <td>{item.translations.length}/{contentLocales.length}</td>
      {module === 'videos' ? <td>{item.homeEligible ? messages.enabled : messages.off}</td> : null}
      <td><StatusBadge tone={item.status === 'pending_removal' || isPublicationPending(item.status) ? 'warning' : item.isPublished ? 'success' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge></td>
      {module === 'news' ? <td>{item.displayDate || messages.none}</td> : null}
      {module !== 'videos' ? <td>{item.updatedAt.slice(0, 10)}</td> : null}
      <td className="data-table-actions"><div className="table-row-actions"><Link className="table-icon-action" to={`${basePath}/${item.id}`} aria-label={messages.selectItem}><Pencil size={16} aria-hidden="true" /></Link>{canDelete ? <AlertDialog trigger={<Button aria-label={messages.delete} className="table-icon-action table-icon-action--danger" size="sm" type="button" variant="ghost"><Trash2 size={16} aria-hidden="true" /></Button>} title={requestRemoval ? messages.requestRemovalTitle : messages.deleteContentTitle} description={requestRemoval ? messages.requestRemovalDescription : messages.deleteContentDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => onDelete(item)} /> : null}</div></td>
    </tr>
  )
}

function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { if (item.isPublished && item.status === 'draft') return messages.draftChangesLive; if (item.status === 'publishing' && item.isPublished) return messages.publishingChangesLive; return contentStatusLabel(item.status, messages) }
function positiveInteger(value: string | null, fallback: number) { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback }
function contentStatus(value: string | null) { return contentStatuses.find((status) => status === value) }
function contentSort(value: string | null): ['updatedAt' | 'displayDate' | 'eventDate', 'asc' | 'desc'] { const [sort, direction] = value?.split(':') ?? []; if (['updatedAt', 'displayDate', 'eventDate'].includes(sort) && (direction === 'asc' || direction === 'desc')) return [sort as 'updatedAt' | 'displayDate' | 'eventDate', direction]; return ['updatedAt', 'desc'] }
function sortOptions(module: GenericContentModule, messages: ReturnType<typeof useLocale>['messages']) { const options = [{ id: 'updatedAt:desc', label: messages.recentlyUpdated }, { id: 'updatedAt:asc', label: messages.oldestUpdated }]; if (module === 'news') options.push({ id: 'displayDate:desc', label: messages.newestDisplayDate }); if (module === 'history') options.push({ id: 'eventDate:desc', label: messages.newestEventDate }); return options }
function contentStatusLabel(status: ContentStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, publish_failed: messages.publishFailedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus, pending_removal: messages.pendingRemovalStatus }[status] }
function isPublicationPending(status: ContentStatus) { return status === 'publishing' || status === 'unpublishing' }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
function setOptionalParam(params: URLSearchParams, key: string, value: string) { if (value) params.set(key, value); else params.delete(key) }
