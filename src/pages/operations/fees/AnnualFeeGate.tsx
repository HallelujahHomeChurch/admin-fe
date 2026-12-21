import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../../../auth/auth-context'
import { AdminEditorPageLayout, AdminSectionCard } from '../../../components/patterns'
import { useStaffCopy } from '../../../preferences/staff-copy'
import { registrationGrants, type Client } from '../registration-finance'
import { registrationFailureStatus } from '../registration-receipts'
import { taipei } from '../registration-time'
import { useOfficeAccess } from '../useOfficeAccess'
import type { WindowProps } from '../RegistrationWindows'
import { FeeEntry, type FeeMemory, type RosterNames } from './entry'
import { active, actions, ledger, mayWrite, readScopes, type Command, type FeeGrants, type Scope, type View } from './ledger'
import { FeePanel } from './FeePanel'
import { downloadLedger } from './statement'
import './fees.css'

type Selection = {id?:string; names?:RosterNames}
type Props = {client:Client; memory:FeeMemory}
type Access = Props & {api:WindowProps['api']; grants:FeeGrants; back:()=>void}

export function AnnualFeeGate({children, ...props}:Props & {children:ReactNode}) {
  const {profile,operationsApi}=useAuth()
  const grants=registrationGrants(profile?.permissions??[])
  const api='windows' in operationsApi && operationsApi.windows
  const [current,select]=useState<Selection | undefined>(()=>props.memory.interrupted ? {id:props.memory.interrupted.eventId} : undefined)
  if (!grants.finance || !api) return children
  if (current) return <FeeWorkspace {...props} api={api} grants={grants} selected={current} back={()=>select(undefined)}/>
  return <FeeEntry.Provider value={(event,table)=>{
    let names:RosterNames|undefined
    if (event?.authorityId && table?.view==='roster' && active(table.until) &&
      event.eventId===table.eventId && event.eventVersion===table.eventVersion) {
      const aliases=new Map(table.rows.map(row=>[row[0],row[1]]))
      if (aliases.size===table.rows.length) names={
        names:aliases, eventId:event.eventId, eventVersion:event.eventVersion, until:table.until,
        authorityId:event.authorityId, assignmentId:event.assignmentId,
      }
    }
    select({id:event?.eventId,names})
  }}>{children}</FeeEntry.Provider>
}

