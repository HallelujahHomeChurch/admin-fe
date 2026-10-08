import {DSRDeadlinePanel} from './DSRDeadlinePanel'
import {deadlineQueueText} from './dsr-guidance'
import {DSRRestrictionWithdrawal} from './DSRRestrictionWithdrawal'
import { AlertDialog, Button, DataTableFrame, Dialog, PaginationBar, Select, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { hasCapability, hasPermission } from '../lib/access-control'
import { ApiError, type DSRDeadlineSummary, type DSRAssignee, type DSRExecution, type DSRExecutionStatus, type DSRRequest, type DSRRequestStatus, type DSRRequestType } from '../lib/api'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { nextSort, type SortDirection } from '../lib/table-sort'
import { useLocale, type AdminMessages } from '../preferences/locale-context'

import { DSRAttachmentsPanel } from './DSRAttachmentsPanel'
import { DSRExternalIntakeDialog } from './DSRExternalIntakeDialog'
import { DSRNotificationHistoryPanel } from './DSRNotificationHistoryPanel'
import { DSRCasePanel } from './DSRCasePanel'
import { DSRReviewChecklist } from './DSRReviewChecklist'
import { hasCompleteDSRChecklist } from './dsr-guidance'
import { dsrEventLabel, dsrReplyDraft, dsrText, hasDSRExceptions, hasUnverifiedDSRCoverage, nextDSRAction } from './dsr-guidance'

const requestTypes: DSRRequestType[] = ['access_export', 'correction', 'restrict_processing', 'erasure']
const requestStatuses: DSRRequestStatus[] = ['submitted', 'in_review', 'processing', 'action_required', 'completed', 'rejected', 'cancelled']
const rejectionReasons = ['DSR_IDENTITY_UNVERIFIED', 'DSR_REQUEST_OUT_OF_SCOPE', 'DSR_REQUEST_DUPLICATE', 'DSR_REQUEST_INVALID'] as const
const pageSize = 20

export function DataRequestsPage() {
  const { api, capabilities, profile } = useAuth()
  const { locale, messages } = useLocale()
  const loadError = useRef(messages.loadDataRequestsError)
  useEffect(() => { loadError.current = messages.loadDataRequestsError }, [messages.loadDataRequestsError])
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [caseDirty, setCaseDirty] = useState(false)
  const [intakeDirty, setIntakeDirty] = useState(false)
  const unsaved = useUnsavedChanges(caseDirty || intakeDirty)
  const [selectedCases, setSelectedCases] = useState<DSRRequest[]>([])
  const [batchAssignee, setBatchAssignee] = useState('')
  const [assignees, setAssignees] = useState<DSRAssignee[]>([])
  const [searchDraft, setSearchDraft] = useState(params.get('search') ?? '')
  const setParamsRef = useRef(setParams)
  useEffect(() => { setParamsRef.current = setParams }, [setParams])
  const [deadlineSummary,setDeadlineSummary]=useState<DSRDeadlineSummary|null>(null)
  const [summaryUnavailable,setSummaryUnavailable]=useState(false)
  const [requests, setRequests] = useState<DSRRequest[]>([])
  const [detail, setDetail] = useState<DSRRequest | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mutating, setMutating] = useState(false)
  const [now, setNow] = useState(Date.now)
  const selectedID = useRef<string | null>(null)
  const deadlineLabels=deadlineQueueText(locale)
  const text = dsrText(locale)
  const canRead = capabilities.dsr.enabled && hasCapability(profile, 'dsr:read')
  const canManage = hasPermission(profile, 'dsr:manage')
  const workState = enumParam(params.get('work_state'), ['active', 'all', 'manual', 'information', 'notification', 'follow_up', 'withdrawal', 'due', 'overdue', 'deadline_review'] as const) ?? 'active'
  const assignee = enumParam(params.get('assignee'), ['me', 'unassigned'] as const)
  const search = params.get('search') ?? ''
  const caseID = params.get('case')
  const status = enumParam(params.get('status'), requestStatuses)
  const requestType = enumParam(params.get('type'), requestTypes)
  const page = positiveInteger(params.get('page'))
  const sortKey = dsrSortKey(params.get('sort'))
  const sortDirection: SortDirection = params.get('direction') === 'asc' ? 'asc' : 'desc'

  const loadList = useCallback(async (signal?: AbortSignal) => {
    const summaryPromise=api.getDSRDeadlineSummary(signal).then(value=>{if(!signal?.aborted){setDeadlineSummary(value);setSummaryUnavailable(false)}}).catch(()=>{if(!signal?.aborted){setDeadlineSummary(null);setSummaryUnavailable(true)}})
    const response = await api.listDSRRequests({ workState, assignee, search, status, requestType, page, perPage: pageSize, sort: sortKey ?? undefined, direction: sortKey ? sortDirection : undefined, signal })
    if (signal?.aborted) return
    if (response.requests.length === 0 && page > 1) {
      setParamsRef.current(previous => {
        const next = new URLSearchParams(previous)
        if (page === 2) next.delete('page')
        else next.set('page', String(page - 1))
        return next
      }, { replace: true })
      return
    }
    setSelectedCases(previous => previous.filter(selected => response.requests.some(request => request.id === selected.id)))
    await summaryPromise
    if(signal?.aborted)return
    setRequests(response.requests)
    setNow(Date.now())
  }, [api, page, requestType, sortDirection, sortKey, status, workState, assignee, search])

  const loadDetail = useCallback(async (id: string, signal?: AbortSignal) => {
    const next = await api.getDSRRequest(id, signal)
    if (!signal?.aborted && selectedID.current === id) setDetail(next)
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

  useEffect(() => {
    if (!canRead || loading || mutating) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let pending = false
    const schedule = () => { if (!controller.signal.aborted && document.visibilityState === 'visible') timer = setTimeout(() => void refresh(), 30_000) }
    async function refresh() {
      if (pending || controller.signal.aborted || document.visibilityState !== 'visible') return
      pending = true
      try {
        await Promise.all([loadList(controller.signal), ...(selectedID.current ? [loadDetail(selectedID.current, controller.signal)] : [])])
      } catch (nextError) { if (!controller.signal.aborted && !isAbortError(nextError)) setError(messages.loadDataRequestsError) }
      finally { pending = false; schedule() }
    }
    const visibilityChanged = () => { clearTimeout(timer); if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', visibilityChanged)
    schedule()
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visibilityChanged) }
  }, [canRead, detail?.id, loading, mutating, loadList, loadDetail, messages.loadDataRequestsError])

  useEffect(() => {
    if (!canRead || !canManage) return
    const controller = new AbortController()
    void api.listDSRAssignees(controller.signal).then(setAssignees).catch(nextError => { if (!isAbortError(nextError)) setError(messages.loadDataRequestsError) })
    return () => controller.abort()
  }, [api, canRead, canManage, messages.loadDataRequestsError])

  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    selectedID.current = caseID
    setCaseDirty(false)
    setDetail(null)
    if (caseID) void loadDetail(caseID, controller.signal).catch(nextError => { if (!isAbortError(nextError)) setError(loadError.current) })
    return () => controller.abort()
  }, [canRead, caseID, loadDetail])

  if (!canRead) return null

  function setFilter(key: 'status' | 'type' | 'work_state' | 'assignee' | 'search', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('page')
    next.delete('case')
    setSelectedCases([])
    setParams(next, { replace: true })
  }

  function selectRequest(request: DSRRequest) {
    if (caseID === request.id) {
      void loadDetail(request.id).catch(() => setError(messages.loadDataRequestsError))
      return
    }
    const next = new URLSearchParams(params)
    next.set('case', request.id)
    setError(null)
    setParams(next)
  }

  async function reloadCase(requireCorrectionProfile = false) {
 if (!detail) return false
 try { const next = await loadDetail(detail.id); return !requireCorrectionProfile || Boolean(next.account_correction_profile) } catch { setError(messages.loadDataRequestsError); return false }
 }

  async function mutate(action: () => Promise<unknown>, close?: () => void) {
    if (!detail || !canManage || mutating) return false
    setMutating(true)
    setError(null)
    try {
      await action()
      await Promise.all([loadDetail(detail.id), loadList()])
      close?.()
      toast.add({ message: messages.requestUpdated, tone: 'success' })
      return true
    } catch (nextError) {
      if (nextError instanceof ApiError && nextError.status === 409) {
        await Promise.all([loadDetail(detail.id), loadList()]).catch(() => undefined)
        setError(messages.requestConflict)
      } else setError(messages.updateDataRequestError)
      return false
    } finally { setMutating(false) }
  }

  async function assignSelected() {
    if (!canManage || mutating || selectedCases.length === 0 || selectedCases.length > pageSize || loading || selectedCases.some(selected => !requests.some(request => request.id === selected.id))) return
    setMutating(true)
    setError(null)
    try {
      const results = await Promise.allSettled(selectedCases.map(request => api.assignDSRRequest(request.id, request.version, batchAssignee || null)))
      await Promise.all([loadList(), ...(detail ? [loadDetail(detail.id)] : [])])
      setSelectedCases([])
      if (results.some(result => result.status === 'rejected')) setError(text.assignmentFailed)
      else toast.add({ message: messages.requestUpdated, tone: 'success' })
    } catch { setError(messages.updateDataRequestError) }
    finally { setMutating(false) }
  }

  function setPage(nextPage: number) {
    const next = new URLSearchParams(params)
    if (nextPage <= 1) next.delete('page')
    else next.set('page', String(nextPage))
    next.delete('case')
    setSelectedCases([])
    setParams(next, { replace: true })
  }

  function changeSort(key: NonNullable<ReturnType<typeof dsrSortKey>>, firstDirection: SortDirection = 'asc') {
    const nextSortState = nextSort(sortKey ? { key: sortKey, direction: sortDirection } : null, key, firstDirection)
    const next = new URLSearchParams(params)
    next.set('sort', nextSortState.key); next.set('direction', nextSortState.direction); next.delete('page')
    next.delete('case')
    setSelectedCases([])
    selectedID.current = null
    setParams(next, { replace: true })
  }

  return (
    <section className="page-stack data-requests-page">
      {unsaved.dialog}
      <h1 className="sr-only">{messages.dataRequests}</h1>
      {deadlineSummary?<section className="form-stack" aria-label={deadlineLabels.title}><strong>{deadlineLabels.title}</strong>{!deadlineSummary.policy_enabled?<p>{deadlineLabels.inactive}</p>:null}<div className="toolbar-left">{([{key:'overdue',label:deadlineLabels.overdue,count:deadlineSummary.overdue},{key:'due',label:`${deadlineLabels.due} (${deadlineLabels.tomorrow}: ${deadlineSummary.due_tomorrow})`,count:deadlineSummary.due_soon},{key:'deadline_review',label:deadlineLabels.review,count:deadlineSummary.needs_review}] as const).map(item=><Button key={item.key} variant="secondary" onPress={()=>{const next=new URLSearchParams();next.set('work_state',item.key);next.set('sort','due');next.set('direction','asc');setSelectedCases([]);setSearchDraft('');setParams(next,{replace:true})}}>{item.label}: {item.count}</Button>)}</div></section>:summaryUnavailable?<p role="status">{deadlineLabels.unavailable}</p>:null}
      <div className="data-requests-layout">
        <section className="data-requests-queue" aria-label={messages.dataRequests}>
          <div className="list-toolbar"><div className="toolbar-left">
            <Select label={text.workQueue} items={[{ id: 'active', label: text.activeWork }, { id: 'all', label: text.allWork }, { id: 'manual', label: text.manualFilter }, { id: 'information', label: text.informationFilter }, { id: 'notification', label: text.notificationFilter }, { id: 'follow_up', label: text.followUpFilter }, {id:'withdrawal',label:text.withdrawalFilter},{id:'due',label:deadlineLabels.due},{id:'overdue',label:deadlineLabels.overdue},{id:'deadline_review',label:deadlineLabels.review}]} selectedKey={workState} onSelectionChange={(value) => setFilter('work_state', value)} />
            <Select label={messages.requestStatus} items={[{ id: 'all', label: messages.allStatuses }, ...requestStatuses.map((value) => ({ id: value, label: statusLabel(messages, value) }))]} selectedKey={status ?? 'all'} onSelectionChange={(value) => setFilter('status', value === 'all' ? '' : value)} />
            <Select label={messages.requestType} items={[{ id: 'all', label: messages.allRequestTypes }, ...requestTypes.map((value) => ({ id: value, label: typeLabel(messages, value) }))]} selectedKey={requestType ?? 'all'} onSelectionChange={(value) => setFilter('type', value === 'all' ? '' : value)} />
            <Select label={text.assignee} items={[{ id: 'all', label: text.allWork }, { id: 'me', label: text.mine }, { id: 'unassigned', label: text.unassigned }]} selectedKey={assignee ?? 'all'} onSelectionChange={value => setFilter('assignee', value === 'all' ? '' : value)} />
            <form onSubmit={e => { e.preventDefault(); setFilter('search', searchDraft.trim()) }}><label className="content-field">{text.search}<input type="search" maxLength={128} value={searchDraft} onChange={e => setSearchDraft(e.target.value)} /></label><Button type="submit" variant="outline">{text.find}</Button></form>
          </div>{canManage ? <DSRExternalIntakeDialog onDirtyChange={setIntakeDirty} confirmDiscard={unsaved.confirmDiscard} locale={locale} create={input => api.createExternalDSRRequest(input)} onCreated={request => { selectRequest(request); void loadList().catch(() => setError(messages.loadDataRequestsError)) }} /> : null}</div>
          {canManage && selectedCases.length > 0 ? <form className="form-stack" onSubmit={e => { e.preventDefault(); void assignSelected() }}><label>{text.assign}<select value={batchAssignee} onChange={e => setBatchAssignee(e.target.value)}><option value="">{text.unassigned}</option>{assignees.map(staff => <option key={staff.id} value={staff.id}>{staff.name}</option>)}</select></label><Button type="submit" isPending={mutating} isDisabled={loading}>{text.batchAssign} ({selectedCases.length})</Button></form> : null}
          {error ? <p className="error-notice" role="alert">{error}</p> : null}
          <DataTableFrame footer={<PaginationBar countLabel={messages.dataRequests} page={page} totalPages={requests.length < pageSize ? page : page + 1} onPageChange={setPage} labels={{ navigation: messages.dataRequests, previous: messages.previous, next: messages.next }} />}>
            <Button variant="tertiary" onPress={()=>changeSort('due')}>{deadlineLabels.sort}{sortKey==='due'?` (${sortDirection})`:''}</Button><table className="data-table data-requests-table"><thead><tr><SortableColumnHeader direction={sortKey === 'type' ? sortDirection : undefined} onSort={() => changeSort('type')}>{messages.requestType}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'status' ? sortDirection : undefined} onSort={() => changeSort('status')}>{messages.status}</SortableColumnHeader><SortableColumnHeader direction={sortKey === 'submitted' ? sortDirection : undefined} onSort={() => changeSort('submitted', 'desc')}>{messages.submittedAt}</SortableColumnHeader></tr></thead>
              <tbody aria-busy={loading}>{!loading && requests.length === 0 ? <tr><td className="empty-table-cell" colSpan={3}>{messages.noDataRequests}</td></tr> : null}{requests.map((request) => <tr className={detail?.id === request.id ? 'is-selected' : ''} key={request.id}><td data-column-kind="primary" data-label={messages.requestType}>{canManage && !['completed','rejected','cancelled'].includes(request.status) ? <label><input type="checkbox" aria-label={`${text.selectCase} ${request.id}`} checked={selectedCases.some(selected => selected.id === request.id)} disabled={mutating || loading || (selectedCases.length >= pageSize && !selectedCases.some(selected => selected.id === request.id))} onChange={e => { const checked = e.target.checked; setSelectedCases(previous => checked ? previous.length < pageSize ? [...previous, request] : previous : previous.filter(selected => selected.id !== request.id)) }} /></label> : null}<button aria-label={`${typeLabel(messages, request.request_type)} ${request.id}`} className="table-row-action" onClick={() => void selectRequest(request)}><span>{typeLabel(messages, request.request_type)}</span><span>{request.requester?.name ?? request.external_intake?.requester_label}</span><span>{request.requester?.email ?? (request.external_intake ? text.externalSource : text.unavailable)}</span><code>{request.id.slice(0, 8)}…{request.id.slice(-4)}</code></button><p className="dsr-queue-next">{workState === 'notification' ? text.notificationFollowUp : nextDSRAction(request, locale)}</p><small>{text.assignee}: {request.assignee?.name ?? (request.assigned_to ? text.unavailable : text.unassigned)}</small></td><td data-label={messages.status}><StatusBadge tone={request.status === 'completed' && (hasDSRExceptions(request) || hasUnverifiedDSRCoverage(request)) ? 'warning' : statusTone(request.status)}>{statusLabel(messages, request.status)}</StatusBadge></td><td data-label={messages.submittedAt}><time dateTime={request.submitted_at}>{formatDate(locale, request.submitted_at)}</time>{!['completed', 'rejected', 'cancelled'].includes(request.status) ? <small className="dsr-waiting">{text.waiting}: {formatWaiting(locale, request.submitted_at, now)}</small> : null}</td></tr>)}</tbody>
            </table>
          </DataTableFrame>
        </section>
        {detail ? <RequestDetail onDirtyChange={setCaseDirty} confirmDiscard={unsaved.confirmDiscard} key={detail.id} request={detail} assignees={assignees} canManage={canManage} messages={messages} locale={locale} mutate={mutate} api={api} onReload={reloadCase} /> : <div className="data-requests-empty-detail">{messages.selectDataRequest}</div>}
      </div>
    </section>
  )
}

