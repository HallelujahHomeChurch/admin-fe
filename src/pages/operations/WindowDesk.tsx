import { useStaffCopy } from '../../preferences/staff-copy'
import { ArrowLeft, Settings } from 'lucide-react'
import { AnnualWorkspace, type AnnualPosition } from './annual-context'
import { DeskSettings } from './AnnualWorkspace'
import { Studio } from './Studio'
import { eligible, hasStudio } from './StudioApi'
import { EditDeadline } from './EditDeadline'
import { useDeskAccess } from './useOfficeAccess'
import { WindowStayDesk } from './WindowStayDesk'
import { WindowOfficeTables, type OfficeApi } from './WindowOfficeTables'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { AnnualTabs } from './AnnualTabs'
import { FeeEntry, FeeReturn, type DeskTab } from './fees/entry'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RegistrationWindowDeskRow as Row, RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import { hasGuestPolicy } from './registration-guest-policy'
import { WindowGuestPolicy } from './WindowGuestPolicy'
import { TicketDesk } from './TicketDesk'
import { WindowManagers } from './WindowManagers'
import type { WindowProps } from './RegistrationWindows'
import { phaseLabel, windowTimes, taipei, lastSecond } from './registration-time'
import { registrationId } from './registration-receipts'

type Action = { row: Row; decision: 'approve' | 'reject' } | 'intake' | 'all' | 'stay'
const state = { pending: '待審查', confirmed: '已核准', rejected: '已拒絕', cancel_pending: '取消待審', canceled: '已取消' }
// Older desk responses use the original form option. Keep explicit requests for contact distinct.
function answer(label: string, value: string) {
  return label.endsWith('這次的機票如何安排？') && value === '自行購票（含海外出發），免填護照資料'
    ? '自行購票或有特殊情況' : value
}

const size = 10
const mode = 'live'

