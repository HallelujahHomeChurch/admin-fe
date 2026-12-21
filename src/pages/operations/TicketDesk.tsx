import { draftBasis, restoredFields, useTicketDraft, type DraftFields, type TicketDraft } from './ticket-draft'
import { TicketReport } from './TicketReport'
import { legs } from './fees/ledger'
import { downloadTickets, states, ticketProgress, type Passenger } from './ticket-tools'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useAuth } from '../../auth/auth-context'
import { useDeskAccess } from './useOfficeAccess'
import { useSettingsRequest } from './settings-busy'
import { registrationFailureStatus, registrationId } from './registration-receipts'
import { affiliation, minor, useAffiliation } from './Affiliation'
import { TicketPurchase, type Purchase } from './TicketPurchase'
import type { AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'
import './annual-office.css'

type Note={id:string;code:string;text:string;audience:'admin'|'ticket';author:string;at:string;corrects?:string}
type Result={
  ticketRevision?:string;eventId:string;eventVersion:string;until:string;batchId:string;rows:Passenger[]
  nextRef?:string;nextOrder?:string;notes?:Note[];operators?:{id:string;name:string}[];flight?:Record<string,string>;completed?:boolean
  purchases?:Purchase[];selectedPurchases?:Purchase[];details?:string[][]
}
type ViewPosition={term:string;sort:string;scope:string;family:string;home:string;anchor?:string;index?:number}
type Action='list'|'claim'|'issue'|'detail'|'transfer'|'flight'|'addOperator'|'removeOperator'|'note'|'charges'|'charge'|'amend'|'reconcile'|'status'
type Command={action:Action;completeBooking?:boolean;codes?:string[];operationId?:string;accountId?:string;flight?:Record<string,string>;purchase?:Purchase;text?:string;audience?:string;corrects?:string}
type Props={onChange?:()=>void;api:WindowProps['api'];event:AnnualEvent;back:()=>void;allowExport?:boolean;focusCode?:string;person?:string}
const flightFields={outRoute:'去程航線',outDate:'去程日期',outTime:'去程時間',outFlight:'去程航班',backRoute:'回程航線',backDate:'回程日期',backTime:'回程時間',backFlight:'回程航班'}
const columns=['報名編號','姓名','護照英文姓','護照英文名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email','進度']
function issued(row:Passenger){
  return row.state==='issued'||row.state==='blocked'&&row.bookingState==='issued'
}
const canRecord=(r:Passenger)=>r.state==='assigned'||issued(r)
const reads=new Set<Action>(['list','detail','charges','reconcile','status'])
// Persist only an opaque operation ID. A hidden tab discards all desk data.
function savedOperation(key:string){
  try{
    const id=sessionStorage.getItem(key)
    return id&&registrationId(id)?id:undefined
  }catch{return undefined}
}
export function TicketDesk(props:Props){
  const {profile}=useAuth()
  const {eventId,eventVersion}=props.event
  const scope=JSON.stringify(['hhc:ticket-operation',profile?.id,eventId,eventVersion])
  return <ScopedDesk key={scope} {...props} scope={scope}/>
}
function ScopedDesk({onChange,api,event,back,person,focusCode,allowExport,scope}:Props&{scope:string}){
  const tr=useStaffCopy()
  const {api:account}=useAuth()
  const [desk,load]=useState<Result & {initialEdit?:Purchase|null;restore?:DraftFields;start?:string}>()
  const [message,tell]=useState('')
  const [busy,working]=useState(false)
  useSettingsRequest(busy)
  const [selectedCodes,setCodes]=useState<string[]>([])
  const [reconciled,reconcile]=useState(false)
  const [sequence,refresh]=useState(0)
  const [pending,track]=useState(()=>savedOperation(scope))
  const [checked,review]=useState(false)
  function clearOperation(id?:string){
    if(id&&savedOperation(scope)===id)sessionStorage.removeItem(scope)
    track(savedOperation(scope));review(false)
  }
  const active=useRef<AbortController|null>(null)
  const {eventId,eventVersion,authorityId,assignmentId}=event
  const drafts=useTicketDraft()
  const draftKey=JSON.stringify([scope,authorityId,assignmentId,!!event.globalAdmin,!!event.eventAdmin])
  const [resume,offer]=useState(()=>{
    const saved=drafts?.read(draftKey)
    if(person||!saved||focusCode&&!saved.codes.includes(focusCode))return
    return saved
  })
  const [position,remember]=useState<ViewPosition>()
  const manager=!!(event.globalAdmin||event.eventAdmin)
  const access=useDeskAccess(api,event,hidden=>{if(!hidden)drafts?.clear();active.current?.abort();remember(undefined);load(undefined);if(!hidden||!drafts)back()})
  useEffect(()=>()=>active.current?.abort(),[])
  useEffect(()=>{
    if(!desk)return
    const timer=setTimeout(()=>{remember(undefined);load(undefined);tell('查閱期限已到，請重新查詢。')},Date.parse(desk.until)-Date.now())
    return ()=>clearTimeout(timer)
  },[desk])
  const openFocused=useEffectEvent(()=>{if(focusCode&&!pending&&!resume)void run({action:'list'},undefined,undefined,true)})
  useEffect(()=>{
    if(!focusCode)return
    const timer=setTimeout(openFocused,0)
    return ()=>clearTimeout(timer)
  },[focusCode])
  useEffect(()=>{
    if(!resume)return
    const t=setTimeout(()=>offer(undefined),Math.max(0,resume.until-Date.now()))
    return ()=>clearTimeout(t)
  },[resume])
  async function run(command:Command,shortcut?:Purchase|null,restore?:TicketDraft,focused=false,rejected?:TicketDraft){
    if(document.hidden||active.current||!authorityId||event.paused||!api.officeView)return
    if(restore&&drafts?.read(draftKey)!==restore){offer(undefined);tell('草稿已失效，請重新查詢。');return}
    const needsRevision=['transfer','addOperator','removeOperator','flight','charge'].includes(command.action)
    const ticketRevision=needsRevision?desk?.ticketRevision:undefined
    if(needsRevision&&!registrationId(ticketRevision)){
      load(undefined);tell('票務版本已失效，請重新查詢。');return
    }
    const issuer=account&&'registrationOffice' in account&&account.registrationOffice
    if(!issuer){tell('無法取得票務授權。');return}
    const controller=new AbortController()
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])
    active.current=controller
    const {action}=command
    const write=!reads.has(action)
    const operationId=write?crypto.randomUUID():command.operationId
    const binding={eventId,eventVersion,authorityId,assignmentId}
    let sent=false
    tell('');working(true);review(false)
    try{
      const proofId=await issuer.challenge({...binding,action:'tickets'},signal)
      signal.throwIfAborted()
      if(!registrationId(proofId)||document.hidden)throw Error()
      const body={...binding,proofId,view:'tickets' as const,ticketDesk:{...command,operationId,ticketRevision,batchId:write?desk?.batchId:undefined}}
      if(write&&operationId){
        const prior=savedOperation(scope)
        if(prior){track(prior);load(undefined);tell('請先查詢原操作。');return}
        sessionStorage.setItem(scope,operationId)
        track(operationId)
      }
      if(write)onChange?.()
      sent=true
      const next=await api.officeView(body,signal) as unknown as Result
      signal.throwIfAborted()
      if(document.hidden||next.eventId!==eventId||next.eventVersion!==eventVersion||!(Date.parse(next.until)>Date.now())||
        !Array.isArray(next.rows)||!next.rows.every(r=>r?.code&&r.name&&Object.hasOwn(states,r.state))||
        new Set(next.rows.map(r=>r.code)).size!==next.rows.length)throw Error()
      if(action==='claim'&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&r.mine&&r.state==='assigned')))throw Error()
      if((command.completeBooking||action==='issue')&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&issued(r))))throw Error()
      if(next.details?.length&&(action!=='detail'||next.details.length!==1||next.details[0].length!==columns.length||
        next.details[0][0]!==command.codes?.[0]||!next.rows.some(r=>r.code===next.details![0][0]&&r.name===next.details![0][1]&&r.mine)))throw Error()
      if(action==='status'){
        if(typeof next.completed!=='boolean')throw Error()
        if(!next.completed){review(true);tell('尚無完成紀錄，請查原單並請主管核對，勿重新送出。');return}
        clearOperation(operationId);tell('原操作已完成，請重新查詢。');return
      }
      if(write)clearOperation(operationId)
      if(write&&resume&&command.codes?.some(code=>resume.codes.includes(code))&&['charge','amend','issue','claim'].includes(action)){
        drafts?.clear();offer(undefined)
      }
      reconcile(action==='reconcile')
      // Open a shortcut only after an authorized, fresh whole-order lookup.
      let target:Purchase|null|undefined
      if(action==='charges'&&shortcut!==undefined){
        const eligible=command.codes?.every(c=>next.rows.some(r=>r.code===c&&canRecord(r)))
        if(eligible&&next.selectedPurchases&&next.purchases){
          if(shortcut===null){
            if(!next.selectedPurchases.length&&!next.purchases.some(p=>p.lines.some(l=>command.codes?.includes(l.code))))target=null
          }else{
            target=next.selectedPurchases.find(p=>p.ref===shortcut.ref&&p.revision===shortcut.revision&&p.lines.every(l=>command.codes?.includes(l.code)))
          }
        }
        if(target===undefined)tell('交易或乘客資料已變更，請重新核對。')
      }
      let restored:DraftFields|undefined
      if(restore){
        remember(undefined)
        const unchanged=drafts?.read(draftKey)===restore&&restore.basis===draftBasis(restore.codes,next)
        if(drafts?.read(draftKey)===restore)drafts.clear()
        offer(undefined)
        const original=restore.editing?next.selectedPurchases?.find(p=>p.ref===restore.editing):null
        if(unchanged&&original!==undefined){
          target=original;restored=restoredFields(restore,next)
          tell('已恢復草稿，請核對後送出。')
        }else tell('交易或乘客資料已變更，請重新核對。')
      }
      const start=focused&&focusCode&&next.rows.some(r=>r.code===focusCode&&r.state==='ready')?focusCode:undefined
      setCodes(start?[start]:action==='charges'&&(!restore||restored)?command.codes??[]:[])
      refresh(n=>n+1);load({...next,initialEdit:target,restore:restored,start})
      if(write)tell(action==='claim'?'已開始訂票':command.completeBooking?'已登記購票，訂票完成':'已儲存')
    }catch(reason){
      if(controller.signal.aborted)return
      remember(undefined);load(undefined)
      const status=registrationFailureStatus(reason)
      if(sent&&status===409&&rejected&&drafts&&draftKey===rejected.scope&&rejected.until>Date.now()){
        drafts.save(rejected)
        offer(rejected)
      }
      if(status===401||status===403||restore&&[400,404,409,410,422].includes(status)){
        drafts?.clear();offer(undefined)
      }
      if(write&&sent&&[400,401,403,404,409,410,422].includes(status))clearOperation(operationId)
      if(status===401||status===403){tell('權限或承辦人已變更，請重新查詢。');return}
      if([400,404,409,410,422].includes(status)){
        tell(action==='charge'?'未登記。請查原交易與航段、確認分攤和付款人，已入帳請查詢原交易並更新票號。':'資料或進度已變更，請核對最新版後再操作。')
        return
      }
      if(write&&!sent&&signal.aborted===false&&reason instanceof DOMException&&['QuotaExceededError','SecurityError'].includes(reason.name)){
        tell('無法保存操作編號，未送出。請確認瀏覽器允許工作階段儲存。');return
      }
      if(write&&sent){tell('操作結果未確認，請查詢原操作，勿重複購票或記帳。')}
      else tell('查詢失敗，請確認場次、權限及資料版本後再試。')
    }finally{
      active.current=null;working(false)
    }
  }
  const resumeActions=resume&&!pending&&!event.paused&&<div className="ticket-resume">
      <Button isDisabled={busy} onPress={()=>run({action:'charges',codes:resume.codes},undefined,resume)}>{tr('繼續未完成的登記')}</Button>
      <Button variant="ghost" isDisabled={busy} onPress={()=>{drafts?.clear();offer(undefined)}}>{tr('捨棄草稿')}</Button>
    </div>
  return <section className="annual-desk ticket-desk sentry-block" data-sentry-block="">
    <div className="ticket-tools">
      <Button variant="ghost" onPress={back} isDisabled={busy}>{tr(person?'關閉備註':'返回')}</Button>
      {event.paused?<p>{tr('本場已暫停。')}</p>:pending?
        <Button isDisabled={busy} onPress={()=>run({action:'status',operationId:pending})}>{tr('查詢原操作')}</Button>:
        <Button variant={desk||resume?'secondary':'primary'} isDisabled={busy} onPress={()=>run({action:'list'})}>{tr(desk?'重新查詢':person?'查詢備註':'查詢代訂清單')}</Button>}
      {desk&&<Button variant="ghost" isDisabled={busy} onPress={()=>{remember(undefined);load(undefined)}}>{tr('隱藏資料')}</Button>}
    </div>
    {!desk&&resumeActions}
    {busy&&<p role="status">{tr('核對權限與資料中…')}</p>}
    {message&&<p role="status">{tr(message)}</p>}
    {!busy&&pending&&<p>{tr('待核對操作')} <code>{pending}</code>
      {checked&&<Button variant="secondary" onPress={()=>{clearOperation(pending);tell('已清除提示，請重新查詢原單。')}}>{tr('已與主管核對原單，清除提示')}</Button>}
    </p>}
    {desk&&<fieldset disabled={busy} className="ticket-work">
      <Queue resumeActions={resumeActions} start={desk.start} position={position} remember={remember} restore={desk.restore} operationScope={scope} draftKey={draftKey} focusCode={focusCode} initialEdit={desk.initialEdit} reconciled={reconciled} selectedCodes={selectedCodes} key={sequence} desk={desk} manager={manager} person={person} run={(c,shortcut,rejected)=>run(c,shortcut,undefined,false,rejected)} verify={access.verify} allowExport={manager&&allowExport}/>
    </fieldset>}
  </section>
}