function RequestDetail({ api, assignees, canManage, locale, messages, mutate, request, onReload, onDirtyChange, confirmDiscard }: { onDirtyChange: (dirty: boolean) => void; confirmDiscard: (action: () => void, dirty?: boolean) => void; onReload: (requireCorrectionProfile?: boolean) => Promise<boolean>; approvedAttachment?: boolean; assignees: DSRAssignee[]; api: ReturnType<typeof useAuth>['api']; canManage: boolean; locale: string; messages: AdminMessages; mutate: (action: () => Promise<unknown>, close?: () => void) => Promise<boolean>; request: DSRRequest }) {
  const text = dsrText(locale)
  const { profile } = useAuth()
  const [approvedAttachment, setApprovedAttachment] = useState(false)
  const [dirtyReviews, setDirtyReviews] = useState<Record<string, boolean>>({})
  useEffect(() => { setDirtyReviews({}) }, [request.id])
  const reportDirty = useCallback((key: string, dirty: boolean) => setDirtyReviews(current => current[key] === dirty ? current : {...current, [key]: dirty}), [])
  const dirty = Object.values(dirtyReviews).some(Boolean)
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  const canApprove = !request.external_intake && (request.request_type === 'correction' && ['submitted', 'in_review'].includes(request.status) || request.request_type === 'erasure' && request.status === 'in_review')
  const canReject = ['submitted', 'in_review'].includes(request.status)
  return <section className="data-request-detail" aria-labelledby="data-request-detail-title">
    <header><div><h2 id="data-request-detail-title">{messages.requestDetails}</h2><code>{request.id}</code></div><StatusBadge tone={request.status === 'completed' && (hasDSRExceptions(request) || hasUnverifiedDSRCoverage(request)) ? 'warning' : statusTone(request.status)}>{statusLabel(messages, request.status)}</StatusBadge></header>
    <dl className="data-request-facts"><div><dt>{messages.requestType}</dt><dd>{typeLabel(messages, request.request_type)}</dd></div><div><dt>{messages.submittedAt}</dt><dd>{formatDate(locale, request.submitted_at)}</dd></div></dl>
    {request.decision_public_response ? <p><strong>{text.response}: </strong><span>{request.decision_public_response}</span></p> : request.status === 'rejected' ? <p role="status">{text.refusalPending}</p> : null}
    {request.requester && hasPermission(profile, 'users:read') ? <Link className="hhc-button hhc-button--outline hhc-button--sm" to={`/users/${encodeURIComponent(request.requester.id)}`} target="_blank" rel="noopener noreferrer">{text.accountSource}</Link> : null}
    <DSRDeadlinePanel onDirtyChange={dirty => reportDirty('deadline', dirty)} key={`deadline:${request.id}`} request={request} locale={locale} canManage={canManage} onPreview={(version,received)=>api.previewDSRDeadline(request.id,version,received)} onConfirm={input=>mutate(()=>api.confirmDSRDeadline(request.id,input))} onExtend={input=>mutate(()=>api.extendDSRDeadline(request.id,input))}/>
    <DSRCasePanel onDirtyChange={(key, dirty) => reportDirty(`case:${key}`, dirty)} key={request.id} request={request} locale={locale} canManage={canManage} assignees={assignees} onAssign={(version, assignedTo) => mutate(() => api.assignDSRRequest(request.id, version, assignedTo))} onSave={input => mutate(() => api.reviewDSRRequest(request.id, input))} onVerify={input => mutate(() => api.verifyExternalDSRRequest(request.id, input))} onReload={onReload} onCorrect={input => mutate(() => api.correctDSRAccountProfile(request.id, input))} onFulfil={input => mutate(() => api.fulfilExternalDSRRequest(request.id, input))} />
    {(['account', 'website_manual'] as const).map(owner => <DSRReviewChecklist key={`${request.id}:${owner}`} request={request} owner={owner} locale={locale} canManage={canManage} onDirtyChange={dirty => reportDirty(owner, dirty)} onSave={(version, items) => mutate(() => api.saveDSRChecklist(request.id, owner, version, items))} />)}
    {canManage && (canApprove || canReject) ? <div className="data-request-actions">
      {canApprove ? <AlertDialog trigger={<Button variant={request.request_type === 'erasure' ? 'danger' : 'primary'}>{messages.approve}</Button>} title={request.request_type === 'erasure' ? messages.approveErasureTitle : messages.approveRequestTitle} description={request.request_type === 'erasure' ? messages.approveErasureDescription : undefined} confirmLabel={request.request_type === 'erasure' ? messages.approveErasure : messages.approveRequest} cancelLabel={messages.cancel} confirmVariant={request.request_type === 'erasure' ? 'danger' : 'primary'} onConfirm={async () => { await mutate(() => api.approveDSRRequest(request.id, request.version)) }} /> : null}
      {canReject ? <ReasonDialog onDirtyChange={dirty => reportDirty('rejection', dirty)} confirmDiscard={confirmDiscard} key={request.id} version={request.version} label={messages.reject} title={messages.rejectRequest} reasons={rejectionReasons} messages={messages} onConfirm={(version, reason, response, close) => mutate(() => api.rejectDSRRequest(request.id, version, reason, response), close)} /> : null}
    </div> : null}
    {request.request_type === 'access_export' && !request.external_intake ? <DSRAttachmentsPanel onDirtyChange={(key, dirty) => reportDirty(`attachment:${key}`, dirty)} onApprovedChange={setApprovedAttachment} api={api} request={request} locale={locale} canManage={canManage} mutate={mutate} /> : null}
    {canManage?<DSRRestrictionWithdrawal onDirtyChange={dirty => reportDirty('withdrawal', dirty)} key={`withdrawal:${request.id}`} request={request} locale={locale} onPreview={(owner,version)=>api.previewDSRRestrictionWithdrawal(request.id,owner,version)} onQueue={input=>mutate(()=>api.queueDSRRestrictionWithdrawal(request.id,input))}/>:null}
    <h3>{messages.executionOwners}</h3>
    <div className="execution-matrix"><table className="data-table"><thead><tr><th data-sort-excluded="execution-matrix">{messages.owner}</th><th data-sort-excluded="execution-matrix">{messages.action}</th><th data-sort-excluded="execution-matrix">{messages.status}</th><th data-sort-excluded="execution-matrix">{messages.result}</th><th data-sort-excluded="action"><span className="sr-only">{messages.action}</span></th></tr></thead><tbody>{request.executions?.map((execution) => <ExecutionRow onDirtyChange={dirty => reportDirty(`resolution:${execution.owner}`, dirty)} confirmDiscard={confirmDiscard} checklistReady={!dirtyReviews[execution.owner] && hasCompleteDSRChecklist(request, execution.owner)} approvedAttachment={approvedAttachment} api={api} canManage={canManage} execution={execution} key={`${execution.owner}:${execution.action}`} messages={messages} mutate={mutate} request={request} />)}</tbody></table></div>
    {request.notifications?.length ? <section className="dsr-notifications"><h3>{text.notifications}</h3><p>{text.manualContact}</p><ul>{request.notifications.map((notification, index) => <li key={`${notification.event}:${index}`}><strong>{dsrEventLabel(locale, notification.event)}</strong><p>{text.notificationStates[notification.state]}</p>{notification.delivery_state ? <p>{text.deliveryStates[notification.delivery_state]}</p> : notification.state === 'queued' ? <p>{text.deliveryUnverified}</p> : null}{notification.last_checked_at ? <p>{text.lastStatusCheck}: <time dateTime={notification.last_checked_at}>{formatDate(locale, notification.last_checked_at)}</time></p> : null}{notification.check_failed ? <p role="status">{text.statusCheckFailed}</p> : null}{notification.state === 'retrying' && notification.retry_at ? <p>{text.automaticRetry}: <time dateTime={notification.retry_at}>{formatDate(locale, notification.retry_at)}</time></p> : null}{notification.state === 'expired' ? <p>{text.notificationExpired}</p> : null}{canManage && notification.can_resend && ['received','information-required','action-required','completed','rejected','extended'].includes(notification.event) ? <NotificationResendDialog currentVersion={request.version} locale={locale} messages={messages} onConfirm={version => mutate(() => api.resendDSRNotification(request.id, notification.event, version))} /> : null}</li>)}</ul></section> : null}
    <DSRNotificationHistoryPanel key={`history:${request.id}`} api={api} requestID={request.id} locale={locale} />
    <details className="dsr-diagnostics"><summary>{text.diagnostics}</summary><pre>{JSON.stringify({ version: request.version, executions: request.executions?.map(({ owner, action, attempt_count, last_error_code, result_summary }) => ({ owner, action, attempt_count, last_error_code, reason_codes: result_summary.reason_codes })), events: request.events?.map(({ action, reason_code, actor_type, actor_id }) => ({ action, reason_code, actor_type, actor_id })) }, null, 2)}</pre></details>
    {request.events?.length ? <section className="data-request-timeline"><h3>{messages.caseTimeline}</h3><ol>{request.events.map((event, index) => <li key={`${event.created_at}:${index}`}><time>{formatDate(locale, event.created_at)}</time><span>{dsrEventLabel(locale, event.action)}</span>{event.public_message ? <p className="dsr-public-content">{event.public_message}</p> : null}{event.public_supplement ? <div className="dsr-public-content"><p>{event.public_supplement.description}</p><p>{text.current}: {event.public_supplement.current_value}</p><p>{text.requested}: {event.public_supplement.requested_value}</p></div> : null}{event.reason_code ? <span>{reasonLabel(messages, event.reason_code, locale)}</span> : null}</li>)}</ol></section> : null}
  </section>
}

