import {AnnualTable} from './AnnualTable'
import {AnnualPagination} from './AnnualPagination'
import { useAuth } from '../../auth/auth-context'
import { OverseasLinks } from './OverseasLinks'
import { overseasManagement } from './usePassports'
import type { AnnualEvent } from './annual-deadlines'
import {useAnnualSession} from './office-session'
import { useStaffCopy } from '../../preferences/staff-copy'
import { ArrowLeft, FileText, Settings, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useAdminHeader } from '../../components/admin-header-context'
import { AnnualWorkspace, type AnnualPosition } from './annual-context'
import { DeskSettings } from './AnnualWorkspace'
import { Studio, type StudioGuard } from './Studio'
import { eligible, hasStudio } from './StudioApi'
import { EditDeadline } from './EditDeadline'
import { useOfficeCooldown } from './useOfficeCooldown'
import { useDeskAccess } from './useOfficeAccess'
import { verifyingEntry, verifyingLabel } from './office-rows'
import { WindowStayDesk } from './WindowStayDesk'
import { WindowOfficeTables, type OfficeApi } from './WindowOfficeTables'
import { WindowApplication } from './WindowApplication'
import { Sheet } from './AnnualGrid'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { Button, Modal, PaginationBar, SortableColumnHeader } from '@hallelujahhomechurch/ui'
import { AnnualLoading, AnnualMore } from './AnnualControls'
import { annualRoomManagement } from './annual-room-feature'
import { FeeEntry, FeeReturn, type DeskTab } from './fees/entry'
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RegistrationWindowDeskRow as Row } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { hasGuestPolicy } from './registration-guest-policy'
import { WindowGuestPolicy } from './WindowGuestPolicy'
import { LateRegistration } from './LateRegistration'
import { WindowManagers } from './WindowManagers'
import type { WindowProps } from './RegistrationWindows'
import { eventDates, phaseLabel, windowTimes, taipei } from './registration-time'
import { registrationId } from './registration-receipts'
import { annualFlightLabel } from './annual-flight-copy'

type Action = { row: Row; decision: 'approve' | 'reject' } | 'intake' | 'all' | 'stay'
const state = { pending: '待審查', confirmed: '已核准', rejected: '已拒絕', cancel_pending: '取消待審', canceled: '已取消' }
const size = 10
const mode = 'live'

function EmptyAnnualLinks({event}: {event: AnnualEvent}) {
  const {api, profile} = useAuth()
  const management = overseasManagement(api, event, profile?.permissions)
  return management && <OverseasLinks {...management}/>
}

