import { Button, DataTableFrame, Dialog, PaginationBar, Select, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import type { AuditEvent, AuditEventQuery } from '../lib/audit-api'
import { nextSort, type SortDirection } from '../lib/table-sort'
import { useLocale } from '../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '稽核紀錄', description: '查詢已去識別與過濾的管理操作紀錄。', from: '開始日期', to: '結束日期', action: '操作', outcome: '結果', resourceType: '資源類型', all: '全部', apply: '套用篩選', time: '時間', actor: '操作者', resource: '資源', source: '來源', details: '查看詳細資料', detailTitle: '稽核事件詳細資料', requestId: '請求識別碼', metadata: '中繼資料', close: '關閉', previous: '上一頁', next: '下一頁', empty: '此範圍沒有稽核紀錄。', error: '無法載入稽核紀錄。' },
  'zh-Hans': { title: '审核记录', description: '查询已去识别与过滤的管理操作记录。', from: '开始日期', to: '结束日期', action: '操作', outcome: '结果', resourceType: '资源类型', all: '全部', apply: '套用筛选', time: '时间', actor: '操作者', resource: '资源', source: '来源', details: '查看详细资料', detailTitle: '审核事件详细资料', requestId: '请求识别码', metadata: '中继资料', close: '关闭', previous: '上一页', next: '下一页', empty: '此范围没有审核记录。', error: '无法加载审核记录。' },
  en: { title: 'Audit log', description: 'Query redacted and allowlisted administrative events.', from: 'From date', to: 'To date', action: 'Action', outcome: 'Outcome', resourceType: 'Resource type', all: 'All', apply: 'Apply filters', time: 'Time', actor: 'Actor', resource: 'Resource', source: 'Source', details: 'View details', detailTitle: 'Audit event details', requestId: 'Request ID', metadata: 'Metadata', close: 'Close', previous: 'Previous', next: 'Next', empty: 'No audit events in this range.', error: 'Audit events could not be loaded.' },
  ja: { title: '監査ログ', description: '編集済みで許可された管理イベントを検索します。', from: '開始日', to: '終了日', action: '操作', outcome: '結果', resourceType: 'リソース種別', all: 'すべて', apply: 'フィルターを適用', time: '日時', actor: '実行者', resource: 'リソース', source: '発生元', details: '詳細を表示', detailTitle: '監査イベントの詳細', requestId: 'リクエスト ID', metadata: 'メタデータ', close: '閉じる', previous: '前へ', next: '次へ', empty: 'この期間の監査イベントはありません。', error: '監査イベントを読み込めません。' },
  ko: { title: '감사 로그', description: '마스킹되고 허용된 관리 이벤트를 조회합니다.', from: '시작일', to: '종료일', action: '작업', outcome: '결과', resourceType: '리소스 유형', all: '전체', apply: '필터 적용', time: '시간', actor: '작업자', resource: '리소스', source: '출처', details: '세부 정보 보기', detailTitle: '감사 이벤트 세부 정보', requestId: '요청 ID', metadata: '메타데이터', close: '닫기', previous: '이전', next: '다음', empty: '이 기간에는 감사 이벤트가 없습니다.', error: '감사 이벤트를 불러올 수 없습니다.' },
} as const

type Filters = { from: string; to: string; action: string; outcome: '' | AuditEvent['outcome']; resourceType: string }

