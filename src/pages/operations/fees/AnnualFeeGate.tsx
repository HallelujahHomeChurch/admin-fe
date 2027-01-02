import {permissionTimeout,watchPermissions,monitorSummary,checkPermission} from '../office-summary'
import {runAnnualRead} from '../annual-read'
import {useAnnualSession} from '../office-session'
import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Download } from 'lucide-react'
import { useAuth } from '../../../auth/auth-context'
import { useAdminHeader } from '../../../components/admin-header-context'
import { AdminEditorPageLayout, AdminSectionCard } from '../../../components/patterns'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { registrationGrants, type Client } from '../registration-finance'
import { registrationFailureStatus } from '../registration-receipts'
import { taipei } from '../registration-time'
import { useOfficeCooldown } from '../useOfficeCooldown'
import { stillReadable, useOfficeAccess } from '../useOfficeAccess'
import type { WindowProps } from '../RegistrationWindows'
import { WindowManagers } from '../WindowManagers'
import { AnnualLoading,AnnualRefresh } from '../AnnualControls'
import { AnnualTabs } from '../AnnualTabs'
import { eligible, hasStudio } from '../StudioApi'
import { clearFeeDraft, FeeEntry, FeeReturn, type DeskTab, type Destination, type FeeLocation, type FeeMemory, type RosterNames } from './entry'
import { voidPreview, cashPosting, duplicateReference, ticketPosting, active, actions, ledger, mayWrite, readScopes, sameAccess, type Command, type FeeGrants, type Scope, type View } from './ledger'
import { OfficeLedger, postEntry } from './posting'
import { unassessed } from './statement'
import { FeePanel, type FeePosition } from './FeePanel'
import { downloadLedger } from './statement'
import './fees.css'

type Selection = {deskEvent?:import('../EditDeadline').AnnualEvent;id?:string; names?:RosterNames; office?:boolean; source?:FeeLocation; studio?:boolean; endsAt?:string}
type Props = {client:Client; memory:FeeMemory}
type ReturnTo = {position:FeePosition; scope:Scope; until:string}
type Access = Props & {resume?:ReturnTo; rememberPosition?:(next?:ReturnTo)=>void;api:WindowProps['api']; grants:FeeGrants; back:(destination?:Destination)=>void}

// The overview has no window data. Discover the advertised mode before
// showing an entry, without probing the legacy fee API on any failure.
export function AnnualFeeLink({api,legacy}:{api:WindowProps['api'];legacy:boolean}) {
  const tr=useStaffCopy()
  const open=useContext(FeeEntry)
  const [mode,setMode]=useState<'office'|'legacy'>()
  useEffect(()=>{
    const owner=new AbortController()
    const signal=AbortSignal.any([owner.signal,AbortSignal.timeout(permissionTimeout)])
    monitorSummary(api,signal).then(summary=>{
      if (signal.aborted || document.hidden || !Array.isArray(summary.rows)) return
      if ('annualFees' in summary) {
        if (summary.annualFees===true) setMode('office')
      } else if (legacy) setMode('legacy')
    }).catch(()=>{ /* The schedule has its own retry and authority check. */ })
    return ()=>owner.abort()
  },[api,legacy])
  return open && mode ? <Button onPress={()=>open(undefined,undefined,mode==='office')}>{tr('年會費用')}</Button> : null
}