export function WindowDesk({ api, event, back, grants, assigned, openRoster, annualFees,legacyFees }: {
  legacyFees?:boolean
  annualFees?: boolean
  assigned?: boolean
  openRoster?: boolean
  api: WindowProps['api'] & OfficeApi; grants: WindowProps['grants']; event: AnnualEvent & { intakePaused?: boolean; stayLocked?: boolean }; back: (message?: string) => void
}) {
  const tr = useStaffCopy()

  const fees = useContext(FeeEntry)
  const header = useAdminHeader()
  const studioGuard=useRef<StudioGuard>(null)
  function leaveStudio(next:()=>void){
    if(studioGuard.current)studioGuard.current.leave(next)
    else next()
  }
  const [drawer,setDrawer]=useState<'settings'|'late'>()
  const [tabs,setTabs]=useState<HTMLDivElement|null>(null)
  const [target,setTarget]=useState<HTMLDivElement|null>(null)
  const destination=useContext(FeeReturn)
  const sameDesk=destination && destination.eventId===event.eventId && destination.eventVersion===event.eventVersion &&
    destination.authorityId===event.authorityId && destination.assignmentId===event.assignmentId
  const bound=event.boundAnnualOffice===true
  const session=useAnnualSession(!!event.officeTables||bound)
  const navigationKey=JSON.stringify([event.eventId,event.eventVersion,event.authorityId,event.assignmentId,!!event.globalAdmin,!!event.eventAdmin,event.canViewOverseas===true])
  const [restored]=useState(()=>session?.navigation?.key===navigationKey ? session.navigation.position : undefined)
  const initial=sameDesk ? destination.tab : restored?.tab??'名單'
  const [tab,choose]=useState<Exclude<DeskTab,'報名表單'>>(initial==='報名表單'||(!annualRoomManagement&&initial==='住宿')?'名單':initial)
  const [editing,setEditing]=useState(initial==='報名表單')
  const [basicOnly, setBasicOnly]=useState(false)
  const [expanded, expand] = useState<Row>()
  const [stay, setStay] = useState(false)
  const [page, go] = useState(1)
  const [basicData, load] = useState<Awaited<ReturnType<typeof api.desk>>>()
  const [error, fail] = useState('')
  const [retryable,allowRetry]=useState(false)
  const {waiting,stop}=useOfficeCooldown()
  const [message, notify] = useState('')
  const [action, confirm] = useState<Action>()
  const [busy, setBusy] = useState(false)
  const [version, refresh] = useState(0)
  const request = useRef<AbortController | null>(null)
  const { eventId, eventVersion } = event
  const binding = event.authorityId ? {authorityId:event.authorityId,assignmentId:event.assignmentId} : {}
  const protectedAnnual = event.officeTables === true || typeof event.stayLocked === 'boolean' ||
    ('stayEnabled' in event && event.stayEnabled === true)
  const annual = 'annual' in event ? event.annual === true : protectedAnnual
  // The bound annual desk advertises room support to both global and
  // assigned staff. Keep the basic desk for ordinary and older windows.
  const modern=bound||annual && protectedAnnual && 'roomsEnabled' in event && event.roomsEnabled===true
  const [position,setPosition]=useState<AnnualPosition>(()=>sameDesk && modern && annualFees && destination.code &&
    !event.paused && Date.parse(event.endsAt)>Date.now()
    ? {jump:{code:destination.code,expires:Date.now()+300000}} : restored??{})
  useLayoutEffect(()=>{
    if(session && modern){
      position.tab=editing?'報名表單':tab
      session.navigation={key:navigationKey,position}
    }
  },[session,modern,navigationKey,position,editing,tab])
  const [rosterVisit,visit]=useState(0)
  function showApplicant(code:string){
    setDrawer(undefined)
    choose('名單')
    setPosition({jump:{code,expires:Date.now()+300000}})
    visit(n=>n+1)
  }
  const consumed=useRef(false)
  useLayoutEffect(()=>{
    if (!consumed.current && destination?.code){
      consumed.current=true
      destination.consume?.()
    }
  },[destination])
  const scoped=typeof event.intakePaused==='boolean'
  const roomEnabled=(!modern||annualRoomManagement) && typeof event.stayLocked==='boolean' && typeof api.stayDesk==='function'
  const controls={
    all:[event.paused?'恢復原排程':scoped?'緊急全面暫停':'暫停收件',event.paused?'依原排程和各項限制恢復作業。':'立即停止本場報名、補件與名冊查閱。已送出的紀錄會保留。',event.paused],
    intake:[event.intakePaused?'恢復新報名':'暫停新報名','只影響新報名，原單補件與工作台作業維持。',!!event.intakePaused],
    stay:[event.stayLocked?'解除同房鎖定':'鎖定同房','鎖定會凍結床位並影響自動核准。解鎖將釋放保留空位，請先確認住宿清單。',!!event.stayLocked],
  } as const
  const canChange = event.controlVersion && (!assigned || !event.paused) && typeof api.pause === 'function'
  const fullReview=registrationId(event.authorityId)&&(event.globalAdmin===true||event.eventAdmin===true&&registrationId(event.assignmentId))
  const officeEnabled = (!bound||fullReview)&&!basicOnly && registrationId(event.authorityId) && !stay && event.officeTables && !event.paused && grants.logistics && typeof api.officeView==='function'
  // On return the fresh authorized summary already tells us to open the protected roster.
  const resumeRoster = officeEnabled && event.liveCount>0 && (bound||modern && !!restored && !sameDesk && !version)
  const data = resumeRoster ? {total: event.liveCount, rows: []} : basicData
  const office = officeEnabled && !!data?.total
  const emptyWorkbook = !office && data?.total===0 && event.liveCount===0 &&
    event.workingRosterEnabled===true && !event.paused && !stay && !basicOnly &&
    (!bound||fullReview) && registrationId(event.authorityId) && grants.logistics && grants.export && typeof api.officeDownload==='function'
  function discard(hidden: boolean) {
    setDrawer(undefined)
    allowRetry(false)
    request.current?.abort()
    load(undefined); confirm(undefined); expand(undefined); setBusy(false)
    fail(hidden ? tr("名單已隱藏，請返回排程重新查詢。") : tr("無法確認本場最新權限，已隱藏名單。請返回排程重新查詢。"))
  }
  const access = useDeskAccess(api, !error && !office && !event.paused ? event : undefined, discard)
  function resetRows() {
    access.cancelInteraction()
    expand(undefined)
    load(undefined)
  }
  function cancelConfirmation() {
    if (office || event.paused) confirm(undefined)
    else access.verify(() => confirm(undefined))
  }
  const failedRead=useEffectEvent((reason:unknown)=>{
    const status=reason&&typeof reason==='object'&&'status' in reason?reason.status:undefined
    if(bound&&(status===503||status===409||stop('roster',reason)||reason instanceof Error&&reason.name==='TimeoutError')){
      allowRetry(true)
      fail(status===409?'名單已異動，請重新查詢並核對。':status===429?'查詢次數較多，請稍後再試。':'名單暫時無法讀取，請重新查詢。')
    }else discard(false)
  })
  useEffect(() => {
    const c = new AbortController()
    request.current = c
    if (resumeRoster || event.paused || stay || error || document.hidden) return () => c.abort()
    api.desk({ authorityId:event.authorityId, assignmentId:event.assignmentId, eventId, mode, page, size }, c.signal).then(result => {
      if (c.signal.aborted) return
      if(bound&&(!Number.isSafeInteger(result.total)||result.total<result.rows.length||result.rows.length>size||
        result.total>0&&page===1&&!result.rows.length||new Set(result.rows.map(r=>r.entryId)).size!==result.rows.length))throw Error()
      if (result.rows.some(row => row.mode !== mode || !registrationId(row.entryId) || !registrationId(row.entryVersion))) throw Error()
      if (page > 1 && !result.rows.length) go(1)
      // The office loads its own protected rows. Retain only the count for
      // choosing the view, never a hidden copy of the basic desk.
      else load(officeEnabled ? { ...result, rows: [] } : result)
    }).catch(reason => {
      if(c.signal.aborted)return
      if(bound)failedRead(reason)
      else fail("無法核對名單，請返回排程後重新載入。")
    })
    return () => c.abort()
  }, [api, bound,eventId, event.authorityId,event.assignmentId, event.paused, page, version, stay, error, officeEnabled, resumeRoster])

  async function submit() {
    const signal = request.current?.signal
    if (busy || !action || !signal || signal.aborted) return
    setBusy(true)
    try {
      if (typeof action==='string') {
        if (!canChange || !event.controlVersion) return
        const [label,,wasPaused]=controls[action]
        if (assigned && wasPaused) return
        const body={ ...binding,eventId, controlVersion:event.controlVersion, paused:!wasPaused, ...(action==='all'?{}:{scope:action}) }
        const receipt = await api.pause(body,signal)
        if (receipt.eventId !== eventId || receipt.paused !== body.paused || (action!=='all' && (!('scope' in receipt)||receipt.scope!==action))) throw Error()
        if (!signal.aborted) back(tr('{0} · 已{1}', event.title, tr(label)))
        return
      }
      const { row: { entryId, entryVersion }, decision } = action
      const receipt = await api.decide({ ...binding,eventId, entryId, entryVersion, mode, decision }, signal)
      if (signal.aborted) return
      if (receipt.entryId !== entryId || receipt.mode !== mode || receipt.state !== (action.row.state==='cancel_pending' ? (decision==='approve'?'canceled':'confirmed') : decision === 'approve' ? 'confirmed' : 'rejected')) throw Error()
      notify(tr('正式申請') + ' ' + tr(state[receipt.state]) + tr('。'))
      resetRows(); refresh(v => v + 1)
    } catch {
      if (!signal.aborted) fail(tr("無法確認處理結果，請先返回排程核對最新名單，避免重複操作。"))
    } finally {
      if (!signal.aborted) { setBusy(false); confirm(undefined) }
    }
  }
  const deskTitle = (row: Row) => annual ? tr('報名編號') + ' ' + row.entryId.slice(0,8).toUpperCase() : row.name
  const reviewTable=useMemo(()=>({eventId,eventVersion,until:event.endsAt,rows:[]}),[eventId,eventVersion,event.endsAt])
  const columns={entryId:tr('報名編號'),submittedAt:tr('送出時間'),state:tr('報名狀態')}
  const [sort,setSort]=useState<{key:keyof typeof columns;direction:SortDirection}|null>(null)
  const basicActions=(row:Row)=><>
    {row.answers.length > 0 && <>
      <Button variant="secondary" aria-expanded={expanded === row} onPress={() => {
        if (expanded === row) { access.cancelInteraction(); expand(undefined) }
        else access.verify(() => expand(row))
      }}>{expanded === row ? tr("收起回答") : tr("查看回答")}（{row.answers.length}）</Button>
      {expanded === row && row.answers.map(({ label, value }, i) => {
        const flight = annual && label.replace(/^\d+ · /, '') === '這次的機票如何安排？' ? annualFlightLabel(value) : value
        return <p key={i}><strong>{label}</strong>　{flight === value ? value : tr(flight)}</p>
      })}
    </>}
    {!verifyingEntry(row)&&(row.state === 'pending' || row.state==='cancel_pending') && <div className="toolbar-actions">
      <Button onPress={() => confirm({ row, decision: 'approve' })}>{tr("核准{0}", row.state==='cancel_pending' && tr("整單取消"))}</Button>
      <Button variant="danger" onPress={() => confirm({ row, decision: 'reject' })}>{tr("拒絕{0}", row.state==='cancel_pending' && tr("整單取消"))}</Button>
    </div>}
  </>
  const queue=(bound||annual)&&data&&<>
    <AnnualTable className="annual-review-queue" aria-label={tr('報名審核')}
      empty={!data.total&&<p role="status">{tr('目前沒有報名資料。')}</p>} footer={
      <AnnualPagination page={page} totalPages={Math.ceil(data.total/size)} countLabel={tr(bound?'{0} 筆':'正式共 {0} 筆',data.total)} onPageChange={v=>{resetRows();go(v)}}/>}>
        {data.total>size&&<caption>{tr('排序僅限本頁')}</caption>}
        <thead><tr>{(Object.keys(columns) as (keyof typeof columns)[]).map(key=>
          <SortableColumnHeader key={key} direction={sort?.key===key?sort.direction:undefined}
            onSort={()=>setSort(current=>nextSort(current,key))}>{columns[key]}</SortableColumnHeader>)}
          <th data-sort-excluded="action" scope="col">{tr('操作')}</th>
        </tr></thead>
        <tbody>{(sort ? sortTableRows(data.rows,row=>sort.key==='state'?tr(state[row.state]):
          sort.key==='submittedAt'?Date.parse(row.submittedAt):row.entryId.slice(0,8),sort.direction,tr.locale):data.rows).map(row=><tr key={row.entryId}>
          <td>{bound?row.entryId.slice(0,8).toUpperCase():deskTitle(row)}</td><td>{taipei(row.submittedAt,tr.locale)}</td>
          <td>{tr(!bound&&verifyingEntry(row)?verifyingLabel:state[row.state])}</td>
          <td>{bound?<Button variant="ghost" onPress={()=>access.verify(()=>expand(row))}>{tr('核對原單')}</Button>:basicActions(row)}</td>
        </tr>)}</tbody>
    </AnnualTable>
    {bound&&expanded&&<Sheet title={deskTitle(expanded)} busy={busy} close={()=>expand(undefined)}>
      <WindowApplication canViewOverseas={event.canViewOverseas} table={reviewTable} binding={binding} api={api} entryId={expanded.entryId} review={expanded} fullReview={fullReview}
        onBusy={setBusy} close={()=>expand(undefined)} failed={reason=>{resetRows();fail(reason)}}
        done={()=>{resetRows();refresh(v=>v+1);notify(tr('已處理，請核對最新名單。'))}}/>
    </Sheet>}
  </>
  const basic=!annual&&!bound&&data && <>
        <h2>{tr("正式共 {0} 筆", data.total)}</h2>
        {data.rows.map(row => <AdminSectionCard key={row.entryId} title={deskTitle(row)}
          description={tr(verifyingEntry(row)?verifyingLabel:state[row.state]) + ' · ' + taipei(row.submittedAt,tr.locale) + ' · ' + row.entryId.slice(0, 8)}>
          {basicActions(row)}
        </AdminSectionCard>)}
        {data.total > size && <PaginationBar page={page} totalPages={Math.ceil(data.total / size)} countLabel={data.total + ' ' + tr("筆")}
          labels={{ previous: tr("上一頁"), next: tr("下一頁") }} onPageChange={v => { resetRows(); go(v) }} />}
  </>
  function switchDesk(basic:boolean) {
    resetRows(); go(1); setBasicOnly(basic); refresh(n=>n+1)
  }
  const edit=hasStudio(api)&&eligible(event)?()=>setEditing(true):undefined
  const showFees=annual && fees && (annualFees || legacyFees && grants.finance) ? fees : undefined
  const studio=editing && !!edit && !action && !error
  const controlButtons = !error && canChange && !action && (['intake','stay','all'] as const).map(key=>
        (key==='all'||(!event.paused && (key==='stay'?roomEnabled:scoped)))&&!(assigned&&controls[key][2])&&
          <Button key={key} isDisabled={busy} variant={modern&&key==="all"&&!event.paused?"danger":"secondary"} onPress={()=>{setDrawer(undefined);confirm(key)}}>{tr(controls[key][0])}</Button>)
  const backButton = <Button variant="ghost" aria-label={tr("返回排程")} isDisabled={busy} onPress={()=>leaveStudio(()=>back())}><ArrowLeft size={20} aria-hidden/></Button>
  const openLateRegistration=modern && annual && bound && fullReview && !action && !error && !studio && !event.paused &&
    !event.intakePaused && 'canManageLateRegistration' in event && event.canManageLateRegistration===true
    ? ()=>setDrawer('late') : undefined
  const settingsButton = modern&&!action&&!error&&!studio&&<Button variant="secondary" aria-label={tr("設定")} isDisabled={busy} onPress={()=>setDrawer('settings')}>
    <Settings size={17} aria-hidden/><span className="annual-settings-label">{tr("設定")}</span>
  </Button>
  const useGlobalHeader = !!(modern && header?.leading)
  const workspaceBody = <>
    {error ? <><p role="alert">{tr(error)}</p>
      {retryable&&<Button isDisabled={!!waiting('roster')} onPress={()=>{allowRetry(false);fail('');resetRows()}}>{tr('重查審核名單')}</Button>}
      {retryable&&!!waiting('roster')&&<p role="status">{tr('請{0} 秒後再試。',waiting('roster'))}</p>}
      {bound&&<Button onPress={()=>back()}>{tr('返回排程重新驗權')}</Button>}</> : typeof action==='string' ? <AdminSectionCard title={tr('{0}「{1}」？',tr(controls[action][0]),event.title)}>
      <p>{tr(controls[action][1])}</p>
      {action==='stay'&&assigned&&<p>{tr('鎖定後僅全域管理員可解除同房鎖定。')}</p>}
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={cancelConfirmation}>{tr("取消")}</Button>
        <Button variant={controls[action][2] ? 'primary':'danger'} isDisabled={busy} onPress={submit}>{tr("確認{0}", tr(controls[action][0]))}</Button>
      </div>
    </AdminSectionCard> : action ? <AdminSectionCard
      tone={action.decision === 'reject' ? 'danger' : 'default'}
      title={tr('{0}{1}的正式{2}', action.decision === 'approve' ? tr("核准") : tr("拒絕"),deskTitle(action.row),action.row.state==='cancel_pending'?tr("整單取消申請？"):tr("申請？"))}>
      <p>{tr("送出時間 {0} · {1}", taipei(action.row.submittedAt,tr.locale), action.row.entryId.slice(0, 8))}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={cancelConfirmation}>{tr("返回核對")}</Button>
        <Button variant={action.decision === 'approve' ? 'primary' : 'danger'} isDisabled={busy} onPress={submit}>
          {action.decision === 'approve' ? tr("確認核准") : tr("確認拒絕")}
        </Button>
      </div>
    </AdminSectionCard> : <>
      <AnnualWorkspace.Provider value={{target,tabs,edit,openLateRegistration,openSettings:modern&&!action&&!error&&!studio?()=>setDrawer('settings'):undefined,initialTab:tab,onTab:choose,position,billingEvent:annualFees && modern ? event : undefined,fees:modern && showFees ? table=>showFees(event,table,annualFees) : undefined}}>
      {!modern && studio ? <>
        <nav className="annual-nav" aria-label="表單作業"><Button variant="ghost" onPress={()=>leaveStudio(()=>setEditing(false))}>返回名單</Button><strong>報名表單</strong></nav>
        <Studio guard={studioGuard} api={api} event={event}/>
      </> : <>
      <DeskSettings modern={modern} open={drawer==='settings'} close={()=>setDrawer(undefined)}>
      {event.authorityId && <p>{[event.globalAdmin && tr('全域管理員'),event.eventAdmin && tr('單場管理員')].filter(Boolean).join(' · ')}</p>}
      {modern && edit && !action && !error && <>
        <h3>{tr("報名表單")}</h3>
        <Button variant="secondary" onPress={()=>{setDrawer(undefined);edit()}}>
          <FileText size={16} aria-hidden/>{tr("報名表單")}
        </Button>
      </>}
      {modern&&<h3>{tr("報名設定")}</h3>}
      {modern && <EditDeadline key={[eventId,eventVersion,event.controlVersion,event.authorityId,event.assignmentId].join('/')} event={event} api={api} done={back}/>}
      {!modern && annual && protectedAnnual && event.authorityId && (event.globalAdmin||event.eventAdmin) && event.controlVersion && !event.paused &&
        <details><summary>{tr("補件期限 · {0}", event.supplementUntil ? taipei(event.supplementUntil,tr.locale) : tr("尚未設定"))}</summary>
        </details>}
      {annual && protectedAnnual && event.globalAdmin === true && !event.assignmentId &&
        registrationId(event.authorityId) && registrationId(eventId) && registrationId(eventVersion) &&
        hasGuestPolicy(api) &&
        <WindowGuestPolicy api={api} event={event} discard={discard} monitor={!!office || event.paused} />}
      {modern && event.globalAdmin && event.authorityId && <h3>{tr("權限設定")}</h3>}
      {annual && event.globalAdmin && event.authorityId && <WindowManagers api={api} event={event} discard={discard}/>}
        {modern&&controlButtons&&controlButtons.some(Boolean)&&<>
          {controlButtons.slice(0,2).some(Boolean)&&<><h3>{tr("場次控制")}</h3>{controlButtons.slice(0,2)}</>}
          {controlButtons[2]&&<><h3>{event.paused?tr("恢復作業"):tr("危險操作")}</h3>{controlButtons[2]}</>}
        </>}
      </DeskSettings>
      {openLateRegistration && drawer==='late' && <DeskSettings modern late open close={()=>setDrawer(undefined)}>
        <LateRegistration jump={office?showApplicant:undefined} key={navigationKey} event={event} api={api} discard={discard}/>
      </DeskSettings>}
      {modern && studio && <Modal isOpen onOpenChange={open=>{if(!open)leaveStudio(()=>setEditing(false))}}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="studio-modal sentry-block">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{tr("報名表單")}</Modal.Heading>
              <Button variant="ghost" aria-label={tr("關閉")} onPress={()=>leaveStudio(()=>setEditing(false))}><X size={18} aria-hidden/></Button>
            </Modal.Header>
            <Modal.Body>
              <Studio guard={studioGuard} api={api} event={event}/>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container></Modal.Backdrop>
      </Modal>}
      {event.paused ? <>
        <p role="status">{tr("本場已全面暫停，名單與補件暫不開放。")}</p>
        {useGlobalHeader && controlButtons && <div className="toolbar-actions">{controlButtons}</div>}
      </> : <>
      {roomEnabled && (!modern||stay||basicOnly||!officeEnabled||data?.total===0) && <div className="toolbar-actions">
        <Button isDisabled={!stay} onPress={() => { setStay(false); switchDesk(false); notify('') }}>{tr("正式名單")}</Button>
        <Button isDisabled={stay} onPress={()=>{resetRows();setBasicOnly(false);setStay(true)}}>{tr("同房需求")}</Button>
      </div>}
      {message && <p role="status">{tr(message)}</p>}
      {stay&&roomEnabled?<WindowStayDesk annual={annual} binding={binding} api={api} eventId={eventId}/>:!data ? modern?<AnnualLoading/>:<p role="status">{tr("讀取名單中…")}</p> : <>
        {!office && openLateRegistration && <AnnualMore disabled={busy} items={[{id:'late',label:tr('補報名'),run:openLateRegistration}]}/>}
        {(office||emptyWorkbook) && event.authorityId &&
          <WindowOfficeTables annual={annual||bound} modern={modern} workbookOnly={emptyWorkbook} event={event} reviewRooms={()=>{if(!roomEnabled)return;resetRows();setBasicOnly(false);setStay(true)}} onRevoked={() => discard(false)} binding={{...binding,authorityId:event.authorityId}} key={[navigationKey, grants.documents, grants.export, emptyWorkbook, rosterVisit].join('/')}
            fallback={!bound&&<Button variant="secondary" onPress={()=>switchDesk(true)}>{tr("重新查詢基本審核名單")}</Button>} onDecided={()=>refresh(n=>n+1)} openRoster={!emptyWorkbook&&(modern || openRoster && page === 1 && !version)} api={api} eventId={eventId} eventVersion={eventVersion} grants={grants} />}
        {!bound&&basicOnly && <Button variant="secondary" onPress={()=>switchDesk(false)}>{tr("返回正式報名表格")}</Button>}
        {modern && !basicOnly && !event.paused && grants.logistics && data.total===0 &&
          <EmptyAnnualLinks key={navigationKey} event={event}/>}
        {!office && (bound||annual?queue:basic)}
      </>}
      </>}
      </>}
      </AnnualWorkspace.Provider>
    </>}
  </>
  if (useGlobalHeader) {
    return <>
      {createPortal(<>
        {backButton}
        <h1 className="admin-header-workspace-title" title={event.title}>{event.title}</h1>
      </>, header.leading!)}
      {header.center && createPortal(<div className="annual-header-tabs" ref={setTabs}/>, header.center)}
      <section className="page-stack admin-editor-page registration-roster registration-window-desk annual-window annual-window--header-integrated">
        <div className="admin-editor-page__body">{workspaceBody}</div>
      </section>
    </>
  }
  return <AdminEditorPageLayout className={modern?"registration-roster registration-window-desk annual-window":"registration-roster registration-window-desk"} title={modern?event.title:event.title + ' ' + tr("· 正式名單")}
    beforeTitle={modern&&backButton}
    badges={modern&&<div className="annual-header-tabs" ref={setTabs}/>}
    description={modern?undefined:[eventDates(event,tr.locale),tr(phaseLabel[event.phase]),windowTimes(event,tr)].filter(Boolean).join(' · ')}
    actions={<>
      {!modern&&controlButtons}
      {!modern&&<Button variant="secondary" isDisabled={busy} onPress={() => leaveStudio(()=>back())}>{tr("返回排程")}</Button>}
      {showFees && (!modern || (!office && !!data)) && !studio && !action && <Button isDisabled={busy} onPress={()=>showFees(event,undefined,annualFees)}>{tr("費用")}</Button>}
      {modern&&<div className="annual-export" ref={setTarget}/>}
      {!action&&!error&&!studio&&edit&&!modern&&<Button variant="secondary" onPress={edit}>{tr("報名表單")}</Button>}
      {settingsButton}
    </>}>
    {workspaceBody}
  </AdminEditorPageLayout>
}
