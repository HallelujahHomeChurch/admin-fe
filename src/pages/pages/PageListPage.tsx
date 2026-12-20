import { Button, DataTableFrame, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import type { ContentItem, ContentStatus } from '../../lib/cms-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'

const pageOrder = ['home', 'about', 'privacy-policy', 'terms-of-use'] as const

export function PageListPage() {
  const { cmsApi } = useAuth()
  const { locale, messages } = useLocale()
  const [items, setItems] = useState<ContentItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [sort, setSort] = useState<{ key: 'title' | 'status'; direction: SortDirection } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void cmsApi.listContent('pages', { page: 1, pageSize: 20, signal: controller.signal }).then((response) => {
      if (controller.signal.aborted) return
      setItems(pageOrder.flatMap((key) => response.data.filter((item) => item.pageKey === key)))
    }).catch(() => { if (!controller.signal.aborted) setError(messages.loadContentError.replace('{module}', messages.pages)) }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [reload, cmsApi, messages.loadContentError, messages.pages])
  const titleFor = (item: ContentItem) => item.pageKey ? { home: messages.fixedPageHome, about: messages.fixedPageAbout, 'privacy-policy': messages.fixedPagePrivacy, 'terms-of-use': messages.fixedPageTerms }[item.pageKey] : messages.untitled
  const visibleItems = sort ? sortTableRows(items, (item) => sort.key === 'title' ? titleFor(item) : item.status, sort.direction, locale) : items

  return (
    <AdminListPageLayout
      title={messages.siteSettings}
      countLabel={`${visibleItems.length} ${messages.items}`}
      headerActions={(
        <div className="page-actions">
          <Link className="hhc-button hhc-button--secondary hhc-button--sm" to="/content/legal/common">{messages.fixedPagePrivacy} / {messages.fixedPageTerms}</Link>
          <Link className="hhc-button hhc-button--secondary hhc-button--sm" to="/content/legal/verified-member">{messages.fixedPagePrivacy} / {messages.fixedPageTerms} — verified-member</Link>
        </div>
      )}
      notices={error ? <div className="error-notice" role="alert">{error}<Button variant="ghost" onPress={() => setReload(value => value + 1)}>{messages.retry}</Button></div> : null}
    >
      <DataTableFrame className="cms-list-frame">
        <table className="data-table" aria-busy={loading}>
          <thead><tr><SortableColumnHeader direction={sort?.key === 'title' ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, 'title'))}>{messages.title}</SortableColumnHeader><SortableColumnHeader direction={sort?.key === 'status' ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, 'status'))}>{messages.status}</SortableColumnHeader><th data-sort-excluded="action">{messages.edit}</th></tr></thead>
          <tbody>
            {!loading && !error && !visibleItems.length ? <tr><td colSpan={3} className="empty-table-cell">{messages.noContent}</td></tr> : null}
            {visibleItems.map((item) => {
              const title = titleFor(item)
              return <tr key={item.id}><td data-column-kind="primary">{title}</td><td><StatusBadge tone={item.isPublished ? 'success' : isPublicationPending(item.status) ? 'warning' : 'neutral'}>{publicationLabel(item, messages)}</StatusBadge></td><td><Link aria-label={`${messages.edit} ${title}`} className="table-row-action" to={`/content/pages/${item.id}`}>{messages.edit}</Link></td></tr>
            })}
          </tbody>
        </table>
      </DataTableFrame>
    </AdminListPageLayout>
  )
}

function publicationLabel(item: ContentItem, messages: ReturnType<typeof useLocale>['messages']) { if (item.isPublished && item.status === 'draft') return messages.draftChangesLive; if (item.status === 'publishing' && item.isPublished) return messages.publishingChangesLive; return contentStatusLabel(item.status, messages) }
function contentStatusLabel(status: ContentStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, publish_failed: messages.publishFailedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus, pending_removal: messages.pendingRemovalStatus }[status] }
function isPublicationPending(status: ContentStatus) { return status === 'publishing' || status === 'unpublishing' }