export function AnnualFeeGate({children, ...props}:Props & {children:ReactNode}) {
  const {profile,operationsApi}=useAuth()
  const grants=registrationGrants(profile?.permissions??[])
  const api='windows' in operationsApi && operationsApi.windows
  const {memory}=props
  // Never put a name search into FeeMemory. Only a live, same-authority
  // return from a desk shortcut may restore it while both rosters are valid.
  const [resume,rememberPosition]=useState<ReturnTo>()
  useEffect(()=>{
    if(!resume)return
    const clear=()=>rememberPosition(undefined)
    const timer=setTimeout(clear,Math.max(0,Date.parse(resume.until)-Date.now()))
    document.addEventListener('visibilitychange',clear)
    window.addEventListener('pagehide',clear)
    return ()=>{
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',clear)
      window.removeEventListener('pagehide',clear)
    }
  },[resume])
  const [destination,navigate]=useState<Destination>()
  const [current,select]=useState<Selection | undefined>(()=>{
    const source=memory.location
    if (source) return {id:source.eventId,office:source.office,source,studio:source.studio,endsAt:source.endsAt}
    if (memory.interrupted) return {id:memory.interrupted.eventId,office:memory.interrupted.office}
  })
  if (!api) return children
  if (current && (current.office || grants.finance)) {
    const capabilities=current.office ? {...grants,finance:true,collect:true,refund:true} : grants
    return <FeeWorkspace {...props} resume={resume} rememberPosition={rememberPosition} api={api} grants={capabilities} selected={current} back={next=>{
      memory.location=undefined
      if (!next) {clearFeeDraft(memory);rememberPosition(undefined)}
      const route:Destination|undefined=next?.code ? {...next,consume:()=>navigate(current=>current===route ? {...next,code:undefined} : current)} : next
      navigate(route)
      select(undefined)
    }}/>
  }
  return <FeeReturn.Provider value={destination}><FeeEntry.Provider value={(event,table,office=false)=>{
    if (!office && !grants.finance) return
    const source=office && event ? {office,eventId:event.eventId,eventVersion:event.eventVersion,
      authorityId:event.authorityId,assignmentId:event.assignmentId} : undefined
    let names:RosterNames|undefined
    if (event?.authorityId && table?.view==='roster' && active(table.until) &&
      event.eventId===table.eventId && event.eventVersion===table.eventVersion) {
      const aliases=new Map(table.rows.map(row=>[row[0],row[1]]))
      if (aliases.size===table.rows.length) names={
        names:aliases, eventId:event.eventId, eventVersion:event.eventVersion, until:table.until,
        authorityId:event.authorityId, assignmentId:event.assignmentId,
      }
    }
    if(!names||!office||!resume||!sameAccess(names,resume.scope))rememberPosition(undefined)
    select({deskEvent:event,id:event?.eventId,names,office,source,studio:event && eligible(event) && hasStudio(api),
      endsAt:event?.endsAt})
  }}><OfficeLedger.Provider value={{...props,api}}>{children}</OfficeLedger.Provider></FeeEntry.Provider></FeeReturn.Provider>
}

