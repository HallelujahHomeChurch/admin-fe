import { NoFilterMatches } from '../components/patterns/NoFilterMatches'
import { Button, DataTableFrame, DatePicker, Dialog, IconButton, PaginationBar, Select, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Eye } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { listCopy } from '../components/patterns/list-copy'
import { useAuth } from '../auth/auth-context'
import { AdminPageHeader } from '../components/patterns'
import type { AuditEvent, AuditEventQuery } from '../lib/audit-api'
import { nextSort, type SortDirection } from '../lib/table-sort'
import { useLocale } from '../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '稽核紀錄', from: '開始', to: '結束', action: '操作', outcome: '結果', all: '全部', apply: '套用', time: '時間', actor: '操作者', resource: '資源', source: '來源', details: '查看詳細資料', detailTitle: '稽核事件詳細資料', requestId: '請求識別碼', metadata: '中繼資料', close: '關閉', previous: '上一頁', next: '下一頁', empty: '此範圍沒有稽核紀錄。', error: '無法載入稽核紀錄。', unavailableActor: '帳號已停用或刪除', unresolvedActor: '名稱暫時無法載入', serviceActor: '系統服務', unknownResource: '其他資源', unknownSource: '其他服務' },
  'zh-Hans': { title: '审核记录', from: '开始', to: '结束', action: '操作', outcome: '结果', all: '全部', apply: '套用', time: '时间', actor: '操作者', resource: '资源', source: '来源', details: '查看详细资料', detailTitle: '审核事件详细资料', requestId: '请求识别码', metadata: '中继资料', close: '关闭', previous: '上一页', next: '下一页', empty: '此范围没有审核记录。', error: '无法加载审核记录。', unavailableActor: '账号已停用或删除', unresolvedActor: '名称暂时无法加载', serviceActor: '系统服务', unknownResource: '其他资源', unknownSource: '其他服务' },
  en: { title: 'Audit log', from: 'From', to: 'To', action: 'Action', outcome: 'Outcome', all: 'All', apply: 'Apply', time: 'Time', actor: 'Actor', resource: 'Resource', source: 'Source', details: 'View details', detailTitle: 'Audit event details', requestId: 'Request ID', metadata: 'Metadata', close: 'Close', previous: 'Previous', next: 'Next', empty: 'No audit events in this range.', error: 'Audit events could not be loaded.', unavailableActor: 'Inactive or deleted account', unresolvedActor: 'Name temporarily unavailable', serviceActor: 'System service', unknownResource: 'Other resource', unknownSource: 'Other service' },
  ja: { title: '監査ログ', from: '開始', to: '終了', action: '操作', outcome: '結果', all: 'すべて', apply: '適用', time: '日時', actor: '実行者', resource: 'リソース', source: '発生元', details: '詳細を表示', detailTitle: '監査イベントの詳細', requestId: 'リクエスト ID', metadata: 'メタデータ', close: '閉じる', previous: '前へ', next: '次へ', empty: 'この期間の監査イベントはありません。', error: '監査イベントを読み込めません。', unavailableActor: '無効または削除済みのアカウント', unresolvedActor: '名前を一時的に取得できません', serviceActor: 'システムサービス', unknownResource: 'その他のリソース', unknownSource: 'その他のサービス' },
  ko: { title: '감사 로그', from: '시작', to: '종료', action: '작업', outcome: '결과', all: '전체', apply: '적용', time: '시간', actor: '작업자', resource: '리소스', source: '출처', details: '세부 정보 보기', detailTitle: '감사 이벤트 세부 정보', requestId: '요청 ID', metadata: '메타데이터', close: '닫기', previous: '이전', next: '다음', empty: '이 기간에는 감사 이벤트가 없습니다.', error: '감사 이벤트를 불러올 수 없습니다.', unavailableActor: '비활성 또는 삭제된 계정', unresolvedActor: '이름을 일시적으로 불러올 수 없음', serviceActor: '시스템 서비스', unknownResource: '기타 리소스', unknownSource: '기타 서비스' },
} as const

type Filters = { from: string; to: string; outcome: '' | AuditEvent['outcome'] }