export function FeeWorkspace({selected, ...access}:Access & {selected:Selection}) {
  const {api,back,memory}=access
  const tr=useStaffCopy()
  const [names,setNames]=useState(selected.names)
  const [id,pick]=useState(selected.id??memory.interrupted?.eventId)
  const [events,show]=useState<Scope[]>()
  const [revision,refresh]=useState(0)
  const [error,fail]=useState('')
  const removeNames=useCallback(()=>{
    selected.names?.names.clear()
    setNames(undefined)
  },[selected])
  useOfficeAccess(api,names,names??{authorityId:''},removeNames)
  useEffect(()=>{
    if (!names) return
    const timer=setTimeout(removeNames,Math.max(0,Date.parse(names.until)-Date.now()))
    return ()=>clearTimeout(timer)
  },[names,removeNames])
  useLayoutEffect(()=>{
    const owner=new AbortController()
    const signal=AbortSignal.any([owner.signal,AbortSignal.timeout(15000)])
    readScopes(api,signal).then(items=>{
      if (signal.aborted || document.hidden) return
      show(items)
    }).catch(reason=>{
      if (owner.signal.aborted) return
      fail([401,403].includes(registrationFailureStatus(reason))
        ? '目前沒有本場費用權限。' : '無法確認費用場次，請重新查詢或確認服務已支援年會費用。')
    })
    return ()=>owner.abort()
  },[api,revision])
  function reload() {
    show(undefined); fail(''); refresh(n=>n+1)
  }
  const scope=events?.find(s=>s.eventId===id)
  if (scope) return <LedgerSession {...access} scope={scope} key={scope.eventId}
    names={names?.eventId===scope.eventId && names.eventVersion===scope.eventVersion && active(names.until)?names.names:undefined}
    back={()=>{removeNames(); pick(undefined); reload()}}/>
  return <AdminEditorPageLayout title={tr('年會費用')} description={tr('活動結束後仍可在保存期限內對帳，期限以台灣時間顯示。')}
    actions={<Button onPress={back}>{tr('返回報名管理')}</Button>}>
    {error?<AdminSectionCard><p role="alert">{tr(error)}</p><Button onPress={reload}>{tr('重新查詢')}</Button></AdminSectionCard>
      :!events?<p role="status">{tr('正在核對費用權限…')}</p>:<>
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

function LedgerSession({client,api,scope,grants,memory,back,names}:Access & {scope:Scope;names?:Map<string,string>}) {
  const tr=useStaffCopy()
  const [view,setView]=useState<View>()
  const [busy,setBusy]=useState(false)
  const [error,fail]=useState('')
  const [message,tell]=useState('')
  const [revision,refresh]=useState(0)
  const [reviewed,review]=useState(false)
  const owner=useRef<AbortController|null>(null)
  const pending=memory.interrupted?.eventId===scope.eventId?memory.interrupted:undefined
  const lost=()=>{
    owner.current?.abort()
    setView(undefined); review(false); setBusy(false); tell('')
    fail('費用已隱藏，請重新確認場次、期限與權限。')
  }
  // A summary refresh checks access without retaining a roster, even after the event.
  const poll=useEffectEvent(async (signal:AbortSignal)=>{
    try {
      const items=await readScopes(api,AbortSignal.any([signal,AbortSignal.timeout(5000)]))
      if (!signal.aborted && !items.some(s=>s.eventId===scope.eventId && s.eventVersion===scope.eventVersion &&
        Date.parse(s.expiresAt)===Date.parse(scope.expiresAt))) lost()
    } catch { if (!signal.aborted) lost() }
  })
  useEffect(()=>{
    if (!view) return
    const controller=new AbortController()
    const monitor=setInterval(()=>void poll(controller.signal),10000)
    const expires=Date.parse(view.expiresAt)-Date.now()
    const timer=expires<2147483647?setTimeout(lost,Math.max(0,expires)):undefined
    return ()=>{ controller.abort(); clearInterval(monitor); clearTimeout(timer) }
  },[view])
  useLayoutEffect(()=>{
    const controller=new AbortController()
    owner.current=controller
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])
    ledger(client,scope,signal).then(result=>{
      if (!signal.aborted && !document.hidden) setView(result)
    }).catch(reason=>{
      if (controller.signal.aborted) return
      fail([401,403,404,410].includes(registrationFailureStatus(reason))?'目前沒有本場費用權限。':'無法核對最新費用，請重新查詢。')
    }).finally(()=>{if (owner.current===controller) owner.current=null})
    return ()=>{controller.abort();owner.current?.abort()}
  },[client,scope,revision])

  function reload() {
    owner.current?.abort()
    setView(undefined); review(false); tell(''); fail(''); refresh(n=>n+1)
  }

  async function run(action:'check'|'download'|Command) {
    if (!view || busy || owner.current || document.hidden || memory.interrupted) return
    const write=typeof action!=='string' ? action : undefined
    if (!active(view.expiresAt) || (write && !mayWrite(write.action,grants))) return lost()
    const controller=new AbortController()
    owner.current=controller
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
    const operationId=crypto.randomUUID()
    if (write) memory.interrupted={eventId:scope.eventId,action:write.action,operationId}
    setBusy(true); fail(''); tell('')
    try {
      const result=await ledger(client,scope,signal,write?{command:write,version:view.version,operationId}:undefined)
      if (signal.aborted || document.hidden) return
      if (write) {
        memory.interrupted=undefined
        tell(tr(actions[write.action])+' · '+tr('已記錄'))
      } else if (result.version!==view.version) {
        review(false); tell(tr('名單或帳目已更新，請重新核對。'))
      } else if (action==='download') {
        if (!grants.export || result.canExport!==true) return lost()
        downloadLedger(result)
        tell(tr('已下載不含姓名的對帳明細。'))
      } else {
        review(!result.blockers.length)
        tell(tr(result.blockers.length?'尚有例外，請先處理。':'試算完成，尚未發布。'))
      }
      setView(result)
      if (write) review(false)
    } catch (reason) {
      if (controller.signal.aborted || document.hidden) return
      const status=registrationFailureStatus(reason)
      if (write && [400,401,403,404,409,410,422].includes(status)) memory.interrupted=undefined
      if (status===422 && reason instanceof Error && 'code' in reason && reason.code==='invalid_settlement') {
        throw Error(reason.message)
      }
      setView(undefined); review(false)
      fail(status===409?'名單或帳目已變更，請重新查詢後核對。':
        [401,403,404,410].includes(status)?'目前沒有本場費用權限。':
        write?'未能確認登記結果，請重查原帳，勿重複登記。':'無法核對最新費用，請重新查詢。')
    } finally {
      if (owner.current===controller) {owner.current=null; setBusy(false)}
    }
  }

  return <AdminEditorPageLayout className="annual-fees" title={scope.title+' · '+tr('費用')}
    beforeTitle={<Button variant="ghost" aria-label={tr('返回年會費用')} onPress={back} isDisabled={busy}><ArrowLeft size={19}/></Button>}
    description={tr('新台幣整元')+' · '+tr('費用保存至')+' '+taipei(scope.expiresAt,tr.locale)}
    actions={<>
      {view && grants.export && view.canExport===true && !memory.interrupted &&
        <Button variant="secondary" isDisabled={busy} onPress={()=>void run('download')}>{tr('下載對帳')}</Button>}
      <Button variant="secondary" isDisabled={busy} onPress={reload}>{tr('重新查詢')}</Button>
    </>}>
    {error?<p role="alert">{tr(error)}</p>:!view?<p role="status">{tr('正在核對最新費用…')}</p>:<>
      {message&&<p role="status" className="fee-message">{message}</p>}
      {pending && !busy && <AdminSectionCard title={tr('上次操作待核對')}>
        <p role="alert">{tr(actions[pending.action])} · {tr(view.operationIds.includes(pending.operationId)?
          '查到這筆操作，請核對明細，勿重複登記。':'尚未查到這筆操作，請核對原始憑證及帳目。')}</p>
        <code>{pending.operationId}</code>
        <Button onPress={()=>{memory.interrupted=undefined;tell(tr('已核對上次操作。'))}}>{tr('已核對紀錄')}</Button>
      </AdminSectionCard>}
      {memory.interrupted && !pending && <p role="alert">{tr('請先返回原場次核對上次操作。')}</p>}
      <FeePanel key={[view.status,!!names,!!view.blockers.length].join('/')} view={view} names={names} grants={grants} busy={busy}
        blocked={!!memory.interrupted && !busy} reviewed={reviewed}
        check={()=>void run('check')} post={command=>run(command)}/>
    </>}
  </AdminEditorPageLayout>
}