export function FeeWorkspace({selected, ...access}:Access & {selected:Selection}) {
  const {api,back,memory}=access
  const {office=false,source}=selected
  useAnnualSession(office)
  const tr=useStaffCopy()
  const header=useAdminHeader()
  const [names,setNames]=useState(selected.names)
  const [id,pick]=useState(selected.id??memory.interrupted?.eventId)
  const [events,show]=useState<Scope[]>()
  const [desks,setDesks]=useState<NonNullable<Selection['deskEvent']>[]>([])
  const [revision,refresh]=useState(0)
  const [ended,end]=useState(false)
  const {waiting,stop}=useOfficeCooldown()
  const delay=waiting('fees')
  const [error,fail]=useState('')
  const cooling=useEffectEvent(()=>waiting('fees'))
  const limited=useEffectEvent((error:unknown)=>stop('fees',error))
  const removeNames=useCallback(()=>{
    selected.names?.names.clear()
    setNames(undefined)
  },[selected])
  useOfficeAccess(api,office?undefined:names,names??{authorityId:''},removeNames)
  useEffect(()=>{
    if (!names) return
    const timer=setTimeout(removeNames,Math.max(0,Date.parse(names.until)-Date.now()))
    return ()=>clearTimeout(timer)
  },[names,removeNames])
  useLayoutEffect(()=>{
    const owner=new AbortController()
    const signal=owner.signal
    runAnnualRead(signal,readSignal=>readScopes(api,readSignal,office),{
      wait:()=>cooling()*1000,limited,
    }).then(async items=>{
      if (signal.aborted || document.hidden) return
      if (source && office && !items.some(s=>sameAccess(source,s))) {
        removeNames(); clearFeeDraft(memory)
        fail('原場次或管理權限已變更，請返回報名管理重新確認。')
        return
      }
      // Fees opened from the overview or after suspension have no desk context.
      // Match fresh authority and version before choosing the ticket workflow.
      if(office&&items.some(item=>!selected.deskEvent||!sameAccess(selected.deskEvent,item))){
        const summary=await runAnnualRead(signal,s=>api.query({},s),{wait:()=>cooling()*1000,limited})
        if(signal.aborted||document.hidden)return
        setDesks(summary.rows.filter(row=>items.some(item=>sameAccess(row,item))))
      }
      show(items)
    }).catch(reason=>{
      if (owner.signal.aborted) return
      removeNames()
      if ([400,401,403,404,409,410,422].includes(registrationFailureStatus(reason))) clearFeeDraft(memory)
      fail([401,403].includes(registrationFailureStatus(reason))
        ? '目前沒有本場費用權限。' : '無法確認費用場次，請重新查詢或確認服務已支援年會費用。')
    })
    return ()=>owner.abort()
  },[api,revision,office,source,removeNames,memory,selected.deskEvent])
  function reload() {
    show(undefined); fail(''); refresh(n=>n+1)
  }
  if(!events&&!error&&source&&selected.deskEvent){
    const loadingBack=<Button variant="ghost" aria-label={tr('返回報名管理')} onPress={()=>back()}><ArrowLeft size={19}/></Button>
    if(header?.leading)return <>
      {createPortal(<>
        {loadingBack}
        <h1 className="admin-header-workspace-title" title={selected.deskEvent.title}>{selected.deskEvent.title}</h1>
      </>,header.leading)}
      {header.center&&createPortal(<div className="annual-header-tabs"><AnnualTabs tab="費用" disabled studio={selected.studio}/></div>,header.center)}
      <section className="page-stack admin-editor-page annual-fees annual-window annual-window--header-integrated">
        <div className="admin-editor-page__body"><AnnualLoading/></div>
      </section>
    </>
    return <AdminEditorPageLayout className="annual-fees annual-window" title={selected.deskEvent.title}
      beforeTitle={loadingBack}
      badges={<div className="annual-header-tabs"><AnnualTabs tab="費用" disabled studio={selected.studio}/></div>}>
      <AnnualLoading/>
    </AdminEditorPageLayout>
  }
  const scope=events?.find(s=>s.eventId===id)
  const jump=!ended && office && source && scope && sameAccess(source,scope) && selected.endsAt && active(selected.endsAt) && source.authorityId
    ? (tab:DeskTab,code?:string)=>{removeNames();back({...source,authorityId:source.authorityId!,tab,code})} : undefined
  const desk=scope&&(selected.deskEvent&&sameAccess(selected.deskEvent,scope)?selected.deskEvent:desks.find(d=>sameAccess(d,scope)))
  if (scope) return <LedgerSession deskEvent={desk} {...access} scope={scope} key={scope.eventId} office={office} jump={jump} studio={selected.studio}
    recheck={()=>{end(true);reload()}} backToDesk={(!source || !jump)&&office?()=>back():undefined} endsAt={selected.endsAt} removeNames={removeNames}
    aliases={names?.eventId===scope.eventId && names.eventVersion===scope.eventVersion && active(names.until)?names:undefined}
    back={()=>{removeNames(); memory.location=undefined; clearFeeDraft(memory); pick(undefined); reload()}}/>
  return <AdminEditorPageLayout title={tr('年會費用')} description={tr('活動結束後仍可在保存期限內對帳，期限以台灣時間顯示。')}
    actions={<Button onPress={()=>back()}>{tr('返回報名管理')}</Button>}>
    {error?<AdminSectionCard><p role="alert">{delay?tr('查詢次數較多，請{0} 秒後再試。',String(delay)):tr(error)}</p><Button isDisabled={!!delay} onPress={reload}>{tr('重新查詢')}</Button></AdminSectionCard>
      :!events?<AnnualLoading/>:<>
        {id&&<p role="alert">{tr('原場次已過期或權限已變更，請確認場次。')}</p>}
        {!events.length&&<p>{tr('目前沒有可查詢的年會費用。')}</p>}
        {events.map(item=><AdminSectionCard key={item.eventId} title={item.title}
          description={tr('費用保存至')+' '+taipei(item.expiresAt,tr.locale)}
          actions={<Button onPress={()=>pick(item.eventId)}>{tr('費用')}</Button>}>
          <small>{tr('場次編號')} · {item.eventId.slice(0,8)}</small>
        </AdminSectionCard>)}
      </>}
  </AdminEditorPageLayout>
}

