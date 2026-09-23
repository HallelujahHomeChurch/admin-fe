import { AlertDialog, Button, DataTableFrame, Dialog, PaginationBar, Select, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasCapability, hasPermission } from '../lib/access-control'
import { ApiError, type DSRExecution, type DSRExecutionStatus, type DSRRequest, type DSRRequestStatus, type DSRRequestType } from '../lib/api'
import { nextSort, type SortDirection } from '../lib/table-sort'
import { useLocale, type AdminMessages } from '../preferences/locale-context'

const requestTypes: DSRRequestType[] = ['access_export', 'correction', 'restrict_processing', 'erasure']
const requestStatuses: DSRRequestStatus[] = ['submitted', 'in_review', 'processing', 'action_required', 'completed', 'rejected', 'cancelled']
const rejectionReasons = ['DSR_IDENTITY_UNVERIFIED', 'DSR_REQUEST_OUT_OF_SCOPE', 'DSR_REQUEST_DUPLICATE', 'DSR_REQUEST_INVALID'] as const
const pageSize = 20

export function DataRequestsPage() {
  const { api, capabilities, profile } = useAuth()
  const { locale, messages } = useLocale()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [requests, setRequests] = useState<DSRRequest[]>([])
  const [detail, setDetail] = useState<DSRRequest | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canRead = capabilities.dsr.enabled && hasCapability(profile, 'dsr:read')
  const canManage = hasPermission(profile, 'dsr:manage')
  const status = enumParam(params.get('status'), requestStatuses)
  const requestType = enumParam(params.get('type'), requestTypes)
  const page = positiveInteger(params.get('page'))
  const sortKey = dsrSortKey(params.get('sort'))
  const sortDirection: SortDirection = params.get('direction') === 'asc' ? 'asc' : 'desc'

  const loadList = useCallback(async (signal?: AbortSignal) => {
    const response = await api.listDSRRequests({ status, requestType, page, perPage: pageSize, sort: sortKey ?? undefined, direction: sortKey ? sortDirection : undefined, signal })
    if (response.requests.length === 0 && page > 1) {
      const next = new URLSearchParams(params)
      if (page === 2) next.delete('page')
      else next.set('page', String(page - 1))
      setParams(next, { replace: true })
      return
    }
    setRequests(response.requests)
  }, [api, page, params, requestType, setParams, sortDirection, sortKey, status])

  const loadDetail = useCallback(async (id: string, signal?: AbortSignal) => {
    const next = await api.getDSRRequest(id, signal)
    setDetail(next)
    return next
  }, [api])

  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void loadList(controller.signal)
      .catch((nextError) => { if (!isAbortError(nextError)) setError(messages.loadDataRequestsError) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [canRead, loadList, messages.loadDataRequestsError])

  if (!canRead) return null

  function setFilter(key: 'status' | 'type', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('page')
    setDetail(null)
    setParams(next, { replace: true })
  }

  async function selectRequest(request: DSRRequest) {
    setError(null)
    try { await loadDetail(request.id) }
    catch { setError(messages.loadDataRequestsError) }
  }

  async function mutate(action: () => Promise<unknown>, close?: () => void) {
    if (!detail || !canManage) return
    setError(null)
    try {
      await action()
      await Promise.all([loadDetail(detail.id), loadList()])
      close?.()
      toast.add({ message: messages.requestUpdated, tone: 'success' })
    } catch (nextError) {
      if (nextError instanceof ApiError && nextError.status === 409) {
        await Promise.all([loadDetail(detail.id), loadList()]).catch(() => undefined)
        setError(messages.requestConflict)
      } else setError(messages.updateDataRequestError)
    }
  }

  function setPage(nextPage: number) {
    const next = new URLSearchParams(params)
    if (nextPage <= 1) next.delete('page')
    else next.set('page', String(nextPage))
    setDetail(null)
    setParams(next, { replace: true })
  }

  function changeSort(key: NonNullable<ReturnType<typeof dsrSortKey>>, firstDirection: SortDirection = 'asc') {
    const nextSortState = nextSort(sortKey ? { key: sortKey, direction: sortDirection } : null, key, firstDirection)
    const next = new URLSearchParams(params)
    next.set('sort', nextSortState.key); next.set('direction', nextSortState.direction); next.delete('page')
    setDetail(null); setParams(next, { replace: true })
  }

  return (
    <section className="page-stack data-requests-page">
      <h1 className="sr-only">{messages.dataRequests}</h1>
      <div className="data-requests-layout">
        <section className="data-requests-queue" aria-label={messages.dataRequests}>
          <div className="list-toolbar"><div className="toolbar-left">
            <Select label={messages.requestStatus} items={[{ id: 'all', label: messages.allStatuses }, ...requestStatuses.map((value) => ({ id: value, label: statusLabel(messages, value) }))]} selectedKey={status ?? 'all'} onSelectionChange={(value) => setFilter('status', value === 'all' ? '' : value)} />
            <Select label={messages.requestType} items={[{ id: 'all', label: messages.allRequestTypes }, ...requestTypes.map((value) => ({ id: value, label: typeLabel(messages, value) }))]} selectedKey={requestType ?? 'all'} onSelectionChange={(value) => setFilter('type', value === 'all' ? '' : value)} />
          </div></div>
          {error ? <p className="error-notice" role="alert">{error}</p> : null}
          <DataTableFrame footer={<PaginationBar countLabel={messages.dataRequests} page={page} totalPages={requests.length < pageSize ? page : page + 1} onPageChange={setPage} labels={{ navigation: messages.dataRequests, previous: messages.previous, next: messages.next }} />}>
            <table className="data-table data-requests-table"><thead><tr><SortableColumnHeader direction={sortKey === 'type' ? sortDirection : undefined} onSort={() => changeSort('type')}>{messages.requestType}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'status' ? sortDirection : undefined} onSort={() => changeSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'submitted' ? sortDirection : undefined} onSort={() => changeSort('submitted', 'desc')}>{messages.submittedAt}</SortableColumnHeader></tr></thead>
              <tbody aria-busy={loading}>{!loading && requests.length === 0 ? <tr><td className="empty-table-cell" colSpan={3}>{messages.noDataRequests}</td></tr> : null}{requests.map((request) => <tr className={detail?.id === request.id ? 'is-selected' : ''} key={request.id}><td data-column-kind="primary" data-label={messages.requestType}><button aria-label={`${typeLabel(messages, request.request_type)} ${request.id}`} className="table-row-action" onClick={() => void selectRequest(request)}><span>{typeLabel(messages, request.request_type)}</span><code>{request.id.slice(0, 8)}…{request.id.slice(-4)}</code></button></td><td data-label={messages.status}><StatusBadge tone={statusTone(request.status)}>{statusLabel(messages, request.status)}</StatusBadge></td><td data-label={messages.submittedAt}>{formatDate(locale, request.submitted_at)}</td></tr>)}</tbody>
            </table>
          </DataTableFrame>
        </section>
        {detail ? <RequestDetail request={detail} canManage={canManage} messages={messages} locale={locale} mutate={mutate} api={api} /> : <div className="data-requests-empty-detail">{messages.selectDataRequest}</div>}
      </div>
    </section>
  )
}