function ExecutionRow({ onDirtyChange, confirmDiscard, checklistReady, approvedAttachment, api, canManage, execution, messages, mutate, request }: { onDirtyChange: (dirty: boolean) => void; confirmDiscard: (action: () => void, dirty?: boolean) => void; checklistReady: boolean; approvedAttachment?: boolean; api: ReturnType<typeof useAuth>['api']; canManage: boolean; execution: DSRExecution; messages: AdminMessages; mutate: (action: () => Promise<unknown>, close?: () => void) => Promise<boolean>; request: DSRRequest }) {
  const { locale } = useLocale()
  const text = dsrText(locale)
  const summary = execution.result_summary
  const resultLabel = execution.last_error_code === 'DSR_READER_COVERAGE_REQUIRED' ? text.readerCoverageRequired : execution.last_error_code ? reasonLabel(messages, execution.last_error_code, locale) : summary.reason_codes?.map((code) => reasonLabel(messages, code, locale)).join(', ') ?? '—'
  const result = <>{resultLabel}{summary.required_datasets?.length ? <ul>{summary.required_datasets.map(dataset => <li key={dataset}>{text.datasets[dataset as keyof typeof text.datasets] ?? dataset}: {summary.covered_datasets?.includes(dataset) ? text.datasetConfirmed : text.datasetPending}</li>)}</ul> : null}</>
  return <tr><td data-label={messages.owner}>{dsrText(locale).owners[execution.owner] ?? execution.owner}</td><td data-label={messages.action}>{dsrText(locale).actions[execution.action]}</td><td data-label={messages.status}><StatusBadge tone={executionTone(execution.status)}>{executionLabel(messages, execution.status)}</StatusBadge></td><td data-label={messages.result}>{result}{execution.result_summary.review_scope ? <p><strong>{dsrText(locale).scope}: </strong><span>{execution.result_summary.review_scope}</span></p> : null}{execution.result_summary.public_response ? <p><strong>{dsrText(locale).response}: </strong><span>{execution.result_summary.public_response}</span></p> : null}</td><td className="data-table-actions">{canManage && request.status === 'action_required' && execution.status === 'failed' && (request.request_type !== 'restrict_processing' || request.plan_version === 1) ? <Button size="sm" variant="outline" onPress={() => mutate(() => api.retryDSRExecution(request.id, execution.owner, request.version))}>{messages.retry}</Button> : null}{canManage && request.status === 'processing' && !request.information_requested && execution.status === 'manual' ? <ResolutionDialog onDirtyChange={onDirtyChange} confirmDiscard={confirmDiscard} replyDraft={dsrReplyDraft(request, execution.owner, locale)} checklistReady={checklistReady} approvedAttachment={Boolean(approvedAttachment)} canAsk={request.request_type !== 'erasure'} execution={execution} messages={messages} onRequestInformation={(information, close) => mutate(() => api.reviewDSRRequest(request.id, { version: request.version, internal_note: request.internal_note ?? '', information_requested: information, claim: false }), close)} onConfirm={(status, reason, reviewScope, publicResponse, supplement, close) => mutate(() => api.resolveDSRExecution(request.id, execution.owner, { version: request.version, action: execution.action, expectedAttempt: execution.attempt_count, status, reasonCodes: [reason], reviewScope, publicResponse, supplement, ...(status === 'failed' ? { errorCode: reason } : {}) }), close)} /> : null}</td></tr>
}