export function AuditLogPage() {
  const { auditApi } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [params, setParams] = useSearchParams()
  const sortKey = auditSortKey(params.get('sort'))
  const direction: SortDirection = params.get('direction') === 'asc' ? 'asc' : 'desc'
  const queryText = params.get('q')?.trim() || undefined
  const appliedFilters = useMemo(() => filtersFromParams(params), [params])
  const [filters, setFilters] = useState<Filters>(() => appliedFilters)
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [nextCursor, setNextCursor] = useState<string>()
  const [page, setPage] = useState(1)
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined])
  const [detail, setDetail] = useState<AuditEvent | null>(null)
  const [error, setError] = useState<null | { retry: () => void }>(null)
  const detailSequence = useRef(0)
  const [loading, setLoading] = useState(true)
  const detailTrigger = useRef<HTMLElement | null>(null)
  const loadSequence = useRef(0)

  const load = useCallback(async (cursor?: string, targetPage = 1) => {
    const sequence = ++loadSequence.current
    detailSequence.current++
    setDetail(null)
    setError(null); setLoading(true)
    try {
      const result = await auditApi.listEvents(toQuery(appliedFilters, cursor, sortKey, direction, queryText))
      if (sequence !== loadSequence.current) return
      setEvents(result.events)
      setNextCursor(result.nextCursor)
      setPage(targetPage)
      setDetail(null)
    } catch { if (sequence === loadSequence.current) {
      setEvents([])
      setNextCursor(undefined)
      setError({ retry: () => void load(cursor, targetPage) })
    } }
    finally { if (sequence === loadSequence.current) setLoading(false) }
  }, [appliedFilters, auditApi, direction, queryText, sortKey])

  useEffect(() => { setFilters(appliedFilters); setCursors([undefined]); void load() }, [appliedFilters, load])

  async function inspect(event: AuditEvent) {
    if (loading) return
    const sequence = ++detailSequence.current
    setError(null)
    try {
      const result = await auditApi.getEvent(event.eventId)
      if (sequence === detailSequence.current) setDetail(result)
    } catch {
      if (sequence === detailSequence.current) setError({ retry: () => void inspect(event) })
    }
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

  const countLabel = `${listCopy[locale].page} · ${events.length} ${labels.title}`
  return <section className="page-stack audit-log-page">
    <AdminPageHeader title={labels.title} countLabel={countLabel} />
    <form className="audit-filter-card" onSubmit={(event) => { event.preventDefault(); applyFilters() }}>
      <DatePicker label={labels.from} value={filters.from} onChange={(from) => setFilters({ ...filters, from: from ?? '' })} isRequired labels={{ calendar: labels.from, previous: labels.previous, next: labels.next }} />
      <DatePicker label={labels.to} value={filters.to} onChange={(to) => setFilters({ ...filters, to: to ?? '' })} isRequired labels={{ calendar: labels.to, previous: labels.previous, next: labels.next }} />
      <Select label={labels.outcome} items={[{ id: '', label: labels.all }, { id: 'success', label: 'success' }, { id: 'failure', label: 'failure' }, { id: 'denied', label: 'denied' }]} selectedKey={filters.outcome} onSelectionChange={(outcome) => setFilters({ ...filters, outcome: outcome as Filters['outcome'] })} />
      <Button type="submit">{labels.apply}</Button>
    </form>
    {error ? <p className="error-notice" role="alert">{labels.error} <Button variant="ghost" onPress={error.retry}>{listCopy[locale].retry}</Button></p> : null}
    <DataTableFrame className="cms-list-frame audit-table-frame" footer={<PaginationBar countLabel={countLabel} page={page} totalPages={page + Number(Boolean(nextCursor))} onPageChange={changePage} labels={{ previous: labels.previous, next: labels.next }} />}>
      <table className="data-table" aria-busy={loading}><thead><tr><SortableColumnHeader direction={sortKey === 'time' ? direction : undefined} onSort={() => changeSort('time', 'desc')}>{labels.time}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'action' ? direction : undefined} onSort={() => changeSort('action')}>{labels.action}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'actor' ? direction : undefined} onSort={() => changeSort('actor')}>{labels.actor}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'resource' ? direction : undefined} onSort={() => changeSort('resource')}>{labels.resource}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'source' ? direction : undefined} onSort={() => changeSort('source')}>{labels.source}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'outcome' ? direction : undefined} onSort={() => changeSort('outcome')}>{labels.outcome}</SortableColumnHeader><th data-sort-excluded="detail"><span className="sr-only">{labels.details}</span></th></tr></thead><tbody>
        {events.map((event) => <tr key={event.eventId}><td>{formatDate(locale, event.occurredAt)}</td><td><strong>{event.action}</strong></td><td>{actorLabel(event, locale, labels)}</td><td>{resourceLabel(event.resourceType, locale, labels.unknownResource)}</td><td>{sourceLabel(event.sourceService, locale, labels.unknownSource)}</td><td><StatusBadge tone={event.outcome === 'success' ? 'success' : event.outcome === 'denied' ? 'warning' : 'danger'}>{event.outcome}</StatusBadge></td><td><IconButton aria-label={labels.details} icon={<Eye size={16} aria-hidden="true" />} size="sm" variant="ghost" onPress={(pressEvent) => { detailTrigger.current = pressEvent.target as HTMLElement; void inspect(event) }} /></td></tr>)}
        {!loading && !error && !events.length ? <tr><td className="empty-table-cell" colSpan={7}>{queryText || appliedFilters.outcome ? <NoFilterMatches filters={['q','outcome']} /> : labels.empty}</td></tr> : null}
      </tbody></table>
    </DataTableFrame>
    <Dialog isOpen={Boolean(detail)} onOpenChange={(open) => { if (!open) { setDetail(null); queueMicrotask(() => detailTrigger.current?.focus()) } }} title={labels.detailTitle} closeLabel={labels.close}>{detail ? <div className="audit-detail-dialog"><dl className="data-request-facts audit-detail-facts"><div><dt>{labels.requestId}</dt><dd className="audit-identifier">{detail.requestId}</dd></div><div><dt>{labels.action}</dt><dd>{detail.action}</dd></div><div><dt>{labels.actor}</dt><dd className="audit-identifier">{detail.actorType}:{detail.actorId}</dd></div><div><dt>{labels.resource}</dt><dd className="audit-identifier">{detail.resourceType}:{detail.resourceId}</dd></div>{detail.traceId ? <div><dt>Trace ID</dt><dd className="audit-identifier">{detail.traceId}</dd></div> : null}</dl><section><h3>{labels.metadata}</h3><pre>{JSON.stringify(detail.metadata, null, 2)}</pre></section></div> : <span />}</Dialog>
  </section>
}