export function WindowDesk({ api, event, back, grants, assigned, openRoster, annualFees,legacyFees }: {
  legacyFees?:boolean
  annualFees?: boolean
  assigned?: boolean
  openRoster?: boolean
  api: WindowProps['api'] & OfficeApi; grants: WindowProps['grants']; event: Summary & { ticketDeskEnabled?:boolean; officeTables?: boolean; intakePaused?: boolean; stayLocked?: boolean }; back: (message?: string) => void
}) {
  const tr = useStaffCopy()

  const fees = useContext(FeeEntry)
  const [operators,showOperators]=useState(false)
  const [settings,setSettings]=useState(false)
  const [target,setTarget]=useState<HTMLDivElement|null>(null)
  const destination=useContext(FeeReturn)
  const sameDesk=destination && destination.eventId===event.eventId && destination.eventVersion===event.eventVersion &&
    destination.authorityId===event.authorityId && destination.assignmentId===event.assignmentId
  const initial=sameDesk ? destination.tab : '名單'
  const [tab,choose]=useState<Exclude<DeskTab,'報名表單'>>(initial==='報名表單'?'名單':initial)
  const [editing,setEditing]=useState(initial==='報名表單')
  const [deadline,setDeadline]=useState('')
  const [basicOnly, setBasicOnly]=useState(false)
  const [expanded, expand] = useState<Row>()
  const [stay, setStay] = useState(false)
  const [page, go] = useState(1)
  const [data, load] = useState<Awaited<ReturnType<typeof api.desk>>>()
  const [error, fail] = useState('')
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
  const modern=annual && protectedAnnual && 'roomsEnabled' in event && event.roomsEnabled===true
  const [position]=useState<AnnualPosition>(()=>sameDesk && modern && annualFees && destination.code &&
    !event.paused && Date.parse(event.endsAt)>Date.now()
    ? {jump:{code:destination.code,expires:Date.now()+300000}} : {})
  const consumed=useRef(false)
  useLayoutEffect(()=>{
    if (!consumed.current && destination?.code){
      consumed.current=true
      destination.consume?.()
    }
  },[destination])
  const scoped=typeof event.intakePaused==='boolean'
  const roomEnabled=typeof event.stayLocked==='boolean' && typeof api.stayDesk==='function'
  const controls={
    all:[event.paused?'恢復原排程':scoped?'緊急全面暫停':'暫停收件',event.paused?'依原排程和各項限制恢復作業。':'立即停止本場報名、補件與名冊查閱。已送出的紀錄會保留。',event.paused],
    intake:[event.intakePaused?'恢復新報名':'暫停新報名','只影響新報名，原單補件與工作台作業維持。',!!event.intakePaused],
    stay:[event.stayLocked?'解除同房鎖定':'鎖定同房','鎖定會凍結床位並影響自動核准。解鎖將釋放保留空位，請先確認住宿清單。',!!event.stayLocked],
  } as const
  const canChange = event.controlVersion && (!assigned || !event.paused) && typeof api.pause === 'function'
  const officeEnabled = !basicOnly && registrationId(event.authorityId) && !stay && event.officeTables && !event.paused && grants.logistics && typeof api.officeView==='function'
  const office = officeEnabled && !!data?.total
  function discard(hidden: boolean) {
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
  useEffect(() => {
    const c = new AbortController()
    request.current = c
    if (event.paused || stay || error || document.hidden) return () => c.abort()
    api.desk({ authorityId:event.authorityId, assignmentId:event.assignmentId, eventId, mode, page, size }, c.signal).then(result => {
      if (c.signal.aborted) return
      if (result.rows.some(row => row.mode !== mode || !registrationId(row.entryId) || !registrationId(row.entryVersion))) throw Error()
      if (page > 1 && !result.rows.length) go(1)
      // The office loads its own protected rows. Retain only the count for
      // choosing the view, never a hidden copy of the basic desk.
      else load(officeEnabled ? { ...result, rows: [] } : result)
    }).catch(() => { if (!c.signal.aborted) fail("無法核對名單，請返回排程後重新載入。") })
    return () => c.abort()
  }, [api, eventId, event.authorityId,event.assignmentId, event.paused, page, version, stay, error, officeEnabled])

  async function saveDeadline(){
    const signal=request.current?.signal
    if(!event.controlVersion||!deadline||!signal||signal.aborted||busy)return
    setBusy(true)
    try{
      const supplementUntil=new Date(deadline+':00+08:00').toISOString()
      const result=await api.deadline({eventId,eventVersion,...binding,controlVersion:event.controlVersion,action:'deadline',supplementUntil},signal)
      signal.throwIfAborted()
      if(Date.parse(result.supplementUntil)!==Date.parse(supplementUntil))throw Error()
      back('已更新本場補件期限。')
    }catch{if(!signal.aborted)fail(tr("無法確認補件期限，請返回排程核對。"))}
    finally{if(!signal.aborted)setBusy(false)}
  }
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
  const basic=data && <>
        <h2>{tr("正式共 {0} 筆", data.total)}</h2>
        {data.rows.map(row => <AdminSectionCard key={row.entryId} title={row.name}
          description={tr(state[row.state]) + ' · ' + taipei(row.submittedAt,tr.locale) + ' · ' + row.entryId.slice(0, 8)}>
          {row.answers.length > 0 && <>
            <Button variant="secondary" aria-expanded={expanded === row} onPress={() => {
              if (expanded === row) { access.cancelInteraction(); expand(undefined) }
              else access.verify(() => expand(row))
            }}>{expanded === row ? tr("收起回答") : tr("查看回答")}（{row.answers.length}）</Button>
            {expanded === row && row.answers.map(({ label, value }, i) => <p key={i}><strong>{label}</strong>　{answer(label, value)}</p>)}
          </>}
          {(row.state === 'pending' || row.state==='cancel_pending') && <div className="toolbar-actions">
            <Button onPress={() => confirm({ row, decision: 'approve' })}>{tr("核准{0}", row.state==='cancel_pending' && tr("整單取消"))}</Button>
            <Button variant="danger" onPress={() => confirm({ row, decision: 'reject' })}>{tr("拒絕{0}", row.state==='cancel_pending' && tr("整單取消"))}</Button>
          </div>}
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
          <Button key={key} isDisabled={busy} variant={modern&&key==="all"&&!event.paused?"danger":"secondary"} onPress={()=>{setSettings(false);confirm(key)}}>{tr(controls[key][0])}</Button>)
  return <AdminEditorPageLayout className={modern?"registration-roster registration-window-desk annual-window":"registration-roster registration-window-desk"} title={modern?event.title:event.title + ' ' + tr("· 正式名單")}
    beforeTitle={modern&&<Button variant="ghost" aria-label={tr("返回排程")} isDisabled={busy} onPress={()=>back()}><ArrowLeft size={20} aria-hidden/></Button>}
    description={modern?tr(phaseLabel[event.phase])+' ' + tr("· 新報名截止") + ' '+lastSecond(event.closesAt,tr.locale):tr(phaseLabel[event.phase]) + ' · ' + windowTimes(event,tr)}
    actions={<>
      {!modern&&controlButtons}
      {!modern&&<Button variant="secondary" isDisabled={busy} onPress={() => back()}>{tr("返回排程")}</Button>}
      {showFees && (!modern || (!office && !!data)) && !studio && !action && <Button isDisabled={busy} onPress={()=>showFees(event,undefined,annualFees)}>{tr("費用")}</Button>}
      {modern&&<div className="annual-export" ref={setTarget}/>}
      {!action&&!error&&!studio&&edit&&(!modern||!office)&&<Button variant="secondary" onPress={edit}>{tr("報名表單")}</Button>}
      {modern&&!action&&!error&&!studio&&<Button aria-label={tr("場次設定")} isDisabled={busy} onPress={()=>setSettings(true)}>
        <Settings size={17} aria-hidden/><span className="annual-settings-label">{tr("場次設定")}</span>
      </Button>}
    </>}>
    {error ? <p role="alert">{tr(error)}</p> : typeof action==='string' ? <AdminSectionCard title={tr('{0}「{1}」？',tr(controls[action][0]),event.title)}>
      <p>{tr(controls[action][1])}</p>
      {action==='stay'&&assigned&&<p>{tr('鎖定後僅全域管理員可解除同房鎖定。')}</p>}
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={cancelConfirmation}>{tr("取消")}</Button>
        <Button variant={controls[action][2] ? 'primary':'danger'} isDisabled={busy} onPress={submit}>{tr("確認{0}", tr(controls[action][0]))}</Button>
      </div>
    </AdminSectionCard> : action ? <AdminSectionCard
      tone={action.decision === 'reject' ? 'danger' : 'default'}
      title={tr('{0}{1}的正式{2}', action.decision === 'approve' ? tr("核准") : tr("拒絕"),action.row.name,action.row.state==='cancel_pending'?tr("整單取消申請？"):tr("申請？"))}>
      <p>{tr("送出時間 {0} · {1}", taipei(action.row.submittedAt,tr.locale), action.row.entryId.slice(0, 8))}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={cancelConfirmation}>{tr("返回核對")}</Button>
        <Button variant={action.decision === 'approve' ? 'primary' : 'danger'} isDisabled={busy} onPress={submit}>
          {action.decision === 'approve' ? tr("確認核准") : tr("確認拒絕")}
        </Button>
      </div>
    </AdminSectionCard> : <>
      <AnnualWorkspace.Provider value={{target,edit,initialTab:tab,onTab:choose,position,billingEvent:annualFees && modern ? event : undefined,fees:modern && showFees ? table=>showFees(event,table,annualFees) : undefined}}>
      {studio ? <>
        {modern && annualFees ? <div className="annual-nav"><AnnualTabs tab="報名表單" choose={next=>{choose(next);setEditing(false)}}
          fees={showFees?()=>showFees(event,undefined,true):undefined}/></div> :
        <nav className="annual-nav" aria-label="表單作業"><Button variant="ghost" onPress={()=>setEditing(false)}>返回名單</Button><strong>報名表單</strong></nav>}
        <Studio api={api} event={event}/>
      </> : <>
      <DeskSettings modern={modern} open={settings} close={()=>setSettings(false)}>
      {event.authorityId && <p>{[event.globalAdmin && tr('全域管理員'),event.eventAdmin && tr('單場管理員')].filter(Boolean).join(' · ')}</p>}
      {modern&&<><h3>{tr("報名設定")}</h3><p>{tr("新報名截止 · {0}", lastSecond(event.closesAt,tr.locale))}</p></>}
      {modern && <EditDeadline key={[eventId,eventVersion,event.controlVersion,event.authorityId].join('/')} event={event} api={api} done={back}/>}
      {!modern && annual && protectedAnnual && event.authorityId && (event.globalAdmin||event.eventAdmin) && event.controlVersion && !event.paused &&
        <details><summary>{tr("補件期限 · {0}", event.supplementUntil ? taipei(event.supplementUntil,tr.locale) : tr("尚未設定"))}</summary>
          <p>{tr("僅影響本場補件。報名時間、住宿與清理期限維持不變。")}</p>
          <label className="operations-field">{tr("補件截止（台灣時間）")}<input type="datetime-local" value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
          <Button isDisabled={busy||!deadline} onPress={saveDeadline}>{tr("確認設定補件期限")}</Button>
        </details>}
      {annual && protectedAnnual && event.globalAdmin === true && !event.assignmentId &&
        registrationId(event.authorityId) && registrationId(eventId) && registrationId(eventVersion) &&
        hasGuestPolicy(api) &&
        <WindowGuestPolicy api={api} event={event} discard={discard} monitor={!!office || event.paused} />}
      {modern&&event.ticketDeskEnabled===true&&!event.paused&&(event.globalAdmin||event.eventAdmin)&&
        (operators?<TicketDesk api={api} event={event} back={()=>showOperators(false)}/>:<Button onPress={()=>showOperators(true)}>{tr('票務同工與共用航班')}</Button>)}
      {modern && event.globalAdmin && event.authorityId && <h3>{tr("權限設定")}</h3>}
      {annual && event.globalAdmin && event.authorityId && <WindowManagers api={api} event={event} discard={discard}/>}
        {modern&&controlButtons&&controlButtons.some(Boolean)&&<>
          {controlButtons.slice(0,2).some(Boolean)&&<><h3>{tr("場次控制")}</h3>{controlButtons.slice(0,2)}</>}
          {controlButtons[2]&&<><h3>{event.paused?tr("恢復作業"):tr("危險操作")}</h3>{controlButtons[2]}</>}
        </>}
      </DeskSettings>
      {event.paused ? <p role="status">{tr("本場已全面暫停，名單與補件暫不開放。")}</p> : <>
      {roomEnabled && (!modern||stay||basicOnly||!officeEnabled||data?.total===0) && <div className="toolbar-actions">
        <Button isDisabled={!stay} onPress={() => { setStay(false); switchDesk(false); notify('') }}>{tr("正式名單")}</Button>
        <Button isDisabled={stay} onPress={()=>{resetRows();setBasicOnly(false);setStay(true)}}>{tr("同房需求")}</Button>
      </div>}
      {message && <p role="status">{tr(message)}</p>}
      {stay?<WindowStayDesk binding={binding} api={api} eventId={eventId}/>:!data ? <p role="status">{tr("讀取名單中…")}</p> : <>
        {office && event.authorityId &&
          <WindowOfficeTables modern={modern} event={event} reviewRooms={()=>{resetRows();setBasicOnly(false);setStay(true)}} onRevoked={() => discard(false)} binding={{...binding,authorityId:event.authorityId}} key={[eventId, eventVersion, grants.documents, grants.export].join('/')}
            fallback={<Button variant="secondary" onPress={()=>switchDesk(true)}>{tr("重新查詢基本審核名單")}</Button>} onDecided={()=>refresh(n=>n+1)} openRoster={modern || openRoster && page === 1 && !version} api={api} eventId={eventId} eventVersion={eventVersion} grants={grants} />}
        {basicOnly && <Button variant="secondary" onPress={()=>switchDesk(false)}>{tr("返回正式報名表格")}</Button>}
        {!office && basic}
      </>}
      </>}
      </>}
      </AnnualWorkspace.Provider>
    </>}
  </AdminEditorPageLayout>
}
