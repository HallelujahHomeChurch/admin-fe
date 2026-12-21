import { downloadTickets } from './ticket-tools'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useAuth } from '../../auth/auth-context'
import { useDeskAccess } from './useOfficeAccess'
import { useSettingsRequest } from './settings-busy'
import { registrationFailureStatus, registrationId } from './registration-receipts'
import { affiliation, minor, useAffiliation, type Group } from './Affiliation'
import { TicketPurchase, type Purchase } from './TicketPurchase'
import type { AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'
import './annual-office.css'

const states={ready:'待認領',assigned:'已交辦',issued:'已出票',blocked:'需處理'}
type Passenger={code:string;name:string;groups?:Group[];age?:number;state:keyof typeof states;mine:boolean;handler?:string;paid?:boolean}
type Note={id:string;code:string;text:string;audience:'admin'|'ticket';author:string;at:string;corrects?:string}
type Result={
  eventId:string;eventVersion:string;until:string;batchId:string;rows:Passenger[]
  nextRef?:string;nextOrder?:string;notes?:Note[];operators?:{id:string;name:string}[];flight?:Record<string,string>;completed?:boolean
  purchases?:Purchase[];details?:string[][]
}
type Action='list'|'claim'|'detail'|'issue'|'transfer'|'flight'|'addOperator'|'removeOperator'|'note'|'charges'|'charge'|'amend'|'reconcile'|'status'
type Command={action:Action;codes?:string[];operationId?:string;accountId?:string;flight?:Record<string,string>;purchase?:Purchase;text?:string;audience?:string;corrects?:string}
type Props={api:WindowProps['api'];event:AnnualEvent;back:()=>void;allowExport?:boolean;person?:string}
const flightFields={outRoute:'去程航線',outDate:'去程日期',outTime:'去程時間',outFlight:'去程航班',backRoute:'回程航線',backDate:'回程日期',backTime:'回程時間',backFlight:'回程航班'}
const columns=['報名編號','姓名','護照英文姓','護照英文名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email','進度']
const reads=new Set<Action>(['list','detail','charges','reconcile','status'])
export function TicketDesk({api,event,back,person,allowExport}:Props){
  const tr=useStaffCopy()
  const {api:account}=useAuth()
  const [desk,load]=useState<Result>()
  const [message,tell]=useState('')
  const [busy,working]=useState(false)
  useSettingsRequest(busy)
  const [selectedCodes,setCodes]=useState<string[]>([])
  const [sequence,refresh]=useState(0)
  const [pending,track]=useState<string>()
  const active=useRef<AbortController|null>(null)
  const {eventId,eventVersion,authorityId,assignmentId}=event
  const manager=!!(event.globalAdmin||event.eventAdmin)
  const access=useDeskAccess(api,event,()=>{active.current?.abort();load(undefined);back()})
  useEffect(()=>()=>active.current?.abort(),[])
  useEffect(()=>{
    if(!desk)return
    const timer=setTimeout(()=>{load(undefined);tell('查閱期限已到，請重新查詢。')},Date.parse(desk.until)-Date.now())
    return ()=>clearTimeout(timer)
  },[desk])
  async function run(command:Command){
    if(document.hidden||active.current||!authorityId||event.paused||!api.officeView)return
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
    tell('');working(true)
    try{
      const proofId=await issuer.challenge({...binding,action:'tickets'},signal)
      signal.throwIfAborted()
      if(!registrationId(proofId)||document.hidden)throw Error()
      const body={...binding,proofId,view:'tickets' as const,ticketDesk:{...command,operationId,batchId:write?desk?.batchId:undefined}}
      sent=true
      const next=await api.officeView(body,signal) as unknown as Result
      signal.throwIfAborted()
      if(document.hidden||next.eventId!==eventId||next.eventVersion!==eventVersion||!(Date.parse(next.until)>Date.now())||
        !Array.isArray(next.rows)||!next.rows.every(r=>r?.code&&r.name&&Object.hasOwn(states,r.state))||
        new Set(next.rows.map(r=>r.code)).size!==next.rows.length)throw Error()
      if(action==='claim'&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&r.mine&&r.state==='assigned')))throw Error()
      if(action==='issue'&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&r.state==='issued')))throw Error()
      if(next.details?.length&&(action!=='detail'||next.details.length!==1||next.details[0].length!==columns.length||
        next.details[0][0]!==command.codes?.[0]||!next.rows.some(r=>r.code===next.details![0][0]&&r.name===next.details![0][1]&&r.mine)))throw Error()
      if(action==='status'){
        if(!next.completed){tell('尚無完成紀錄，請查原單並請主管核對，勿重新送出。');return}
        track(undefined);tell('原操作已完成，請重新查詢。');return
      }
      setCodes(action==='charges'?command.codes??[]:[])
      refresh(n=>n+1);load(next)
      if(write)tell(action==='claim'?'已完成正式交辦，核對最新乘客資料後才可下單。':'已儲存，請核對最新紀錄。')
    }catch(reason){
      if(controller.signal.aborted)return
      load(undefined)
      const status=registrationFailureStatus(reason)
      if(status===401||status===403){tell('權限或承辦人已變更，請重新查詢。');return}
      if([400,404,409,410,422].includes(status)){
        tell(action==='charge'?'未登記。請查原交易與航段、確認分攤和付款人，已入帳請查詢原交易並更新票號。':'資料或進度已變更，請核對最新版後再操作。')
        return
      }
      if(write&&sent){track(operationId);tell('操作結果未確認，請查詢原操作，勿重複購票或記帳。')}
      else tell('查詢失敗，請確認場次、權限及資料版本後再試。')
    }finally{
      active.current=null;working(false)
    }
  }
  return <section className="annual-desk ticket-desk sentry-block" data-sentry-block="">
    <div className="toolbar-actions">
      <Button variant="secondary" onPress={back} isDisabled={busy}>{tr(person?'關閉備註':'返回')}</Button>
      {event.paused?<p>{tr('本場已暫停。')}</p>:pending?
        <Button isDisabled={busy} onPress={()=>run({action:'status',operationId:pending})}>{tr('查詢原操作')}</Button>:
        <Button isDisabled={busy} onPress={()=>run({action:'list'})}>{tr(desk?'重新查詢':person?'查詢備註':'查詢代訂清單')}</Button>}
      {desk&&<Button isDisabled={busy} onPress={()=>load(undefined)}>{tr('隱藏資料')}</Button>}
    </div>
    {busy&&<p role="status">{tr('核對權限與資料中…')}</p>}
    {message&&<p role="status">{tr(message)} {pending&&<code>{pending}</code>}</p>}
    {desk&&<fieldset disabled={busy} className="ticket-work">
      <Queue selectedCodes={selectedCodes} key={sequence} desk={desk} manager={manager} person={person} run={run} verify={access.verify} allowExport={manager&&allowExport}/>
    </fieldset>}
  </section>
}