function RequestDetail({ api, canManage, locale, messages, mutate, request }: { api: ReturnType<typeof useAuth>['api']; canManage: boolean; locale: string; messages: AdminMessages; mutate: (action: () => Promise<unknown>, close?: () => void) => Promise<void>; request: DSRRequest }) {
  const canApprove = request.request_type === 'correction' && ['submitted', 'in_review'].includes(request.status) || request.request_type === 'erasure' && request.status === 'in_review'
  const canReject = ['submitted', 'in_review'].includes(request.status)
  return <section className="data-request-detail" aria-labelledby="data-request-detail-title">
    <header><div><h2 id="data-request-detail-title">{messages.requestDetails}</h2><code>{request.id}</code></div><StatusBadge tone={statusTone(request.status)}>{statusLabel(messages, request.status)}</StatusBadge></header>
    <dl className="data-request-facts"><div><dt>{messages.requestType}</dt><dd>{typeLabel(messages, request.request_type)}</dd></div><div><dt>{messages.submittedAt}</dt><dd>{formatDate(locale, request.submitted_at)}</dd></div></dl>
    {canManage && (canApprove || canReject) ? <div className="data-request-actions">
      {canApprove ? <AlertDialog trigger={<Button variant={request.request_type === 'erasure' ? 'danger' : 'primary'}>{messages.approve}</Button>} title={request.request_type === 'erasure' ? messages.approveErasureTitle : messages.approveRequestTitle} description={request.request_type === 'erasure' ? messages.approveErasureDescription : undefined} confirmLabel={request.request_type === 'erasure' ? messages.approveErasure : messages.approveRequest} cancelLabel={messages.cancel} confirmVariant={request.request_type === 'erasure' ? 'danger' : 'primary'} onConfirm={() => mutate(() => api.approveDSRRequest(request.id, request.version))} /> : null}
      {canReject ? <ReasonDialog label={messages.reject} title={messages.rejectRequest} reasons={rejectionReasons} messages={messages} onConfirm={(reason, close) => mutate(() => api.rejectDSRRequest(request.id, request.version, reason), close)} /> : null}
    </div> : null}
    <h3>{messages.executionOwners}</h3>
    <div className="execution-matrix"><table className="data-table"><thead><tr><th data-sort-excluded="execution-matrix">{messages.owner}</th><th data-sort-excluded="execution-matrix">{messages.action}</th><th data-sort-excluded="execution-matrix">{messages.status}</th><th data-sort-excluded="execution-matrix">{messages.attempts}</th><th data-sort-excluded="execution-matrix">{messages.result}</th><th data-sort-excluded="action"><span className="sr-only">{messages.action}</span></th></tr></thead><tbody>{request.executions?.map((execution) => <ExecutionRow api={api} canManage={canManage} execution={execution} key={`${execution.owner}:${execution.action}`} messages={messages} mutate={mutate} request={request} />)}</tbody></table></div>
    {request.events?.length ? <section className="data-request-timeline"><h3>{messages.caseTimeline}</h3><ol>{request.events.map((event, index) => <li key={`${event.created_at}:${index}`}><time>{formatDate(locale, event.created_at)}</time><span>{event.action}</span>{event.reason_code ? <code>{event.reason_code}</code> : null}</li>)}</ol></section> : null}
  </section>
}