function LedgerSession({resume,rememberPosition,deskEvent,client,api,scope,grants,memory,back,aliases,removeNames,office,jump,studio,endsAt,backToDesk,recheck}:Access & {
  deskEvent?:Selection['deskEvent'];scope:Scope;recheck:()=>void;backToDesk?:()=>void;aliases?:RosterNames;removeNames:()=>void;office:boolean;endsAt?:string;jump?:(tab:DeskTab,code?:string)=>void;studio?:boolean
}) {
  const tr=useStaffCopy()
  const header=useAdminHeader()
  const [view,setView]=useState<View>()
  const position=resume&&aliases&&active(resume.until)&&sameAccess(resume.scope,scope)?resume.position:undefined
  useEffect(()=>{if(view)rememberPosition?.(undefined)},[rememberPosition,view])
  const capture=useRef<(()=>void)|null>(null)
  const [denied,restrict]=useState(false)
  // If only the fee window is available, never infer legacy ticket access.
  const restrictedTickets=!!deskEvent?.ticketDeskEnabled||(office&&!deskEvent)
  const names=aliases?.names
  const [busy,setBusy]=useState(false)
  const {waiting,stop}=useOfficeCooldown()
  const delay=waiting('fees')
  const [error,fail]=useState('')
  const cooling=useEffectEvent(()=>waiting('fees'))
  const limited=useEffectEvent((error:unknown)=>stop('fees',error))
  const [message,tell]=useState('')
  const [revision,refresh]=useState(0)
  const [toolbar,setToolbar]=useState<HTMLDivElement|null>(null)
  const owner=useRef<AbortController|null>(null)
  const pending=memory.interrupted?.eventId===scope.eventId?memory.interrupted:undefined
  const lost=useCallback((temporary=false)=>{
    if (temporary) capture.current?.()
    else clearFeeDraft(memory)
    restrict(true)
    removeNames()
    owner.current?.abort()
    setView(undefined); setBusy(false); tell('')
    fail('費用已隱藏，請重新確認場次、期限與權限。')
  },[memory,removeNames])
  const managers=!denied && office && !!scope.authorityId && !scope.assignmentId && typeof api.managers==='function'
  // A summary refresh checks access without retaining a roster, even after the event.
  const poll=useEffectEvent(async (signal:AbortSignal)=>{
    const check=AbortSignal.any([signal,AbortSignal.timeout(permissionTimeout)])
    // A shared read can outlive this subscriber's deadline.
    const expired=()=>{if(!signal.aborted)lost(true)}
    check.addEventListener('abort',expired,{once:true})
    try {
      if (office && aliases) {
        const result=await monitorSummary(api,check)
        check.throwIfAborted()
        const matches=result.rows.filter(row=>row.eventId===scope.eventId)
        if(!('annualFees' in result) || result.annualFees!==true) return lost()
        if(!matches.length) {
          // The live desk closes before the finance window. Drop aliases and
          // compare fresh authority and journal versions before restoring.
          capture.current?.()
          removeNames()
          recheck()
          return
        }
        if(matches.length!==1 || !sameAccess(matches[0],scope) || matches[0].paused) return lost()
        if (!stillReadable(matches[0],aliases,aliases)) removeNames()
        return
      }
      const items=await checkPermission(check,()=>readScopes(api,check,office),()=>!document.hidden&&!cooling())
      if (!check.aborted && !items.some(s=>sameAccess(s,scope) &&
        Date.parse(s.expiresAt)===Date.parse(scope.expiresAt))) lost()
    } catch(reason) { if (!check.aborted) {limited(reason); lost(![401,403,404,409,410].includes(registrationFailureStatus(reason)))} }
    finally { check.removeEventListener('abort',expired) }
  })
  useEffect(()=>{
    if (!view && !managers) return
    const controller=new AbortController()
    // The authorized office summary also checks the roster binding. Don't
    // request a second summary while this binding is being monitored.
    const stopWatching=watchPermissions(api,()=>void poll(controller.signal))
    const expires=Date.parse(scope.expiresAt)-Date.now()
    const timer=expires<2147483647?setTimeout(()=>lost(),Math.max(0,expires)):undefined
    return ()=>{ controller.abort(); stopWatching(); clearTimeout(timer) }
  },[api,view,office,names,managers,lost,scope.expiresAt])
  useLayoutEffect(()=>{
    const controller=new AbortController()
    owner.current=controller
    const signal=controller.signal
    runAnnualRead(signal,readSignal=>ledger(client,scope,readSignal,undefined,office?api:undefined),{
      valid:()=>active(scope.expiresAt),wait:()=>cooling()*1000,limited,
    }).then(result=>{
      if (signal.aborted || document.hidden) return
      const {eventId,eventVersion,authorityId,assignmentId}=scope
      if(memory.expired){memory.expired=false;tell('費用暫存已到期，請重新輸入。')}
      const draft=memory.draft
      if(draft&&restrictedTickets&&ticketPosting(draft.input.action)){
        clearFeeDraft(memory)
        tell('票務作業已調整，未恢復舊票款表單。')
      }else if (draft && (!office || !sameAccess(draft.source,scope) || draft.version!==result.version ||
        draft.expires<=Date.now() || memory.interrupted)) {
        clearFeeDraft(memory)
        tell('場次、授權、帳目或時間已變更，未恢復上次輸入。')
      }
      memory.location={eventId,eventVersion,authorityId,assignmentId,office,studio,endsAt}
      restrict(false);setView(result)
    }).catch(reason=>{
      if (controller.signal.aborted) return
      const status=registrationFailureStatus(reason)
      if ([400,401,403,404,409,410,422].includes(status)) clearFeeDraft(memory)
      restrict(status!==409 && status!==422)
      removeNames()
      fail([401,403,404,410].includes(registrationFailureStatus(reason))?'目前沒有本場費用權限。':'無法核對最新費用，請重新查詢。')
    }).finally(()=>{if (owner.current===controller) owner.current=null})
    return ()=>{controller.abort();owner.current?.abort()}
  },[client,scope,revision,api,office,memory,studio,endsAt,removeNames,restrictedTickets])

  function reload() {
    owner.current?.abort()
    setView(undefined); tell(''); fail(''); refresh(n=>n+1)
  }

  async function run(action:'check'|'download'|Command) {
    if (!view || delay || busy || owner.current || document.hidden || memory.interrupted) return
    const write=typeof action!=='string' ? action : undefined
    if(write&&restrictedTickets&&ticketPosting(write.action))return
    if (!active(view.expiresAt) || (write && !mayWrite(write.action,grants))) return lost()
    const controller=new AbortController()
    owner.current=controller
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
    setBusy(true); fail(''); tell('')
    try {
      const result=write ? await postEntry(client,memory,scope,view,write,signal,office?api:undefined)
        : await ledger(client,scope,signal,undefined,office?api:undefined)
      if (signal.aborted || document.hidden) return
      if (write) {
        const count=write.action==='fee'&&write.code==='all'?unassessed(result).length:0
        tell(tr(actions[write.action])+' · '+tr('已記錄')+(count?' · '+tr('待設定團費')+' '+count:''))
      } else if (result.version!==view.version) {
        tell(tr('名單或帳目已更新，請重新核對。'))
      } else if (action==='download') {
        if (!grants.export || result.canExport!==true) return lost()
        downloadLedger(result)
        tell(tr('已下載不含姓名的對帳明細。'))
      } else {
        tell(result.blockers.length?tr('尚有例外，請先處理。'):'')
        setView(result)
        return (result.status==='draft'||result.status==='published') && !!result.rows.length && !result.blockers.length && result.rows.every(r=>r.balance===0)
      }
      setView(result)
    } catch (reason) {
      if (controller.signal.aborted || document.hidden) return
      stop('fees',reason)
      const status=registrationFailureStatus(reason)
      const rejected=status===422 && reason instanceof Error && 'code' in reason && reason.code==='invalid_settlement'
      // Re-read the journal after a competing payment. Never replay a financial write.
      if (write && cashPosting(write.action) && (status===409 || rejected && reason.message===duplicateReference)) {
        removeNames()
        reload()
        tell(tr('帳目已更新，請先核對最新紀錄與餘額，再決定是否登記。'))
        return
      }
      if (write && rejected) throw Error(reason.message)
      removeNames()
      restrict(status!==409 && status!==422)
      setView(undefined)
      fail(status===409?'名單或帳目已變更，請重新查詢後核對。':
        [401,403,404,410].includes(status)?'目前沒有本場費用權限。':
        write?'未能確認登記結果，請重查原帳，勿重複登記。':'無法核對最新費用，請重新查詢。')
    } finally {
      if (owner.current===controller) {owner.current=null; setBusy(false)}
    }
  }

  const backButton=<Button variant="ghost" aria-label={tr('返回年會費用')} onPress={()=>back()} isDisabled={busy}><ArrowLeft size={19}/></Button>
  const feeActions=<>
    {backToDesk&&<Button variant="ghost" isDisabled={busy} onPress={backToDesk}>{tr('返回報名管理')}</Button>}
    {view && grants.export && view.canExport===true && !memory.interrupted &&
      <Button variant="secondary" aria-label={tr('下載對帳')} isDisabled={busy} onPress={()=>void run('download')}><Download size={16} aria-hidden/><span className="annual-tool-label">{tr('下載對帳')}</span></Button>}
    {jump?<AnnualRefresh disabled={busy||!!delay} reload={reload}/>:<Button variant="secondary" isDisabled={busy||!!delay} onPress={reload}>{tr('重新查詢')}</Button>}
  </>
  const feeBody=<>
    {jump&&<div className="annual-fee-toolbar annual-desk annual-people" ref={setToolbar}/>}
    {!!delay&&<p role="status">{tr('查詢次數較多，請{0} 秒後再試。',String(delay))}</p>}
    {error?<p role="alert">{tr(error)}</p>:!view?<AnnualLoading/>:<>
      {message&&<p role="status" className="fee-message">{message}</p>}
      {pending && !busy && <AdminSectionCard title={tr('上次操作待核對')}>
        <p role="alert">{tr(actions[pending.action])} · {
          tr(view.operationIds.includes(pending.operationId)?
          '查到這筆操作，請核對明細，勿重複登記。':'尚未查到這筆操作，請核對原始憑證及帳目。')}</p>
        <code>{pending.operationId}</code>
        <Button onPress={()=>{memory.interrupted=undefined;tell(tr('已核對上次操作。'))}}>{tr('已核對紀錄')}</Button>
      </AdminSectionCard>}
      {memory.interrupted && !pending && <p role="alert">{tr('請先返回原場次核對上次操作。')}</p>}
      <FeePanel previewVoid={voidPreview(client,scope,view.version,office?api:undefined)} resume={aliases&&revision===0?position:undefined}
        rememberPosition={aliases?position=>rememberPosition?.({position,scope,until:aliases.until}):undefined}
        toolbar={jump?toolbar:null} tools={jump?feeActions:null} restrictedTickets={restrictedTickets} deskEvent={deskEvent?.ticketDeskEnabled?deskEvent:undefined} windows={api} key={view.status} memory={memory} capture={capture} locate={jump?code=>jump('名單',code):undefined} tickets={jump?code=>jump('訂票',code):undefined} view={view} names={names} grants={grants} busy={busy}
        blocked={!!memory.interrupted && !busy}
        check={()=>run('check')} post={async command=>{await run(command)}}/>
    </>}
    {managers&&<div className="fee-access"><WindowManagers api={api} feeScope={scope} discard={()=>lost()}/></div>}
  </>
  if(jump&&header?.leading){
    return <>
      {createPortal(<>
        {backButton}
        <h1 className="admin-header-workspace-title" title={scope.title}>{scope.title}</h1>
      </>,header.leading)}
      {header.center&&createPortal(<div className="annual-header-tabs"><AnnualTabs tab="費用" choose={jump} disabled={busy} edit={studio?()=>jump('報名表單'):undefined}/></div>,header.center)}
      <section className="page-stack admin-editor-page annual-fees sentry-block annual-window annual-window--header-integrated">
        <div className="admin-editor-page__body">
          {!view&&<div className="toolbar-actions annual-fee-header-actions">{feeActions}</div>}
          {feeBody}
        </div>
      </section>
    </>
  }
  return <AdminEditorPageLayout className={'annual-fees sentry-block'+(jump?' annual-window':'')} title={jump?scope.title:scope.title+' · '+tr('費用')}
    beforeTitle={backButton}
    badges={jump&&<div className="annual-header-tabs"><AnnualTabs tab="費用" choose={jump} disabled={busy} edit={studio?()=>jump('報名表單'):undefined}/></div>}
    description={jump?undefined:tr('新台幣整元')+' · '+tr('費用保存至')+' '+taipei(scope.expiresAt,tr.locale)}
    actions={jump&&view?undefined:feeActions}>
    {feeBody}
  </AdminEditorPageLayout>
}
