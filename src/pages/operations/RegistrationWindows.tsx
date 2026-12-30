import { annualPage } from './annual-table-size'
import { AnnualTable, AnnualTableToolbar } from './AnnualTable'
import { AnnualPagination } from './AnnualPagination'
import {AnnualWorkbookOAuthContext} from './annual-workbook-oauth-session'
import { AnnualLoading, AnnualMore, AnnualReturn } from './AnnualControls'
import {AnnualSearch} from './AnnualSearch'
import {pauseRead} from './office-summary'
import {useOfficeCooldown} from './useOfficeCooldown'
import {useVisibleOffice} from './office-session'
import {useEffectEvent} from 'react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useInRouterContext, useSearchParams } from 'react-router-dom'
import { AlignmentSummary } from './AlignmentSummary'
import { Button, Modal, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { FeeEntry } from './fees/entry'
import { useContext, useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import type { RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, registrationGrants } from './registration-finance'
import type { OperationsApi } from '../../lib/operations-api'
import { compactEventDates, compactWindowRange, windowTimes, taipei, phaseLabel } from './registration-time'
import { WindowEditor } from './WindowEditor'
import { WindowDesk } from './WindowDesk'
import type { AdminApiClient } from '../../auth/auth-context'
import { canCopy, canEdit, changedMessage, expiredMessage, preset, readWindow, restoreWindow, SourceChanged,
  visibleAccounts, windowSource, type WindowMemory, type WindowState } from './window-draft'
import { denied, DirectoryDenied, directoryMessage, windowNames } from './window-names'
import { registrationFailureStatus, registrationId } from './registration-receipts'

// Keep only navigation in the identity-keyed session, never a summary or a proof.
export type WindowRoute = 'overview' | 'list' | { desk: string } | undefined
function deskKey(item: import('./annual-deadlines').AnnualEvent) {
  return JSON.stringify([item.eventId, item.eventVersion, item.authorityId, item.assignmentId,
    !!item.globalAdmin, !!item.eventAdmin, item.canViewOverseas===true, !!item.officeTables])
}

export type WindowProps = {
  route?: RefObject<WindowRoute>
  memory?: WindowMemory
  directory?: AdminApiClient
  directoryAllowed?: boolean
  verify?: (signal: AbortSignal, needsDirectory?: boolean) => Promise<boolean>
  assigned?: boolean
  openRoster?: boolean
  grants: ReturnType<typeof registrationGrants>
  api: NonNullable<OperationsApi['windows']>
  client: Client
  events: Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows']
  loadImports?: (signal: AbortSignal) => ReturnType<Client['queryRegistrationEvents']>
  back: () => void
}

type Editor = { state: WindowState; names: Record<string, string>; restored?: boolean; interrupted?: boolean }

export function RegistrationWindows(props: WindowProps) {
  // The embedded cleanup view has no router and must retain the normal list.
  return useInRouterContext() ? <RoutedWindows {...props}/> : <WindowContent {...props}/>
}

function RoutedWindows(props: WindowProps) {
  const [params] = useSearchParams()
  // The aggregate preview must never resume an editor or a pending write.
  return params.get('view') === 'alignment'
    ? <WindowContent key="alignment" {...props} countsOnly memory={undefined} route={undefined}/>
    : <WindowContent {...props}/>
}

function WindowContent(props: WindowProps & {countsOnly?:boolean}) {
  const tr = useStaffCopy()

  const fees = useContext(FeeEntry)
  const workbookOAuth=useContext(AnnualWorkbookOAuthContext)
  const {waiting,stop}=useOfficeCooldown()
  const visible=useVisibleOffice()
  const delay=waiting('summary')
  const remaining=useEffectEvent(()=>waiting('summary'))
  const limited=useEffectEvent((error:unknown)=>stop('summary',error))
  const { api, client, memory, directory, directoryAllowed, verify, back, assigned, route } = props
  const [cleanup,setCleanup]=useState<Awaited<ReturnType<typeof api.query>>['cleanup']>()
  const [feeMode,setFeeMode]=useState<'office'|'legacy'>()
  const annualFees=feeMode==='office'
  const [page, go] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState<{ key: 'title' | 'dates' | 'window' | 'liveCount' | 'status'; direction: SortDirection } | null>(null)
  const [list, load] = useState<Summary[]>()
  const [target, edit] = useState<{ item: Summary; copy: boolean }>()
  const [editor, open] = useState<Editor>()
  const [desk, select] = useState<Summary>()
  const [bindingItem, setBindingItem] = useState<Summary>()
  const [error, fail] = useState('')
  const [notice, show] = useState('')
  const [revision, refresh] = useState(0)
  const [pending, check] = useState(() => memory?.pending.keys().next().value)
  const visit = useCallback((item?: Summary) => {
    if (route) route.current = item ? { desk: deskKey(item) } : 'list'
    select(item)
  }, [route])
  function query(focus?: string) {
    check(focus); load(undefined); fail(''); refresh(v => v + 1)
  }
  function backFromDesk(message = '') {
    // A pending write may have taken priority over a different suspended editor.
    // Returning to its summary neither discards nor renews that editor.
    visit(); show(message); query(pending)
  }
  function reload(message = '', focus?: string) {
    memory?.clearDraft()
    edit(undefined); open(undefined); visit(); show(message)
    query(focus)
  }
  useLayoutEffect(() => {
    const c = new AbortController()
    const signal = AbortSignal.any([c.signal, AbortSignal.timeout(30000)])
    async function loadSchedule() {
      if (revision && verify && !await verify(signal)) return
      signal.throwIfAborted()
      const restoring = memory?.draft
      if (!pending && memory?.checkExpiry()) {
        memory.clearDraft()
        show(expiredMessage)
      } else if (!pending && !assigned && directory && (target || restoring)) {
        const state = restoring ? await restoreWindow(api, client, restoring, signal)
          : await readWindow(api, client, windowSource(target!.item, target!.copy),
            target!.copy ? crypto.randomUUID() : target!.item.eventId, signal)
        signal.throwIfAborted()
        if (memory?.checkExpiry()) throw new SourceChanged('expired')
        const ids = visibleAccounts(state.form)
        if (ids.length && !directoryAllowed) throw new DirectoryDenied()
        const names = await windowNames(directory, ids, signal)
        signal.throwIfAborted()
        if (document.hidden) return
        if (memory?.checkExpiry()) throw new SourceChanged('expired')
        if (restoring && memory) {
          memory.clearDraft()
          memory.draft = restoring
        }
        open({state, names, restored: !!restoring, interrupted: restoring?.interrupted})
        return
      }
      async function read() {
        let retriedLimit=false
        let network=0
        for(;;){
          const seconds=remaining()
          if(seconds)await pauseRead(seconds*1000,c.signal)
          if(remaining() || !visible())throw Error()
          // A server-directed cooldown is not time spent waiting on the API.
          // Unmount still cancels both the pause and the request.
          const attempt=AbortSignal.any([c.signal,AbortSignal.timeout(30000)])
          try{
            const response=await api.query(pending ? { eventId: pending } : {}, attempt)
            attempt.throwIfAborted()
            return response
          }
          catch(error){
            attempt.throwIfAborted()
            if(limited(error)){
              if(retriedLimit)throw error
              retriedLimit=true
            } else if(error instanceof TypeError && network<2){
              await pauseRead(500 * 2**network++,c.signal)
            } else throw error
          }
        }
      }
      const summary = await read()
      c.signal.throwIfAborted()
      if (!visible()) return
      const result={...summary,rows:summary.rows.filter(row=>row.globalAdmin || row.eventAdmin || !('ticketOperator' in row && row.ticketOperator===true))}
      if (pending) {
        const rows = result.rows.filter(row => row.eventId === pending)
        if (rows.length > 1) throw Error()
        load(rows)
        return
      }
      setFeeMode('annualFees' in result ? result.annualFees===true?'office':undefined : 'legacy')
      setCleanup(result.globalAdmin ? result.cleanup : undefined)
      load(result.rows)
      const previous = route?.current
      if (typeof previous === 'object') {
        const matches = result.rows.filter(row => deskKey(row) === previous.desk)
        if (matches.length !== 1) {
          workbookOAuth?.cancel()
          show('場次或管理權限已變更，請重新確認排程。')
        }
        visit(matches.length === 1 ? matches[0] : undefined)
      } else if (previous !== 'list' && !revision && !memory?.pending.size && result.rows.length === 1 &&
        (assigned || result.rows[0].globalAdmin || result.rows[0].eventAdmin)) visit(result.rows[0])
      else visit()
    }
    loadSchedule().catch(reason => {
      if (c.signal.aborted) return
      if (typeof route?.current==='object') workbookOAuth?.cancel()
      if (reason instanceof SourceChanged || reason instanceof DirectoryDenied || denied(reason) ||
        [400, 404, 409, 410, 422].includes(registrationFailureStatus(reason))) {
        if (!pending) memory?.clearDraft()
        fail(reason instanceof DirectoryDenied ? directoryMessage :
          reason instanceof SourceChanged && reason.message === 'expired' ? expiredMessage :
          reason instanceof SourceChanged && reason.message === 'target' ? "新場次編號已存在，請先核對排程。" : changedMessage)
      } else fail("無法核對最新排程，請重新載入。")
    })
    return () => c.abort()
  }, [api, client, memory, directory, directoryAllowed, verify, revision, target, assigned, route, visit, pending, visible, workbookOAuth])

  // Aggregate-only link. Never mount the desk or fetch its roster here.
  if(props.countsOnly){
    const eligible=list?.filter(item=>item.globalAdmin&&!item.assignmentId&&item.officeTables&&
      'canPreviewAlignment' in item&&item.canPreviewAlignment===true)
    return <AdminEditorPageLayout title={tr("舊單對齊預覽")} description={tr("僅供全域管理員核對人數")}>
      {error?<p role="alert">{tr("無法載入場次。")}</p>:!eligible?<p>{tr("讀取中…")}</p>:!eligible.length?<p>{tr("目前沒有可預覽的場次。")}</p>:
        eligible.map(item=><AdminSectionCard key={deskKey(item)} title={tr("本場統計")}><AlignmentSummary api={api} event={item}/></AdminSectionCard>)}
    </AdminEditorPageLayout>
  }
  if (desk) {
    const full=!!desk.authorityId && (desk.globalAdmin || (desk.eventAdmin && !!desk.assignmentId))
    const openRoster = props.openRoster || (full && (!assigned || desk.globalAdmin))
    return <WindowDesk annualFees={annualFees && !!full} legacyFees={feeMode==='legacy'} key={deskKey(desk)} openRoster={openRoster && !revision} assigned={!!desk.eventAdmin && !desk.globalAdmin || !!assigned && !desk.globalAdmin} grants={full?{...props.grants,logistics:true,documents:true,export:true}:props.grants} api={api} event={desk} back={backFromDesk} />
  }
  if (!assigned && editor && memory && verify) return <WindowEditor {...props} {...editor} memory={memory} verify={verify} done={reload} />
  if(!list&&!error&&!delay&&!notice&&!pending&&!memory?.pending.size&&!memory?.draft)
    return typeof route?.current === 'object' ? <AnnualReturn/> : <AnnualLoading/>
  const phases = ['open', 'scheduled', 'paused', 'closed'] as const
  const state = (item: Summary) => (item.intakePaused && !item.paused ? 'intake' : item.phase)
  const phaseTone: Record<ReturnType<typeof state>, 'success' | 'warning' | 'neutral'> = {
    open: 'success',
    scheduled: 'neutral',
    intake: 'warning',
    paused: 'warning',
    closed: 'neutral',
  }
  const counts = (list ?? []).reduce<Record<string, number>>((acc, item) => {
    const key = state(item)
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})
  const filterOptions = [
    { id: '', label: tr('全部'), count: list?.length ?? 0 },
    ...phases.map(id => ({ id, label: tr(phaseLabel[id]), count: counts[id] ?? 0 })),
    ...(counts.intake ? [{ id: 'intake', label: tr('暫停新報名'), count: counts.intake }] : []),
  ]
  const filtered = list?.filter(item => pending || (
    (!status || state(item) === status) && item.title.toLowerCase().includes(search.trim().toLowerCase())
  )).sort((a, b) => phases.indexOf(a.phase) - phases.indexOf(b.phase) || Date.parse(a.opensAt) - Date.parse(b.opensAt))
  const matches = filtered && sort
    ? sortTableRows(filtered, item => ({
        title: item.title,
        dates: Date.parse(('startsAt' in item && typeof item.startsAt === 'string' ? item.startsAt : undefined) ?? item.endsAt) || 0,
        window: Date.parse(item.opensAt) || 0,
        liveCount: typeof item.liveCount === 'number' ? item.liveCount : -1,
        status: phases.indexOf(item.phase),
      })[sort.key], sort.direction, tr.locale)
    : filtered
  const { pages, current, rows } = annualPage(matches ?? [], page)
  const sortHeader = (key: 'title' | 'dates' | 'window' | 'liveCount' | 'status', label: string, className?: string, firstDirection: SortDirection = 'asc') => (
    <SortableColumnHeader
      className={className}
      direction={sort?.key === key ? sort.direction : undefined}
      onSort={() => { go(1); setSort(current => nextSort(current, key, firstDirection)) }}
    >
      {label}
    </SortableColumnHeader>
  )
  return <AdminEditorPageLayout className="registration-roster registration-windows-page" title={tr("報名排程與名單")}
    actions={<>
      {!assigned && !memory?.draft && <Button variant="ghost" onPress={back}>{tr("返回活動總覽")}</Button>}
      {fees && (annualFees || (feeMode === 'legacy' && !assigned && props.grants.finance)) && list && !error && !target && !pending && !memory?.draft && <Button variant="secondary" onPress={() => fees(undefined, undefined, annualFees)}>{tr("年會費用")}</Button>}
      {!assigned && list && !error && !target && !pending && <Button variant="primary" onPress={() => open({ state: preset(), names: {} })}>{tr("建立排程")}</Button>}
    </>}>
    {delay > 0 && <p role="status">{tr("查詢次數過多，請稍候 {0} 秒。", delay)}</p>}
    {notice && <p role="status">{tr(notice)}</p>}
    {memory && !target && Array.from(memory.pending).map(([id, version]) =>
      <AdminSectionCard key={id} title={tr("待核對排程")}>
        <p role="alert">{tr("無法確認上次套用結果，請先核對排程。請勿重複建立或套用。")}</p>
        <p>{tr("場次編號")} <code>{id}</code>{version && <> {tr("· 原版本")} <code>{version}</code></>}</p>
        {pending === id && list && !list.length && <p>{tr("目前查無此場次，仍無法判定是否已套用。")}</p>}
        <div className="toolbar-actions">
          <Button onPress={() => query(id)}>{tr("重新查詢此場次")}</Button>
          <Button onPress={() => { memory.pending.delete(id); query(memory.pending.keys().next().value) }}>{tr("已人工核對，結束提示")}</Button>
        </div>
      </AdminSectionCard>)}
    {pending && <Button onPress={() => query()}>
      {memory?.draft ? tr("繼續編輯其他排程") : tr("查看全部排程")}</Button>}
    {error ? <><p role="alert">{tr(error)}</p>{!pending && <>
        <Button onPress={() => {
          if (memory?.draft) query()
          else reload(notice)
        }}>{tr("重新載入")}</Button>
        {memory?.draft && <Button onPress={() => reload()}>{tr("放棄未儲存的修改")}</Button>}
      </>}</>
      : !list || target ? <AnnualLoading /> : <>
        {!!cleanup?.length && <div className="schedule-cleanup-banner" role="status">{cleanup.map(c => <p key={c.eventId}>
          <strong>{list.find(r => r.eventId === c.eventId)?.title ?? c.eventId.slice(0, 8)}</strong> · {taipei(c.purgeAt, tr.locale)} · {tr({ scheduled: '預計清理，請確認未結訂票並處理已下載的離線檔', running: '清理中', complete: '系統資料已清理', failed: '需處理，仍維持封鎖' }[c.status])}
          {c.status === 'complete' && 'entryCount' in c && 'confirmedCount' in c &&
            typeof c.entryCount === 'number' && Number.isSafeInteger(c.entryCount) && c.entryCount >= 0 &&
            typeof c.confirmedCount === 'number' && Number.isSafeInteger(c.confirmedCount) && c.confirmedCount >= 0 &&
            <> {tr("· 正式報名")} {c.entryCount} {tr("筆，核准")} {c.confirmedCount} {tr("人")}</>}
          {c.status === 'scheduled' && 'pendingBookings' in c && Number.isSafeInteger(c.pendingBookings) && <> {tr("· 未結訂票")} {String(c.pendingBookings)} {tr("人")}</>}
        </p>)}</div>}
        {!pending && !list.length && <p className="schedule-empty">{tr(annualFees ? "本場名單已關閉，可在保存期限內繼續核對年會費用。" : "尚無排程。")}</p>}
        {!pending && list.length > 0 && <AnnualTableToolbar className="schedule-query">
          <AnnualSearch sharedSearch label={tr('搜尋場次')} placeholder={tr('搜尋場次')} value={search} onValueChange={value => { go(1); setSearch(value) }} />
          <div className="schedule-filter-chips" role="group" aria-label={tr('場次狀態')}>
            {filterOptions.map(opt => (
              <button
                key={opt.id || 'all'}
                type="button"
                className="schedule-filter-chip"
                aria-pressed={status === opt.id}
                onClick={() => { go(1); setStatus(opt.id) }}
              >
                <span>{opt.label}</span>
                <b className="schedule-filter-count">{opt.count}</b>
              </button>
            ))}
          </div>
          {(search || status) && <Button variant="ghost" size="sm" onPress={() => { go(1); setSearch(''); setStatus('') }}>{tr('清除條件')}</Button>}
        </AnnualTableToolbar>}
        {!!list.length && !matches?.length && <p className="schedule-empty" role="status">{tr('沒有符合條件的場次。')}</p>}
        {!!matches?.length && <AnnualTable frameClass="schedule-table-frame" className="schedule-table" aria-label={tr('報名排程與名單')}
          footer={<AnnualPagination page={current} totalPages={pages} countLabel={tr('{0} 筆', matches.length)} onPageChange={go}/>}>
            <thead>
              <tr>
                {sortHeader('title', tr('活動名稱'))}
                {sortHeader('dates', tr('活動日期'))}
                {sortHeader('window', tr('報名期間'))}
                {sortHeader('liveCount', tr('已報名'), 'schedule-col-num', 'desc')}
                {sortHeader('status', tr('狀態'))}
                <th data-sort-excluded="action">{tr('操作')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(item => {
                const editable = !assigned && !memory?.pending.has(item.eventId) && canEdit(item)
                const copyable = !assigned && !memory?.pending.has(item.eventId) && canCopy(item)
                const binding = !assigned && item.globalAdmin && registrationId(item.authorityId)
                const dates = compactEventDates(item)
                const range = compactWindowRange(item)
                const rowState = state(item)
                const menuItems = [
                  ...(editable ? [{ id: 'edit', label: tr('更改排程與人員'), run: () => edit({ item, copy: false }) }] : []),
                  ...(copyable ? [{ id: 'copy', label: tr('另建新場次'), run: () => edit({ item, copy: true }) }] : []),
                  ...(binding ? [{ id: 'binding', label: tr('場次綁定資訊'), run: () => setBindingItem(item) }] : []),
                ]
                return <tr key={item.eventId}>
                  <td data-column-kind="primary" data-label={tr('活動名稱')}>
                    <button type="button" className="schedule-title-btn" onClick={() => visit(item)}>{item.title}</button>
                    {memory?.pending.has(item.eventId) && <div className="schedule-pending-meta">{tr("目前版本")} <code>{item.eventVersion}</code> {tr("· 活動結束")} {taipei(item.endsAt, tr.locale)}</div>}
                  </td>
                  <td className="schedule-col-date" data-label={tr('活動日期')}>{dates ?? '—'}</td>
                  <td className="schedule-col-range" data-label={tr('報名期間')}>
                    <span title={windowTimes(item, tr)}>{range || '—'}</span>
                  </td>
                  <td className="schedule-col-num" data-label={tr('已報名')}>
                    {typeof item.liveCount === 'number' ? tr('{0} 筆', item.liveCount) : '—'}
                  </td>
                  <td data-label={tr('狀態')}>
                    <StatusBadge tone={phaseTone[rowState]}>{tr(rowState === 'intake' ? '暫停新報名' : phaseLabel[item.phase])}</StatusBadge>
                  </td>
                  <td className="schedule-col-actions" data-label={tr('操作')}>
                    <div className="schedule-row-actions">
                      <Button size="sm" variant="secondary" onPress={() => visit(item)}>{tr('管理名單')}</Button>
                      {menuItems.length > 0 && <AnnualMore items={menuItems} />}
                    </div>
                  </td>
                </tr>
              })}
            </tbody>
        </AnnualTable>}
        {bindingItem && <Modal
          isOpen
          onOpenChange={open => { if (!open) setBindingItem(undefined) }}
        >
          <Modal.Backdrop className="modal-backdrop">
            <Modal.Container>
              <Modal.Dialog>
                <Modal.Header>
                  <Modal.Heading>{tr('場次綁定資訊')}</Modal.Heading>
                </Modal.Header>
                <Modal.Body>
                  <p className="schedule-modal-subtitle">{bindingItem.title}</p>
                  <dl className="schedule-binding-list">
                    <div>
                      <dt>{tr('場次編號（eventId）')}</dt>
                      <dd><code>{bindingItem.eventId}</code></dd>
                    </div>
                    <div>
                      <dt>{tr('場次版本（eventVersion）')}</dt>
                      <dd><code>{bindingItem.eventVersion}</code></dd>
                    </div>
                  </dl>
                </Modal.Body>
                <Modal.Footer>
                  <Button variant="primary" onPress={() => setBindingItem(undefined)}>{tr('關閉')}</Button>
                </Modal.Footer>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>}
      </>}
  </AdminEditorPageLayout>
}