function ExecutionRow({ api, canManage, execution, messages, mutate, request }: { api: ReturnType<typeof useAuth>['api']; canManage: boolean; execution: DSRExecution; messages: AdminMessages; mutate: (action: () => Promise<unknown>, close?: () => void) => Promise<void>; request: DSRRequest }) {
  const result = execution.last_error_code ? reasonLabel(messages, execution.last_error_code) : execution.result_summary.reason_codes?.map((code) => reasonLabel(messages, code)).join(', ') ?? '—'
  return <tr><td data-label={messages.owner}>{execution.owner}</td><td data-label={messages.action}>{execution.action}</td><td data-label={messages.status}><StatusBadge tone={executionTone(execution.status)}>{executionLabel(messages, execution.status)}</StatusBadge></td><td data-label={messages.attempts}>{execution.attempt_count}</td><td data-label={messages.result}>{result}</td><td className="data-table-actions">{canManage && request.status === 'action_required' && execution.status === 'failed' ? <Button size="sm" variant="outline" onPress={() => mutate(() => api.retryDSRExecution(request.id, execution.owner, request.version))}>{messages.retry}</Button> : null}{canManage && request.status === 'processing' && execution.status === 'manual' ? <ResolutionDialog execution={execution} messages={messages} onConfirm={(status, reason, close) => mutate(() => api.resolveDSRExecution(request.id, execution.owner, { version: request.version, action: execution.action, expectedAttempt: execution.attempt_count, status, reasonCodes: [reason], ...(status === 'failed' ? { errorCode: reason } : {}) }), close)} /> : null}</td></tr>
}

function ReasonDialog({ label, messages, onConfirm, reasons, title }: { label: string; messages: AdminMessages; onConfirm: (reason: string, close: () => void) => void; reasons: readonly string[]; title: string }) {
  const [reason, setReason] = useState(reasons[0])
  return <Dialog trigger={<Button variant="outline">{label}</Button>} title={title}>{(close) => <div className="data-request-dialog"><Select label={messages.reason} items={reasons.map((value) => ({ id: value, label: reasonLabel(messages, value) }))} selectedKey={reason} onSelectionChange={setReason} /><div className="hhc-dialog__actions"><Button variant="secondary" onPress={close}>{messages.cancel}</Button><Button variant="danger" onPress={() => onConfirm(reason, close)}>{title}</Button></div></div>}</Dialog>
}