function ReasonDialog({ onDirtyChange, confirmDiscard, label, messages, onConfirm, reasons, title, version: currentVersion }: { onDirtyChange: (dirty: boolean) => void; confirmDiscard: (action: () => void, dirty?: boolean) => void; version: number; label: string; messages: AdminMessages; onConfirm: (version: number, reason: string, response: string, close: () => void) => void; reasons: readonly string[]; title: string }) {
  const { locale } = useLocale()
  const t = dsrText(locale)
  const [reason, setReason] = useState('')
  const [response, setResponse] = useState('')
  const [version, setVersion] = useState(currentVersion)
  const stale = version !== currentVersion
  const [open, setOpen] = useState(false)
  const dirty = open && Boolean(reason || response)
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  const finish = () => { setOpen(false); setReason(''); setResponse(''); onDirtyChange(false) }
  const closeDraft = () => confirmDiscard(finish, dirty)
  return <Dialog isOpen={open} onOpenChange={value => value ? setOpen(true) : closeDraft()} trigger={<Button variant="outline">{label}</Button>} title={title}>{() => <div className="data-request-dialog">
    <Select label={messages.reason} placeholder={t.choose} items={reasons.map(value => ({ id: value, label: reasonLabel(messages, value, locale) }))} selectedKey={reason || undefined} onSelectionChange={setReason} />
    <p>{t.refusalHelp}</p><label>{t.response}<textarea maxLength={4000} rows={4} required value={response} onChange={event => setResponse(event.target.value)} /></label>
    {stale ? <div><p role="status">{t.draftChanged}</p><Button variant="secondary" onPress={() => { setVersion(currentVersion); setReason(''); setResponse('') }}>{t.reloadDraft}</Button></div> : null}
    <div className="hhc-dialog__actions"><Button variant="secondary" onPress={closeDraft}>{messages.cancel}</Button><Button variant="danger" isDisabled={!reason || !response.trim() || stale} onPress={() => onConfirm(version, reason, response.trim(), finish)}>{title}</Button></div>
  </div>}</Dialog>
}

