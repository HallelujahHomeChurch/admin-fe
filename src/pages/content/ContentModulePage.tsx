import { Button, Card, Pagination, Select } from '@hallelujahhomechurch/ui'
import { Plus, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { StatusBadge } from '../../components/StatusBadge'
import { hasPermission } from '../../lib/access-control'
import type { ContentItem, ContentModule, ContentStatus } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

const contentStatuses: ContentStatus[] = ['draft', 'publishing', 'published', 'publish_failed', 'unpublishing', 'unpublish_failed', 'unpublished', 'archived']

export function ContentModulePage({ module }: { module: ContentModule }) {
  const { cmsApi, profile } = useAuth()
  const { messages } = useLocale()
  const moduleLabel = module === 'news' ? messages.latestNews : module === 'history' ? messages.history : messages.kingdomJoy
  const canWrite = hasPermission(profile, 'cms:write')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = positiveInteger(searchParams.get('page'), 1)
  const query = searchParams.get('q')?.trim() ?? ''
  const status = contentStatus(searchParams.get('status'))
  const [sort, direction] = contentSort(searchParams.get('sort'))
  const [search, setSearch] = useState(query)
  const [items, setItems] = useState<ContentItem[]>([])
  const [isLoading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const requestSequence = useRef(0)
  const updateSearchParams = useCallback((updates: { page?: number; query?: string; status?: ContentStatus | ''; sort?: string }) => {
    const next = new URLSearchParams(searchParams)
    if (updates.page !== undefined) setOptionalParam(next, 'page', updates.page === 1 ? '' : String(updates.page))
    if (updates.query !== undefined) setOptionalParam(next, 'q', updates.query)
    if (updates.status !== undefined) setOptionalParam(next, 'status', updates.status)
    if (updates.sort !== undefined) setOptionalParam(next, 'sort', updates.sort === 'updatedAt:desc' ? '' : updates.sort)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    if (search.trim() === query) return
    const timer = window.setTimeout(() => updateSearchParams({ query: search.trim(), page: 1 }), 300)
    return () => window.clearTimeout(timer)
  }, [query, search, updateSearchParams])

  useEffect(() => { setSearch(query) }, [query])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    setLoading(true)
    setError(null)
    void cmsApi.listContent(module, { page, pageSize: 20, query: query || undefined, status, sort, direction, signal: controller.signal }).then((response) => {
      if (sequence !== requestSequence.current) return
      setItems(response.data)
      setTotal(response.meta.total)
      const lastPage = Math.max(1, Math.ceil(response.meta.total / 20))
      if (page > lastPage) updateSearchParams({ page: lastPage })
    }).catch(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setError(formatMessage(messages.loadContentError, { module: moduleLabel }))
    }).finally(() => {
      if (sequence === requestSequence.current && !controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, direction, messages.loadContentError, module, moduleLabel, page, query, reloadKey, sort, status, updateSearchParams])

  return (
    <section className="page-stack">
      <header className="page-header">
        <h1>{moduleLabel}</h1>
        {canWrite ? <Link className="hhc-button hhc-button--primary hhc-button--md" to={`/content/${module}/new`}><Plus size={17} aria-hidden="true" />{messages.create}</Link> : null}
      </header>
      {error ? <div className="error-notice" role="alert"><span>{error}</span><Button variant="secondary" onPress={() => setReloadKey((value) => value + 1)}>{messages.retry}</Button></div> : null}
      <div className="toolbar">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">{messages.searchContent}</span>
          <input aria-label={messages.searchContent} type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={messages.searchContentPlaceholder} />
        </label>
        <Select
          label={messages.status}
          items={[{ id: 'all', label: messages.allStatuses }, ...contentStatuses.map((value) => ({ id: value, label: contentStatusLabel(value, messages) }))]}
          selectedKey={status ?? 'all'}
          onSelectionChange={(key) => updateSearchParams({ status: key === 'all' ? '' : key as ContentStatus, page: 1 })}
        />
        <Select label={messages.sort} items={sortOptions(module, messages)} selectedKey={`${sort}:${direction}`} onSelectionChange={(key) => updateSearchParams({ sort: key, page: 1 })} />
      </div>

      <Card className="table-card">
        <Card.Header><Card.Title>{moduleLabel}</Card.Title><Card.Description>{isLoading ? messages.loading : `${total} ${messages.items}`}</Card.Description></Card.Header>
        <Card.Content>
          <div className="cms-table-scroll">
            <table className="data-table">
              <thead><TableHead module={module} /></thead>
              <tbody>
                {items.map((item) => <ContentRow key={item.id} module={module} item={item} />)}
                {!isLoading && items.length === 0 ? <tr><td className="empty-table-cell" colSpan={7}>{messages.noContent}</td></tr> : null}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / 20))} onPageChange={(nextPage) => updateSearchParams({ page: nextPage })} labels={{ previous: messages.previous, next: messages.next }} />
        </Card.Content>
      </Card>
    </section>
  )
}