function ResolutionDialog({ execution, messages, onConfirm }: { execution: DSRExecution; messages: AdminMessages; onConfirm: (status: 'succeeded' | 'failed' | 'not_applicable', reason: string, close: () => void) => void }) {
  const [status, setStatus] = useState<'succeeded' | 'failed' | 'not_applicable'>('succeeded')
  const [reason, setReason] = useState<string>(() => resolutionReasons(execution, 'succeeded')[0])
  return <Dialog trigger={<Button size="sm" variant="outline">{messages.resolve}</Button>} title={messages.resolveExecution}>{(close) => <div className="data-request-dialog"><Select label={messages.outcome} items={[{ id: 'succeeded', label: messages.dsrExecutionSucceeded }, { id: 'failed', label: messages.dsrExecutionFailed }, { id: 'not_applicable', label: messages.dsrExecutionNotApplicable }]} selectedKey={status} onSelectionChange={(value) => { const next = value as typeof status; setStatus(next); setReason(resolutionReasons(execution, next)[0]) }} /><Select label={messages.reason} items={resolutionReasons(execution, status).map((value) => ({ id: value, label: reasonLabel(messages, value) }))} selectedKey={reason} onSelectionChange={setReason} /><div className="hhc-dialog__actions"><Button variant="secondary" onPress={close}>{messages.cancel}</Button><Button onPress={() => onConfirm(status, reason, close)}>{messages.resolveExecution}</Button></div><span className="sr-only">{execution.owner}</span></div>}</Dialog>
}

function resolutionReasons(execution: DSRExecution, status: 'succeeded' | 'failed' | 'not_applicable') {
  if (status === 'failed') return ['DSR_OWNER_ACTION_REQUIRED']
  if (status === 'not_applicable') return ['DSR_REQUEST_OUT_OF_SCOPE']
  return [execution.action === 'export' ? 'DSR_WEBSITE_MANUAL_CHECK_COMPLETED' : 'DSR_WEBSITE_CORRECTION_APPLIED']
}

function enumParam<T extends string>(value: string | null, values: readonly T[]): T | undefined { return values.includes(value as T) ? value as T : undefined }
function dsrSortKey(value: string | null) { return value && ['type', 'status', 'submitted'].includes(value) ? value as 'type' | 'status' | 'submitted' : null }
function positiveInteger(value: string | null) { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? parsed : 1 }
function isAbortError(error: unknown) { return error instanceof DOMException && error.name === 'AbortError' }
function formatDate(locale: string, value: string) { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
function typeLabel(messages: AdminMessages, value: DSRRequestType) { switch (value) { case 'access_export': return messages.dsrTypeAccessExport; case 'correction': return messages.dsrTypeCorrection; case 'restrict_processing': return messages.dsrTypeRestrictProcessing; case 'erasure': return messages.dsrTypeErasure } }
function statusLabel(messages: AdminMessages, value: DSRRequestStatus) { switch (value) { case 'submitted': return messages.dsrStatusSubmitted; case 'in_review': return messages.dsrStatusInReview; case 'processing': return messages.dsrStatusProcessing; case 'action_required': return messages.dsrStatusActionRequired; case 'completed': return messages.dsrStatusCompleted; case 'rejected': return messages.dsrStatusRejected; case 'cancelled': return messages.dsrStatusCancelled } }
function executionLabel(messages: AdminMessages, value: DSRExecutionStatus) { switch (value) { case 'pending': return messages.dsrExecutionPending; case 'running': return messages.dsrExecutionRunning; case 'succeeded': return messages.dsrExecutionSucceeded; case 'failed': return messages.dsrExecutionFailed; case 'manual': return messages.dsrExecutionManual; case 'not_applicable': return messages.dsrExecutionNotApplicable } }
function statusTone(value: DSRRequestStatus) { return value === 'completed' ? 'success' : value === 'rejected' || value === 'cancelled' ? 'danger' : value === 'action_required' ? 'warning' : 'neutral' }
function executionTone(value: DSRExecutionStatus) { return value === 'succeeded' ? 'success' : value === 'failed' ? 'danger' : value === 'manual' ? 'warning' : 'neutral' }
function reasonLabel(messages: AdminMessages, value: string) { switch (value) { case 'DSR_IDENTITY_UNVERIFIED': return messages.dsrReasonIdentityUnverified; case 'DSR_REQUEST_OUT_OF_SCOPE': return messages.dsrReasonOutOfScope; case 'DSR_REQUEST_DUPLICATE': return messages.dsrReasonDuplicate; case 'DSR_REQUEST_INVALID': return messages.dsrReasonInvalid; case 'DSR_CORRECTION_APPLIED': return messages.dsrReasonCorrectionApplied; case 'DSR_OWNER_ACTION_REQUIRED': return messages.dsrReasonOwnerActionRequired; case 'DSR_WEBSITE_MANUAL_REVIEW_REQUIRED': return messages.dsrReasonWebsiteManualReview; case 'DSR_WEBSITE_MANUAL_CHECK_COMPLETED': return messages.dsrReasonWebsiteManualCheckCompleted; case 'DSR_WEBSITE_CORRECTION_APPLIED': return messages.dsrReasonWebsiteCorrectionApplied; default: return value } }