function ResolutionDialog({ onDirtyChange, confirmDiscard, replyDraft, checklistReady, execution, messages, onConfirm, onRequestInformation, canAsk, approvedAttachment }: { onDirtyChange: (dirty: boolean) => void; confirmDiscard: (action: () => void, dirty?: boolean) => void; replyDraft?: string; checklistReady: boolean; approvedAttachment: boolean; canAsk: boolean; onRequestInformation: (information: string, close: () => void) => void; execution: DSRExecution; messages: AdminMessages; onConfirm: (status: 'succeeded' | 'failed' | 'not_applicable', reason: string, reviewScope: string, publicResponse: string, supplement: string, close: () => void) => void }) {
  const { locale } = useLocale()
  const t = dsrText(locale)
  const [reviewScope, setReviewScope] = useState('')
  const [publicResponse, setPublicResponse] = useState('')
  const [supplement, setSupplement] = useState('')
  const [chosen, setChosen] = useState(false)
  const [information, setInformation] = useState('')
  const [needsInformation, setNeedsInformation] = useState(false)
  const [added, setAdded] = useState(false)
  const [status, setStatus] = useState<'succeeded' | 'failed' | 'not_applicable'>('succeeded')
  const [reason, setReason] = useState<string>(() => resolutionReasons(execution, 'succeeded')[0])
  const [open, setOpen] = useState(false)
  const dirty = open && Boolean(chosen || reviewScope || publicResponse || supplement || information)
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  const finish = () => { setOpen(false); setChosen(false); setReviewScope(''); setPublicResponse(''); setSupplement(''); setInformation(''); setNeedsInformation(false); setAdded(false); onDirtyChange(false) }
  const closeDraft = () => confirmDiscard(finish, dirty)
  return <Dialog isOpen={open} onOpenChange={value => value ? setOpen(true) : closeDraft()} trigger={<Button size="sm" variant="outline">{messages.resolve}</Button>} title={messages.resolveExecution}>{() => <div className="data-request-dialog">{!checklistReady ? <p role="status">{t.reviewEvidenceRequired}</p> : null}<Select label={messages.outcome} items={[{ id: 'succeeded', label: execution.action === 'export' ? t.noAdditional : messages.dsrExecutionSucceeded }, ...(execution.action === 'export' ? [{ id: 'added', label: t.additionalAdded }] : []), { id: 'failed', label: messages.dsrExecutionFailed }, { id: 'not_applicable', label: messages.dsrExecutionNotApplicable }, ...(canAsk ? [{ id: 'information', label: t.needInformation }] : [])]} placeholder={t.choose} selectedKey={chosen ? needsInformation ? 'information' : added ? 'added' : status : undefined} onSelectionChange={(value) => { setChosen(true); setNeedsInformation(value === 'information'); setAdded(value === 'added'); if (value === 'information') return; const next = (value === 'added' ? 'succeeded' : value) as typeof status; setStatus(next); setReason(resolutionReasons(execution, next)[0]) }} />{needsInformation ? <label>{t.more}<textarea value={information} maxLength={4000} onChange={e => setInformation(e.target.value)} required /></label> : <><Select label={messages.reason} items={resolutionReasons(execution, status).map((value) => ({ id: value, label: reasonLabel(messages, value, locale) }))} selectedKey={reason} onSelectionChange={setReason} /><label>{t.scope}<textarea value={reviewScope} maxLength={4000} onChange={e => setReviewScope(e.target.value)} required /></label>{replyDraft ? <div><Button variant="secondary" isDisabled={Boolean(publicResponse.trim()) || !checklistReady} onPress={() => setPublicResponse(replyDraft)}>{t.replyDraft}</Button><p>{t.replyDraftHelp}</p></div> : null}<label>{t.response}<textarea value={publicResponse} maxLength={4000} onChange={e => setPublicResponse(e.target.value)} /></label>{execution.action === 'export' && added ? <label>{t.supplement}<textarea value={supplement} maxLength={64000} onChange={e => setSupplement(e.target.value)} /></label> : null}</>}<div className="hhc-dialog__actions"><Button variant="secondary" onPress={closeDraft}>{messages.cancel}</Button><Button isDisabled={!chosen || (!needsInformation && status !== 'failed' && !checklistReady) || (needsInformation ? !information.trim() : !reviewScope.trim() || (added && !supplement.trim() && !approvedAttachment) || (status !== 'succeeded' && !publicResponse.trim()))} onPress={() => needsInformation ? onRequestInformation(information.trim(), finish) : onConfirm(status, reason, reviewScope.trim(), publicResponse.trim(), added ? supplement.trim() : '', finish)}>{needsInformation ? t.requestInformation : messages.resolveExecution}</Button></div><span className="sr-only">{execution.owner}</span></div>}</Dialog>
}