export function AuditLogPage() {
  const { auditApi } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [params, setParams] = useSearchParams()
  const sortKey = auditSortKey(params.get('sort'))
  const direction: SortDirection = params.get('direction') === 'asc' ? 'asc' : 'desc'
  const appliedFilters = useMemo(() => filtersFromParams(params), [params])
  const [filters, setFilters] = useState<Filters>(() => appliedFilters)
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [nextCursor, setNextCursor] = useState<string>()
  const [page, setPage] = useState(1)
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined])
  const [detail, setDetail] = useState<AuditEvent | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const detailTrigger = useRef<HTMLElement | null>(null)
  const loadSequence = useRef(0)

  const load = useCallback(async (cursor?: string, targetPage = 1) => {
    const sequence = ++loadSequence.current
    setError(false); setLoading(true)
    try {
      const result = await auditApi.listEvents(toQuery(appliedFilters, cursor, sortKey, direction))
      if (sequence !== loadSequence.current) return
      setEvents(result.events)
      setNextCursor(result.nextCursor)
      setPage(targetPage)
      setDetail(null)
    } catch { if (sequence === loadSequence.current) setError(true) }
    finally { if (sequence === loadSequence.current) setLoading(false) }
  }, [appliedFilters, auditApi, direction, sortKey])

  useEffect(() => { setFilters(appliedFilters); setCursors([undefined]); void load() }, [appliedFilters, load])

  async function inspect(event: AuditEvent) {
    setError(false)
    try { setDetail(await auditApi.getEvent(event.eventId)) }
    catch { setError(true) }
  }

  function changeSort(key: NonNullable<ReturnType<typeof auditSortKey>>, firstDirection: SortDirection = 'asc') {
    const next = nextSort({ key: sortKey, direction }, key, firstDirection)
    const values = new URLSearchParams(params)
    values.set('sort', next.key); values.set('direction', next.direction)
    setParams(values, { replace: true })
  }

  function applyFilters() {
    const values = new URLSearchParams(params)
    for (const [key, value] of Object.entries(filters)) {
      if (value) values.set(key, value)
      else values.delete(key)
    }
    setParams(values, { replace: true })
  }

  function changePage(targetPage: number) {
    if (targetPage === page + 1 && nextCursor) {
      setCursors((current) => [...current.slice(0, page), nextCursor])
      void load(nextCursor, targetPage)
    } else if (targetPage < page) {
      void load(cursors[targetPage - 1], targetPage)
    }
  }

  return <section className="page-stack audit-log-page">
    <header className="audit-log-header"><h1>{labels.title}</h1><p>{labels.description}</p></header>
    <form className="operations-form-grid audit-filter-card" onSubmit={(event) => { event.preventDefault(); applyFilters() }}>
      <label>{labels.from}<input aria-label={labels.from} required type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></label>
      <label>{labels.to}<input aria-label={labels.to} required type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></label>
      <label>{labels.action}<input aria-label={labels.action} value={filters.action} onChange={(event) => setFilters({ ...filters, action: event.target.value })} /></label>
      <Select label={labels.outcome} items={[{ id: '', label: labels.all }, { id: 'success', label: 'success' }, { id: 'failure', label: 'failure' }, { id: 'denied', label: 'denied' }]} selectedKey={filters.outcome} onSelectionChange={(outcome) => setFilters({ ...filters, outcome: outcome as Filters['outcome'] })} />
      <label>{labels.resourceType}<input aria-label={labels.resourceType} value={filters.resourceType} onChange={(event) => setFilters({ ...filters, resourceType: event.target.value })} /></label>
      <div><Button type="submit">{labels.apply}</Button></div>
    </form>
    {error ? <p className="error-notice" role="alert">{labels.error}</p> : null}
    <DataTableFrame className="cms-list-frame audit-table-frame" footer={<PaginationBar countLabel={`${events.length} ${labels.title}`} page={page} totalPages={page + Number(Boolean(nextCursor))} onPageChange={changePage} labels={{ previous: labels.previous, next: labels.next }} />}>
      <table className="data-table" aria-busy={loading}><thead><tr><SortableColumnHeader direction={sortKey === 'time' ? direction : undefined} onSort={() => changeSort('time', 'desc')}>{labels.time}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'action' ? direction : undefined} onSort={() => changeSort('action')}>{labels.action}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'actor' ? direction : undefined} onSort={() => changeSort('actor')}>{labels.actor}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'resource' ? direction : undefined} onSort={() => changeSort('resource')}>{labels.resource}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'outcome' ? direction : undefined} onSort={() => changeSort('outcome')}>{labels.outcome}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'source' ? direction : undefined} onSort={() => changeSort('source')}>{labels.source}</SortableColumnHeader><th data-sort-excluded="detail"><span className="sr-only">{labels.details}</span></th></tr></thead><tbody>
        {events.map((event) => <tr key={event.eventId}><td>{formatDate(locale, event.occurredAt)}</td><td><strong>{event.action}</strong></td><td>{event.actorId}</td><td>{event.resourceType}:{event.resourceId}</td><td><StatusBadge tone={event.outcome === 'success' ? 'success' : event.outcome === 'denied' ? 'warning' : 'danger'}>{event.outcome}</StatusBadge></td><td>{event.sourceService}</td><td><Button size="sm" variant="outline" onPress={(pressEvent) => { detailTrigger.current = pressEvent.target as HTMLElement; void inspect(event) }}>{labels.details}</Button></td></tr>)}
        {!loading && !events.length ? <tr><td className="empty-table-cell" colSpan={7}>{labels.empty}</td></tr> : null}
      </tbody></table>
    </DataTableFrame>
    <Dialog isOpen={Boolean(detail)} onOpenChange={(open) => { if (!open) { setDetail(null); queueMicrotask(() => detailTrigger.current?.focus()) } }} title={labels.detailTitle} closeLabel={labels.close}>{detail ? <div className="audit-detail-dialog"><dl className="data-request-facts"><div><dt>{labels.requestId}</dt><dd>{detail.requestId}</dd></div><div><dt>{labels.action}</dt><dd>{detail.action}</dd></div><div><dt>{labels.actor}</dt><dd>{detail.actorType}:{detail.actorId}</dd></div><div><dt>{labels.resource}</dt><dd>{detail.resourceType}:{detail.resourceId}</dd></div></dl><section><h3>{labels.metadata}</h3><pre>{JSON.stringify(detail.metadata, null, 2)}</pre></section></div> : <span />}</Dialog>
  </section>
}