function defaultFilters(): Filters {
  const to = new Date()
  const from = new Date(to)
  from.setUTCDate(from.getUTCDate() - 7)
  return { from: inputDate(from), to: inputDate(to), outcome: '' }
}

function filtersFromParams(params: URLSearchParams): Filters {
  const defaults = defaultFilters()
  const outcome = params.get('outcome')
  return {
    from: params.get('from') || defaults.from,
    to: params.get('to') || defaults.to,
    outcome: outcome === 'success' || outcome === 'failure' || outcome === 'denied' ? outcome : '',
  }
}

function toQuery(filters: Filters, cursor: string | undefined, sort: NonNullable<ReturnType<typeof auditSortKey>>, direction: SortDirection, q?: string): AuditEventQuery {
  const exclusiveTo = new Date(`${filters.to}T00:00:00.000Z`)
  exclusiveTo.setUTCDate(exclusiveTo.getUTCDate() + 1)
  return {
    from: `${filters.from}T00:00:00.000Z`,
    to: exclusiveTo.toISOString(),
    outcome: filters.outcome || undefined,
    q,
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
function actorLabel(event: AuditEvent, locale: string, labels: typeof copy[keyof typeof copy]) {
  if (event.actorType === 'user') return event.actorAvailable === false ? labels.unavailableActor : event.actorDisplayName || labels.unresolvedActor
  if (event.actorType === 'service' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(event.actorId)) {
    const label = ({ 'zh-Hant': '服務帳號', 'zh-Hans': '服务帐号', ja: 'サービスアカウント', ko: '서비스 계정' } as Record<string, string>)[locale] ?? 'Service account'
    return `${label} · ${event.actorId}`
  }
  return `${labels.serviceActor} · ${sourceLabel(event.actorId, locale, event.actorId)}`
}
function resourceLabel(value: string, locale: string, fallback: string) { return ({ user: ['使用者', 'User'], role: ['角色', 'Role'], permission: ['權限', 'Permission'], campaign: ['通知', 'Notification'], bulletin: ['週報', 'Bulletin'], org_unit: ['組織單位', 'Organization unit'], membership: ['會員資格', 'Membership'], audit_query: ['稽核查詢', 'Audit query'] } as Record<string, [string, string]>)[value]?.[locale.startsWith('zh') ? 0 : 1] ?? fallback }
function sourceLabel(value: string, locale: string, fallback: string) { return ({ 'account-api': ['帳號服務', 'Account'], 'operations-api': ['教會營運', 'Operations'], 'hhc-web-api': ['網站管理', 'Website'], 'engagement-api': ['通知管理', 'Notifications'], 'asset-api': ['檔案服務', 'Assets'], 'api-gateway': ['API 閘道', 'API gateway'], 'audit-log': ['稽核服務', 'Audit'] } as Record<string, [string, string]>)[value]?.[locale.startsWith('zh') ? 0 : 1] ?? fallback }