function TableHead({ module }: { module: ContentModule }) {
  const { messages } = useLocale()
  if (module === 'news') return <tr><th>{messages.title}</th><th>{messages.languages}</th><th>{messages.status}</th><th>{messages.displayDate}</th><th>{messages.recentlyUpdated}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr>
  if (module === 'history') return <tr><th>{messages.event}</th><th>{messages.languages}</th><th>{messages.status}</th><th>{messages.sortOrder}</th><th>{messages.recentlyUpdated}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr>
  return <tr><th>{messages.title}</th><th>{messages.youtubeVideoId}</th><th>{messages.languages}</th><th>{messages.eligibleForHome}</th><th>{messages.status}</th><th className="data-table-actions"><span className="sr-only">{messages.selectItem}</span></th></tr>
}

function ContentRow({ module, item }: { module: ContentModule; item: ContentItem }) {
  const { messages } = useLocale()
  const title = item.translations[0]?.title || messages.untitled
  const details = module === 'history' ? item.translations[0]?.dateLabel : item.displayDate
  return (
    <tr>
      <td><Link className="table-row-action" to={`/content/${module}/${item.id}`}>{title}</Link>{details ? <small>{details}</small> : null}</td>
      {module === 'videos' ? <td>{item.youtubeVideoId}</td> : null}
      <td>{item.translations.length}/3</td>
      {module !== 'videos' ? <td><StatusBadge tone={item.isPublished ? 'success' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge></td> : null}
      {module === 'news' ? <td>{item.displayDate || messages.none}</td> : null}
      {module === 'history' ? <td>{item.sortOrder ?? messages.none}</td> : null}
      {module === 'videos' ? <td>{item.homeEligible ? messages.enabled : messages.off}</td> : null}
      {module === 'videos' ? <td><StatusBadge tone={item.isPublished ? 'success' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge></td> : null}
      {module !== 'videos' ? <td>{item.updatedAt.slice(0, 10)}</td> : null}
      <td className="data-table-actions"><Link className="table-edit-action" to={`/content/${module}/${item.id}`}>{messages.selectItem}</Link></td>
    </tr>
  )
}

function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) {
  if (item.isPublished && item.status === 'draft') return messages.draftChangesLive
  if (item.status === 'publishing' && item.isPublished) return messages.publishingChangesLive
  return contentStatusLabel(item.status, messages)
}
function positiveInteger(value: string | null, fallback: number) { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback }
function contentStatus(value: string | null) { return contentStatuses.find((status) => status === value) }
function contentSort(value: string | null): ['updatedAt' | 'displayDate' | 'sortOrder', 'asc' | 'desc'] {
  const [sort, direction] = value?.split(':') ?? []
  if (['updatedAt', 'displayDate', 'sortOrder'].includes(sort) && (direction === 'asc' || direction === 'desc')) return [sort as 'updatedAt' | 'displayDate' | 'sortOrder', direction]
  return ['updatedAt', 'desc']
}
function sortOptions(module: ContentModule, messages: ReturnType<typeof useLocale>['messages']) {
  const options = [{ id: 'updatedAt:desc', label: messages.recentlyUpdated }, { id: 'updatedAt:asc', label: messages.oldestUpdated }]
  if (module === 'news') options.push({ id: 'displayDate:desc', label: messages.newestDisplayDate })
  if (module === 'history') options.push({ id: 'sortOrder:asc', label: messages.displayOrder })
  return options
}
function contentStatusLabel(status: ContentStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, publish_failed: messages.publishFailedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus, archived: messages.archivedStatus }[status] }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
function setOptionalParam(params: URLSearchParams, key: string, value: string) { if (value) params.set(key, value); else params.delete(key) }