type QueueProps={selectedCodes:string[];desk:Result;person?:string;manager:boolean;allowExport?:boolean;run:(c:Command)=>void;verify:(f:()=>void)=>void}
function Queue({desk,selectedCodes,person,manager,run,verify,allowExport}:QueueProps){
  const tr=useStaffCopy()
  const [scope,filter]=useState('全部')
  const [sort,order]=useState('編號')
  const [term,search]=useState('')
  const [codes,select]=useState<string[]>(selectedCodes)
  const [note,setNote]=useState(person)
  const [confirm,ask]=useState<Command>()
  const [editing,edit]=useState<Purchase|null>()
  const [exporting,preview]=useState(false)
  function reset(){select([]);setNote(undefined);edit(undefined);ask(undefined)}
  const org=useAffiliation(desk.rows.flatMap(r=>r.groups??[]),verify,reset)
  const filters:Record<string,(r:Passenger)=>boolean>={
    '全部':()=>true,'待認領':r=>r.state==='ready','我的案件':r=>r.mine,'已扣款待出票':r=>!!r.paid&&r.state==='assigned',
    '已出票':r=>r.state==='issued','需處理':r=>r.state==='blocked'
  }
  const values=(r:Passenger)=>sort==='姓名'?r.name:sort==='家族／家園'?affiliation(r.groups):r.code
  const query=term.trim().toLowerCase()
  const results=desk.rows.filter(r=>filters[scope](r)&&org.matches(r.groups)&&
    [r.name,r.code,r.handler,affiliation(r.groups),...(desk.notes??[]).filter(n=>n.code===r.code&&(manager||r.mine&&n.audience==='ticket')).map(n=>n.text)]
    .some(v=>v?.toLowerCase().includes(query))).sort((a,b)=>values(a).localeCompare(values(b),'zh-TW')||a.code.localeCompare(b.code))
  const selected=results.filter(r=>codes.includes(r.code))
  const owned=selected.length>0&&selected.every(r=>(manager||r.mine)&&['assigned','issued'].includes(r.state))
  const notes=(desk.notes??[]).filter(n=>n.code===note&&(manager||n.audience==='ticket'&&desk.rows.some(r=>r.mine&&r.code===note)))
  const submit=(command:Command)=>{ask(undefined);run(command)}
  if(confirm)return <>
    <h3>{tr(({claim:'確認認領並正式交辦',issue:'已向平台核實出票',transfer:'確認轉派',addOperator:'確認新增票務同工',removeOperator:'確認撤銷票務同工'} as Partial<Record<Action,string>>)[confirm.action]??'確認操作')}</h3>
    {selected.map(r=><p key={r.code}>{r.code} · {r.name} · {tr(states[r.state])}</p>)}
    {confirm.accountId&&<p>{confirm.accountId}</p>}
    {confirm.action==='claim'&&<p>{tr('請停用舊 Excel。全員交辦成功後才能查閱乘客資料與下單。')}</p>}
    <Button onPress={()=>ask(undefined)}>{tr('返回核對')}</Button>
    <Button onPress={()=>submit(confirm)}>{tr('確認送出')}</Button>
  </>
  if(note)return <div>
    <h3>{tr('同工備註')} · {note}</h3>
    {!person&&<Button onPress={()=>setNote(undefined)}>{tr('返回清單')}</Button>}
    {notes.length>0&&<small>{tr('最新備註')} · {notes[0].text}</small>}
    {notes.map(n=><p key={n.id}>{tr(n.audience==='ticket'?'票務':'行政')} · {n.author} · {n.at} {n.corrects&&tr('訂正')}<br/>{n.text}</p>)}
    <form autoComplete="off" onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      const corrects=String(data.get('corrects')||'')||undefined
      submit({action:'note',codes:[note],text:String(data.get('text')).trim(),corrects,
        audience:notes.find(n=>n.id===corrects)?.audience??(manager?String(data.get('audience')):'ticket')})
    }}>
      <p>{tr('勿填護照、卡號或其他敏感資料。訂正保留原文與原權限。')}</p>
      <div className="annual-query">
        {manager&&<select aria-label={tr('備註範圍')} name="audience"><option value="admin">{tr('行政')}</option><option value="ticket">{tr('票務')}</option></select>}
        <select name="corrects" aria-label={tr('訂正紀錄')}><option value="">{tr('新增備註')}</option>{notes.map(n=><option value={n.id} key={n.id}>{tr('訂正')} · {n.author} · {n.at}</option>)}</select>
        <input aria-label={tr('備註內容')} required maxLength={500} name="text"/>
        <button className="annual-action">{tr('儲存備註')}</button>
      </div>
    </form>
  </div>
  if(editing!==undefined)return <>
    <Button variant="secondary" onPress={()=>edit(undefined)}>{tr('返回核對')}</Button>
    <TicketPurchase history={desk.purchases} nextOrder={desk.nextOrder} nextRef={desk.nextRef} names={new Map(desk.rows.map(r=>[r.code,r.name]))} existing={editing??undefined} codes={codes} save={purchase=>submit({
      action:editing?'amend':'charge',purchase,codes:editing?
        [...new Set(desk.purchases?.filter(p=>p.order===editing.order).flatMap(p=>p.lines.map(l=>l.code)))]:codes
    })}/>
  </>
  return <>
    {desk.flight&&<p>{Object.keys(flightFields).map(k=>desk.flight?.[k]).join(' · ')}</p>}
    {manager&&<details>
      <summary>{tr('票務同工與共用航班')}</summary>
      <p>{tr('撤銷後，未結案件請另行轉派。兼任管理員仍保有原權限。')}</p>
      {desk.operators?.map(o=><p key={o.id}>{o.name} · {o.id}
        <Button onPress={()=>ask({action:'removeOperator',accountId:o.id})}>{tr('撤銷')}</Button>
      </p>)}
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
      <small>{tr('異動不回填已登記訂單。不同航班請另記票務備註。')}</small>
    </details>}
    <div className="annual-query">
      <input type="search" aria-label={tr('搜尋代訂')} placeholder={tr('姓名、編號、組織、承辦人或備註')} autoComplete="off" value={term} onChange={e=>{search(e.target.value);reset()}}/>
      {org.fields}
      <select aria-label={tr('代訂排序')} value={sort} onChange={e=>order(e.target.value)}>
        {['編號','姓名','家族／家園'].map(k=><option key={k} value={k}>{tr(k)}</option>)}
      </select>
    </div>
    <div className="annual-shortcuts">{Object.keys(filters).map(k=>
      <button key={k} aria-pressed={scope===k} onClick={()=>{filter(k);reset()}}>{tr(k)} <b>{desk.rows.filter(filters[k]).length}</b></button>)}</div>
    <p>{tr('符合 {0} 人，已選 {1} 人',results.length,codes.length)} · {tr('歲數依去程當日計算。扣款、出票與會員繳費分開核對。')}</p>
    <div className="toolbar-actions">
      {selected.length>0&&selected.every(r=>r.state==='ready')&&<Button onPress={()=>ask({action:'claim',codes})}>{tr('認領並交辦')}</Button>}
      {owned&&<>
        <Button onPress={()=>submit({action:'charges',codes})}>{tr('查詢原交易')}</Button>
        {desk.purchases&&selectedCodes.length===codes.length&&codes.every(c=>selectedCodes.includes(c))?
          <Button onPress={()=>edit(null)}>{tr('登記購票')}</Button>:<small>{tr('登記購票前，請先查詢原交易。')}</small>}
      </>}
      {manager&&selected.length>0&&selected.every(r=>r.state!=='ready')&&desk.operators?.map(o=>
        <Button key={o.id} onPress={()=>ask({action:'transfer',codes,accountId:o.id})}>{tr('轉派給 {0}',o.name)}</Button>)}
      {allowExport&&<Button onPress={()=>submit({action:'reconcile'})}>{tr('預覽全場票務對帳')}</Button>}
    </div>
    {desk.details?.map(row=><dl key={row[0]}>{row.map((v,i)=><div key={i}><dt>{tr(columns[i])}</dt><dd>{v}</dd></div>)}</dl>)}
    {desk.purchases&&<>
      {allowExport&&<p>{tr('本次查得 {0} 筆交易、{1} 人，含付款人、訂位代號、平台訂單及票號，不含備註。',desk.purchases.length,new Set(desk.purchases.flatMap(p=>p.lines.map(l=>l.code))).size)}
        <Button onPress={()=>preview(true)}>{tr('準備下載對帳表')}</Button>
        {exporting&&<Button onPress={()=>verify(()=>downloadTickets(desk.purchases!,desk.until))}>{tr('確認下載本次結果')}</Button>}</p>}
      {!desk.purchases.length&&<p>{tr('查無可見交易，請先核對其他承辦人及原訂單。')}</p>}
      {desk.purchases.map(p=><p key={p.ref}>{[p.order,p.ref,p.purchaseDate??p.date,p.payer,p.amount,p.platformOrder,p.bookingCode].join(' · ')}
        {p.lines.map((l,i)=><span key={i}><br/>{l.code} · {l.amount} · {l.bookingCode||p.bookingCode} · {l.ticketNumber||tr('未登記票號')}</span>)}
        {p.lines.every(l=>desk.rows.some(r=>r.code===l.code&&(manager||r.mine)))&&<Button onPress={()=>edit(p)}>{tr('更新交易資料與票號')}</Button>}</p>)}
    </>}
    <div className="annual-line annual-head">{['姓名／編號','家族／家園','目前進度','承辦人','操作'].map(k=><span key={k}>{tr(k)}</span>)}</div>
    {results.map(r=><div className="annual-line" key={r.code}>
      <label><input type="checkbox" checked={codes.includes(r.code)} disabled={(!manager&&!r.mine&&r.state!=='ready')||(codes.length>=100&&!codes.includes(r.code))}
        onChange={e=>select(e.target.checked?[...codes,r.code]:codes.filter(c=>c!==r.code))}/> {r.name} <small>{r.code} {minor(r.age)}</small></label>
      <span>{affiliation(r.groups)||tr('無組織資料')}</span>
      <span>{tr(states[r.state])} {r.paid&&tr('已扣款')}</span>
      <span>{r.mine?tr('本人承辦'):r.handler||'—'}
        {(manager||r.mine)&&<small>{desk.notes?.find(n=>n.code===r.code&&(manager||n.audience==='ticket'))?.text.slice(0,40)}</small>}</span>
      <div className="ticket-actions">
        {r.mine&&r.state==='assigned'&&<>
          <Button variant="secondary" onPress={()=>submit({action:'detail',codes:[r.code]})}>{tr('查閱乘客資料')}</Button>
          <Button variant="secondary" onPress={()=>{select([r.code]);ask({action:'issue',codes:[r.code]})}}>{tr('核實出票')}</Button>
        </>}
        {(manager||r.mine)&&<Button variant="secondary" onPress={()=>setNote(r.code)}>{tr('同工備註')}</Button>}
      </div>
    </div>)}
  </>
}