function resolutionReasons(execution: DSRExecution, status: 'succeeded' | 'failed' | 'not_applicable') {
  if (status === 'failed') return ['DSR_OWNER_ACTION_REQUIRED']
  if (status === 'not_applicable') return ['DSR_REQUEST_OUT_OF_SCOPE']
  return [execution.action === 'export' ? 'DSR_WEBSITE_MANUAL_CHECK_COMPLETED' : execution.action === 'erase' ? 'DSR_WEBSITE_ERASURE_APPLIED' : execution.action === 'restrict_processing' ? 'DSR_WEBSITE_RESTRICTION_APPLIED' : execution.owner === 'account' ? 'DSR_CORRECTION_APPLIED' : 'DSR_WEBSITE_CORRECTION_APPLIED']
}

function enumParam<T extends string>(value: string | null, values: readonly T[]): T | undefined { return values.includes(value as T) ? value as T : undefined }
function dsrSortKey(value: string | null) { return value && ['type', 'status', 'submitted', 'due'].includes(value) ? value as 'type' | 'status' | 'submitted' | 'due' : null }
function positiveInteger(value: string | null) { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? parsed : 1 }
function isAbortError(error: unknown) { return error instanceof DOMException && error.name === 'AbortError' }
function formatDate(locale: string, value: string) { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
function typeLabel(messages: AdminMessages, value: DSRRequestType) { switch (value) { case 'access_export': return messages.dsrTypeAccessExport; case 'correction': return messages.dsrTypeCorrection; case 'restrict_processing': return messages.dsrTypeRestrictProcessing; case 'erasure': return messages.dsrTypeErasure } }
function statusLabel(messages: AdminMessages, value: DSRRequestStatus) { switch (value) { case 'submitted': return messages.dsrStatusSubmitted; case 'in_review': return messages.dsrStatusInReview; case 'processing': return messages.dsrStatusProcessing; case 'action_required': return messages.dsrStatusActionRequired; case 'completed': return messages.dsrStatusCompleted; case 'rejected': return messages.dsrStatusRejected; case 'cancelled': return messages.dsrStatusCancelled } }
function executionLabel(messages: AdminMessages, value: DSRExecutionStatus) { switch (value) { case 'pending': return messages.dsrExecutionPending; case 'running': return messages.dsrExecutionRunning; case 'succeeded': return messages.dsrExecutionSucceeded; case 'failed': return messages.dsrExecutionFailed; case 'manual': return messages.dsrExecutionManual; case 'not_applicable': return messages.dsrExecutionNotApplicable } }
function statusTone(value: DSRRequestStatus) { return value === 'completed' ? 'success' : value === 'rejected' || value === 'cancelled' ? 'danger' : value === 'action_required' ? 'warning' : 'neutral' }
function executionTone(value: DSRExecutionStatus) { return value === 'succeeded' ? 'success' : value === 'failed' ? 'danger' : value === 'manual' ? 'warning' : 'neutral' }
function reasonLabel(messages: AdminMessages, value: string, locale: string) { const t = dsrText(locale); const label = t.reasons[value as keyof typeof t.reasons]; if (label) return label; switch (value) { case 'DSR_IDENTITY_UNVERIFIED': return messages.dsrReasonIdentityUnverified; case 'DSR_REQUEST_OUT_OF_SCOPE': return messages.dsrReasonOutOfScope; case 'DSR_REQUEST_DUPLICATE': return messages.dsrReasonDuplicate; case 'DSR_REQUEST_INVALID': return messages.dsrReasonInvalid; case 'DSR_CORRECTION_APPLIED': return messages.dsrReasonCorrectionApplied; case 'DSR_OWNER_ACTION_REQUIRED': return messages.dsrReasonOwnerActionRequired; case 'DSR_WEBSITE_MANUAL_REVIEW_REQUIRED': return messages.dsrReasonWebsiteManualReview; case 'DSR_WEBSITE_MANUAL_CHECK_COMPLETED': return messages.dsrReasonWebsiteManualCheckCompleted; case 'DSR_WEBSITE_CORRECTION_APPLIED': return messages.dsrReasonWebsiteCorrectionApplied; default: return t.otherReason } }

function formatWaiting(locale: string, submitted: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(submitted)) / 60_000))
  const unit = minutes >= 1440 ? 'day' : minutes >= 60 ? 'hour' : 'minute'
  const amount = unit === 'day' ? Math.floor(minutes / 1440) : unit === 'hour' ? Math.floor(minutes / 60) : minutes
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(amount)
}

function NotificationResendDialog({ currentVersion, locale, messages, onConfirm }: { currentVersion: number; locale: string; messages: AdminMessages; onConfirm: (version: number) => Promise<boolean> }) {
  const text = dsrText(locale)
  const [version, setVersion] = useState(currentVersion)
  const [blocked, setBlocked] = useState(false)
  const [pending, setPending] = useState(false)
  return <Dialog trigger={<Button size="sm" variant="outline" onPress={() => { setVersion(currentVersion); setBlocked(false) }}>{text.resend}</Button>} title={text.resend}>{close => <div className="data-request-dialog">
    <p>{text.resendWarning}</p>
    {blocked || version !== currentVersion ? <p role="status">{text.resendBlocked}</p> : null}
    <div className="hhc-dialog__actions"><Button variant="secondary" onPress={close}>{messages.cancel}</Button><Button isPending={pending} isDisabled={blocked || version !== currentVersion} onPress={async () => { setPending(true); const success = await onConfirm(version); setPending(false); if (success) close(); else setBlocked(true) }}>{text.resend}</Button></div>
  </div>}</Dialog>
}