function defaultFilters(): Filters {
  const to = new Date()
  const from = new Date(to)
  from.setUTCDate(from.getUTCDate() - 7)
  return { from: inputDate(from), to: inputDate(to), action: '', outcome: '', resourceType: '' }
}

function filtersFromParams(params: URLSearchParams): Filters {
  const defaults = defaultFilters()
  const outcome = params.get('outcome')
  return {
    from: params.get('from') || defaults.from,
    to: params.get('to') || defaults.to,
    action: params.get('action') || '',
    outcome: outcome === 'success' || outcome === 'failure' || outcome === 'denied' ? outcome : '',
    resourceType: params.get('resourceType') || '',
  }
}

function toQuery(filters: Filters, cursor: string | undefined, sort: NonNullable<ReturnType<typeof auditSortKey>>, direction: SortDirection): AuditEventQuery {
  const exclusiveTo = new Date(`${filters.to}T00:00:00.000Z`)
  exclusiveTo.setUTCDate(exclusiveTo.getUTCDate() + 1)
  return {
    from: `${filters.from}T00:00:00.000Z`,
    to: exclusiveTo.toISOString(),
    action: filters.action.trim() || undefined,
    outcome: filters.outcome || undefined,
    resourceType: filters.resourceType.trim() || undefined,
    cursor,
    limit: 50,
    ...(sort === 'time' && direction === 'desc' ? {} : { sort, direction }),
  }
}

function auditSortKey(value: string | null): NonNullable<AuditEventQuery['sort']> {
  return value && ['time', 'action', 'actor', 'resource', 'outcome', 'source'].includes(value) ? value as NonNullable<AuditEventQuery['sort']> : 'time'
}

function inputDate(value: Date) { return value.toISOString().slice(0, 10) }
function formatDate(locale: string, value: string) { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