type QueueProps={resumeActions?:React.ReactNode;operationScope:string;start?:string;position?:ViewPosition;remember:(p:ViewPosition)=>void;restore?:DraftFields;draftKey:string;initialEdit?:Purchase|null;reconciled:boolean;selectedCodes:string[];desk:Result;focusCode?:string;person?:string;manager:boolean;allowExport?:boolean;run:(c:Command,shortcut?:Purchase|null,rejected?:TicketDraft)=>void;verify:(f:()=>void)=>void}
function Queue({resumeActions,operationScope,start,position,remember,restore,draftKey,focusCode,initialEdit,desk,reconciled,selectedCodes,person,manager,run:request,verify,allowExport}:QueueProps){
  const tr=useStaffCopy()
  const drafts=useTicketDraft()
  const grid=useRef<HTMLDivElement>(null)
  const [scope,filter]=useState(position?.scope??'全部')
  const [sort,order]=useState(position?.sort??'編號')
  const [term,search]=useState(position?.term??focusCode??'')
  const [codes,select]=useState<string[]>(selectedCodes)
  const [note,setNote]=useState(person)
  const [confirm,ask]=useState<Command|undefined>(start?{action:'claim',codes:[start]}:undefined)
  const [restored,resetDraft]=useState(restore)
  const [editing,edit]=useState<Purchase|null|undefined>(initialEdit)
  function reset(){select([]);setNote(undefined);edit(undefined);ask(undefined)}
  const org=useAffiliation(desk.rows.flatMap(r=>r.groups??[]),verify,reset,position)
  const filters:Record<string,(r:Passenger)=>boolean>={
    '全部':()=>true,'待訂票':r=>r.state==='ready','訂票中':r=>r.state==='assigned','已扣款待出票':r=>!!r.paid&&r.state==='assigned',
    '已出票':issued,'需處理':r=>r.state==='blocked'
  }
  const values=(r:Passenger)=>sort==='姓名'?r.name:sort==='家族／家園'?affiliation(r.groups):r.code
  const query=term.trim().toLowerCase()
  const passenger=desk.rows.find(r=>r.code===note)
  const canCorrect=manager||passenger?.mine
  const purchases=desk.purchases
  const authorized=desk.selectedPurchases?.filter(p=>p.lines.every(l=>selectedCodes.includes(l.code)))
  const checked=authorized&&selectedCodes.length>0&&selectedCodes.length===codes.length&&codes.every(c=>selectedCodes.includes(c))
  const byCode=new Map<string,{purchase:Purchase;line:Purchase['lines'][number]}[]>()
  for(const purchase of purchases??[])for(const line of purchase.lines){
    const list=byCode.get(line.code)??[]
    list.push({purchase,line})
    byCode.set(line.code,list)
  }
  const results=desk.rows.filter(r=>filters[scope](r)&&org.matches(r.groups)&&
    [r.name,r.code,r.handler,affiliation(r.groups),r.englishName,
      ...(byCode.get(r.code)??[]).flatMap(({purchase:p,line:l})=>[p.ref,p.platformOrder,l.ticketNumber,l.bookingCode||p.bookingCode]),...(desk.notes??[]).filter(n=>n.code===r.code&&(manager||n.audience==='ticket')).map(n=>n.text)]
    .some(v=>v?.toLowerCase().includes(query))).sort((a,b)=>values(a).localeCompare(values(b),'zh-TW')||a.code.localeCompare(b.code))
  const selected=results.filter(r=>codes.includes(r.code))
  const canRecordSelection=selected.length===codes.length&&selected.length>0&&selected.every(r=>canRecord(r)&&(!r.paid||byCode.has(r.code)))
  const notes=(desk.notes??[]).filter(n=>n.code===note&&(manager||n.audience==='ticket'))
  function run(command:Command,shortcut?:Purchase|null,rejected?:TicketDraft){
    const anchor=command.codes?.[0]??codes[0]??position?.anchor
    remember({term,sort,scope,family:org.family,home:org.home,anchor,index:results.findIndex(r=>r.code===anchor)})
    request(command,shortcut,rejected)
  }
  useLayoutEffect(()=>{
    if(!grid.current||!position?.anchor)return
    const nodes=Array.from(grid.current.querySelectorAll<HTMLElement>('[data-passenger]'))
    const row=nodes.find(el=>el.dataset.passenger===position.anchor)??nodes[Math.min(nodes.length-1,Math.max(0,position.index??0))]
    row?.focus({preventScroll:true})
    row?.scrollIntoView?.({block:'nearest'})
  },[position,editing,confirm,note])
  const submit=(command:Command)=>{ask(undefined);run(command)}
  const formStart=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    if(editing!==undefined||confirm||note||desk.details?.length)formStart.current?.focus()
  },[editing,confirm,note,desk.details])
  if(purchases&&allowExport&&reconciled)return <TicketReport rows={desk.rows} purchases={purchases}
    back={()=>submit({action:'list'})} download={()=>verify(()=>downloadTickets(purchases,desk.rows,desk.until))}/>
  if(confirm)return <div className="ticket-confirm">
    <h3 tabIndex={-1} ref={formStart}>{tr(({claim:'核對訂票乘客',issue:'完成訂票',transfer:'確認轉派',addOperator:'確認新增票務同工',removeOperator:'確認撤銷票務同工'} as Partial<Record<Action,string>>)[confirm.action]??'確認操作')}</h3>
    {selected.map(r=><p key={r.code}>{r.code} · {r.name} · {ticketProgress(r,tr)}</p>)}
    {confirm.accountId&&<p>{desk.operators?.find(o=>o.id===confirm.accountId)?.name} · {confirm.accountId}</p>}
    <div className="ticket-footer"><Button variant="secondary" onPress={()=>ask(undefined)}>{tr('返回核對')}</Button>
    <Button onPress={()=>submit(confirm)}>{tr(confirm.action==='claim'?'確認開始訂票':confirm.action==='issue'?'完成訂票':'確認送出')}</Button></div>
  </div>
  if(note)return <div>
    <h3 tabIndex={-1} ref={formStart}>{tr('同工備註')} · {passenger?.name} {note}</h3>
    {!person&&<Button variant="secondary" onPress={()=>setNote(undefined)}>{tr('返回清單')}</Button>}
    {notes.length>0&&<small>{tr('最新備註')} · {notes[0].text}</small>}
    {notes.map(n=><p key={n.id}>{tr(n.audience==='ticket'?'票務':'行政')} · {n.author} · {n.at} {n.corrects&&tr('訂正')}<br/>{n.text}</p>)}
    {(manager||passenger)&&<form autoComplete="off" onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      const corrects=String(data.get('corrects')||'')||undefined
      submit({action:'note',codes:[note],text:String(data.get('text')).trim(),corrects,
        audience:notes.find(n=>n.id===corrects)?.audience??(manager?String(data.get('audience')):'ticket')})
    }}>
      <p>{tr('請勿填寫護照號碼或卡號。')}{canCorrect&&tr('訂正保留原文與原權限。')}</p>
      <div className="annual-query">
        {manager&&<select aria-label={tr('備註範圍')} name="audience"><option value="admin">{tr('行政')}</option><option value="ticket">{tr('票務')}</option></select>}
        {canCorrect&&<select name="corrects" aria-label={tr('訂正紀錄')}><option value="">{tr('新增備註')}</option>{notes.map(n=><option value={n.id} key={n.id}>{tr('訂正')} · {n.author} · {n.at}</option>)}</select>}
        <input aria-label={tr('備註內容')} required maxLength={500} name="text"/>
        <Button type="submit">{tr('儲存備註')}</Button>
      </div>
    </form>}
  </div>
  function snapshot(fields:DraftFields):TicketDraft|undefined{
    const basis=draftBasis(codes,desk)
    if(!basis||!drafts||savedOperation(operationScope))return
    return {scope:draftKey,codes,basis,autoRef:fields.values.ref===desk.nextRef,
      autoOrder:fields.values.order===desk.nextOrder,until:Date.parse(desk.until),fields,editing:editing?.ref}
  }
  if(editing!==undefined)return <>
    <TicketPurchase restore={restored} stash={fields=>{
      const draft=snapshot(fields)
      if(draft)drafts?.save(draft)
    }} headingRef={formStart} cancel={()=>{resetDraft(undefined);edit(undefined)}} manager={manager} history={authorized} nextOrder={desk.nextOrder} nextRef={desk.nextRef} names={new Map(desk.rows.map(r=>[r.code,r.name]))} existing={editing??undefined} codes={codes} save={(purchase,fields)=>run({
      action:editing?'amend':'charge',completeBooking:editing?undefined:true,purchase,codes:editing?
        [...new Set(authorized?.filter(p=>p.order===editing.order).flatMap(p=>p.lines.map(l=>l.code)))]:codes
    },undefined,snapshot(fields))}/>
  </>
  if(desk.details?.length)return <section className="ticket-detail">
    <h3 tabIndex={-1} ref={formStart}>{tr('乘客資料')}</h3>
    {desk.details?.map(row=><dl key={row[0]}>{row.map((v,i)=><div key={i}><dt>{tr(columns[i])}</dt><dd>{i===12&&v==='已交辦'?tr('訂票中'):v}</dd></div>)}</dl>)}
    <Button variant="secondary" onPress={()=>submit({action:'list'})}>{tr('返回清單')}</Button>
  </section>
  return <>
    {resumeActions}
    {desk.flight&&<div className="ticket-flight">{['out','back'].map(leg=><span key={leg}>
      {['Route','Date','Time','Flight'].map(k=>desk.flight?.[leg+k]).join(' · ')}
    </span>)}</div>}
    {manager&&<details className="ticket-setup">
      <summary>{tr('票務同工與共用航班')}</summary>
      {desk.operators?.map(o=><div className="ticket-operator" key={o.id}><details><summary>{o.name}</summary><small>{o.id}</small></details>
        <Button onPress={()=>ask({action:'removeOperator',accountId:o.id})}>{tr('撤銷')}</Button>
      </div>)}
      <form className="annual-query" onSubmit={e=>{
        e.preventDefault()
        const accountId=String(new FormData(e.currentTarget).get('accountId')).trim()
        if(registrationId(accountId))ask({action:'addOperator',accountId})
      }}>
        <label>{tr('票務同工帳號 UUID')}<input required name="accountId" pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"/></label>
        <button className="annual-action">{tr('新增票務同工')}</button>
      </form>
      <form className="annual-query" onSubmit={e=>{
        e.preventDefault()
        const data=new FormData(e.currentTarget)
        submit({action:'flight',flight:Object.fromEntries(Object.keys(flightFields).map(k=>[k,String(data.get(k)).trim()]))})
      }}>
        {Object.entries(flightFields).map(([key,label])=><label key={key}>{tr(label)}
          <input name={key} defaultValue={desk.flight?.[key]} required maxLength={80} type={key.endsWith('Date')?'date':key.endsWith('Time')?'time':'text'}/>
        </label>)}
        <button className="annual-action">{tr('儲存共用航班')}</button>
      </form>
      <small>{tr('航班異動僅適用於新訂單。')}</small>
    </details>}
    <div className="annual-query">
      <input type="search" aria-label={tr('搜尋代訂')} placeholder={tr('姓名、票號、訂單或備註')} autoComplete="off" value={term} onChange={e=>{search(e.target.value);reset()}}/>
      {org.fields}
      <select aria-label={tr('代訂排序')} value={sort} onChange={e=>order(e.target.value)}>
        {['編號','姓名','家族／家園'].map(k=><option key={k} value={k}>{tr(k)}</option>)}
      </select>
    </div>
    <div className="ticket-bar"><div className="annual-shortcuts">{Object.keys(filters).filter(k=>k!=='已扣款待出票'||scope===k||desk.rows.some(filters[k])).map(k=>
      <button key={k} aria-pressed={scope===k} onClick={()=>{filter(k);reset()}}>{tr(k)} <b>{desk.rows.filter(filters[k]).length}</b></button>)}</div>
    {results.length!==desk.rows.length&&<p className="annual-hint">{tr('符合 {0} 人',results.length)}</p>}
    {allowExport&&<Button variant="secondary" onPress={()=>submit({action:'reconcile'})}>{tr('票務對帳')}</Button>}
    </div>
    {checked&&!authorized.length&&codes.some(c=>byCode.has(c))&&<p>{tr('查無可更新交易，請先核對同單乘客是否全部選取。')}</p>}
    <div className="ticket-grid" ref={grid}>
    <div className="annual-line annual-head">{['姓名／編號','家族／家園','目前進度','承辦人','操作'].map(k=><span key={k}>{tr(k)}</span>)}</div>
    {results.map(r=><div className="annual-line" tabIndex={-1} data-passenger={r.code} key={r.code}>
      <label><input type="checkbox" checked={codes.includes(r.code)} disabled={(!manager&&!canRecord(r)&&r.state!=='ready')||(codes.length>=100&&!codes.includes(r.code))}
        onChange={e=>select(e.target.checked?[...codes,r.code]:codes.filter(c=>c!==r.code))}/> {r.name} <small>{r.code} {minor(r.age)}</small>
        {r.englishName&&<small>{r.englishName}</small>}</label>
      <span>{affiliation(r.groups)||tr('無組織資料')}</span>
      <div><span>{r.state==='assigned'&&r.paid&&byCode.has(r.code)?tr('已登記，待完成'):ticketProgress(r,tr)}</span>
        {byCode.get(r.code)?.map(({purchase:p,line:l},i)=><details className="ticket-transaction" key={p.ref+'-'+i}>
          <summary>{tr(legs[l.leg])} · NT$ {l.amount.toLocaleString('zh-TW')}</summary>
          <small>{tr('購票日期')} {p.purchaseDate||p.date}</small>
          <small>{tr('訂單編號')} {p.platformOrder||'—'}</small>
          <small>{tr('電子機票票號')} <span>{l.ticketNumber||'—'}</span></small>
          <small>{tr('訂位代號')} {l.bookingCode||p.bookingCode||'—'}</small>
          <small>{tr('交易碼')} {p.ref} · {p.order}</small>
          <small>{tr('付款人')} {p.payer==='office'?tr('辦公室'):p.payer}</small>
        </details>)}
        {r.paid&&!byCode.has(r.code)&&<small>{tr('已扣款，請管理員核對')}</small>}
        {r.state==='blocked'&&r.changed&&<small>{tr(manager?'請回名單核對最新資料後再開始訂票。':'請管理員核對最新資料後再開始訂票。')}</small>}</div>
      <span>{r.handler||(r.mine?tr('本人承辦'):'—')}
        <small>{desk.notes?.find(n=>n.code===r.code&&(manager||n.audience==='ticket'))?.text.slice(0,40)}</small></span>
      <div className="ticket-actions">
        {!codes.length&&r.state==='ready'&&<Button variant="secondary" onPress={()=>{select([r.code]);ask({action:'claim',codes:[r.code]})}}>{tr('開始訂票')}</Button>}
        {!codes.length&&canRecord(r)&&!r.paid&&!byCode.has(r.code)&&<Button variant="primary" onPress={()=>run({action:'charges',codes:[r.code]},null)}>{tr('登記購票')}</Button>}
        {!codes.length&&r.state==='assigned'&&r.paid&&byCode.has(r.code)&&(manager||r.mine)&&
          <Button onPress={()=>{select([r.code]);ask({action:'issue',codes:[r.code]})}}>{tr('完成訂票')}</Button>}
        {canRecord(r)&&(!codes.length||checked)&&byCode.get(r.code)?.map(({purchase:p,line:l},i)=><div key={p.ref+'-'+i}>
        {!codes.length&&canRecord(r)&&<Button variant="secondary" onPress={()=>{
          const group=purchases?.filter(item=>item.order===p.order)??[p]
          run({action:'charges',codes:[...new Set(group.flatMap(item=>item.lines.map(line=>line.code)))]},p)
        }}>{tr('更新票號')}{(byCode.get(r.code)?.length??0)>1&&' · '+tr(legs[l.leg])}</Button>}
        {checked&&authorized.some(a=>a.ref===p.ref&&a.revision===p.revision)&&
          <Button variant="secondary" size="sm" onPress={()=>edit(authorized.find(a=>a.ref===p.ref))}>{tr('編輯紀錄')}</Button>}
        </div>)}
        {!codes.length&&(r.mine&&r.state==='assigned'?<details>
          <summary>{tr('更多操作')}</summary>
          <Button variant="ghost" onPress={()=>submit({action:'detail',codes:[r.code]})}>{tr('查閱乘客資料')}</Button>
          <Button variant="ghost" onPress={()=>setNote(r.code)}>{tr('同工備註')}</Button>
        </details>:
          <Button variant="ghost" onPress={()=>setNote(r.code)}>{tr('同工備註')}</Button>)}
      </div>
    </div>)}
    </div>
    {!results.length&&<p role="status">{tr("目前沒有符合的人員。")}</p>}
    {selected.length>0&&<div className="ticket-batch">
      <strong>{tr('已選 {0} 人',selected.length)}</strong>
      <Button variant="ghost" onPress={reset}>{tr('取消選取')}</Button>
      {selected.length===codes.length&&selected.every(r=>r.state==='ready')&&<Button onPress={()=>ask({action:'claim',codes})}>{tr('開始訂票')}</Button>}
      {canRecordSelection&&<>
        {checked?<Button onPress={()=>edit(null)}>{tr('登記購票')}</Button>:
          <Button onPress={()=>submit({action:'charges',codes})}>{tr('查詢原交易')}</Button>}
      </>}
      {manager&&!!desk.operators?.length&&selected.length===codes.length&&selected.every(r=>r.state!=='ready')&&
        <select aria-label={tr('轉派案件')} value="" onChange={e=>ask({action:'transfer',codes,accountId:e.target.value})}>
          <option value="" disabled>{tr('轉派案件')}</option>
          {desk.operators.map(o=><option value={o.id} key={o.id}>{o.name}</option>)}
        </select>}
      {!canRecordSelection&&selected.some(r=>r.state==='ready')&&selected.some(r=>r.state!=='ready')&&<small>{tr('請分開選取待訂票與已開始訂票的乘客。')}</small>}
    </div>}
  </>
}
