import { TicketFlights, LegacyFlight } from './TicketFlights'
import { changeLabels, itinerary, flightLabel, type FlightChange, type GroupFlight } from './ticket-flight'
import { TicketRoster } from './ticket-roster'
import { useOfficeCooldown } from './useOfficeCooldown'
import { OfficeClock, useVisibleOffice } from './office-session'
import './ticket-sheet.css'
import { draftBasis, restoredFields, useTicketDraft, type DraftFields, type TicketDraft } from './ticket-draft'
import { TicketReport } from './TicketReport'
import { legs } from './fees/ledger'
import { downloadTickets, states, ticketProgress, type Passenger } from './ticket-tools'
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { sortTableRows, type SortDirection } from '../../lib/table-sort'
import { Button, PaginationBar, SortableColumnHeader } from '@hallelujahhomechurch/ui'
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
  recheckToken?:string
  ticketRevision?:string;eventId:string;eventVersion:string;until:string;batchId:string;rows:Passenger[]
  nextRef?:string;nextOrder?:string;notes?:Note[];transferCandidates?:{userId:string;assignmentId:string;displayName:string}[];flightChangesEnabled?:boolean;legacyFlightEnabled?:boolean;flightGroups?:GroupFlight[];flightRevision?:string;flightPreview?:{token:string;affected:number;unassigned:number;locked:number};flight?:Record<string,string>;completed?:boolean
  purchases?:Purchase[];selectedPurchases?:Purchase[];details?:string[][]
}
type ViewPosition={flight?:string;page?:number;term:string;sort:string;direction?:SortDirection;scope:string;family:string;home:string;anchor?:string;index?:number}
type Action='recheck'|'flight'|'list'|'claim'|'issue'|'detail'|'transfer'|'previewFlight'|'applyFlight'|'note'|'charges'|'charge'|'amend'|'reconcile'|'status'
type Command={confirmUpdated?:true;recheckToken?:string;targetAssignmentId?:string;flightChange?:FlightChange;mixedReceipt?:boolean;action:Action;completeBooking?:boolean;codes?:string[];operationId?:string;accountId?:string;flight?:Record<string,string>;purchase?:Purchase;text?:string;audience?:string;corrects?:string}
type Props={recheckRow?:(code:string)=>string[]|undefined;onChange?:()=>void;api:WindowProps['api'];event:AnnualEvent;back:()=>void;allowExport?:boolean;focusCode?:string;person?:string}
const columns=['報名編號','姓名','護照英文姓','護照英文名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email','進度']
function issued(row:Passenger){
  return row.state==='issued'||row.state==='blocked'&&row.bookingState==='issued'
}
const canRecord=(r:Passenger)=>r.state==='assigned'||issued(r)
const reads=new Set<Action>(['recheck','previewFlight','list','detail','charges','reconcile','status'])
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
  if(!props.event.globalAdmin&&!props.event.eventAdmin)return null
  return <ScopedDesk key={scope} {...props} scope={scope}/>
}
function ScopedDesk({recheckRow,onChange,api,event,back,person,focusCode,allowExport,scope}:Props&{scope:string}){
  const tr=useStaffCopy()
  const visible=useVisibleOffice()
  const clock=useContext(OfficeClock)
  const {waiting,stop}=useOfficeCooldown()
  const delay=Math.max(waiting('ticketDesk'),waiting('summary'))
  const embedded=!!useContext(TicketRoster)
  const {api:account}=useAuth()
  const [desk,load]=useState<Result & {preview?:Command;initialEdit?:Purchase|null;restore?:DraftFields;start?:string}>()
  const [message,tell]=useState('')
  const [busy,working]=useState(false)
  const [renewing,renewalBusy]=useState(false)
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
  const capture=useRef<(()=>void)|null>(null)
  const {eventId,eventVersion,authorityId,assignmentId}=event
  const drafts=useTicketDraft()
  useLayoutEffect(()=>{
    if(!drafts||person)return
    const save=()=>{if(visible())capture.current?.()}
    drafts.captureUnsent=save
    return ()=>{if(drafts.captureUnsent===save)delete drafts.captureUnsent}
  },[drafts,person,visible])
  const draftKey=JSON.stringify([scope,authorityId,assignmentId,!!event.globalAdmin,!!event.eventAdmin])
  const [resume,offer]=useState(()=>{
    const saved=drafts?.read(draftKey)
    if(person||!saved||focusCode&&!saved.codes.includes(focusCode))return
    return saved
  })
  const [position,remember]=useState<ViewPosition>()
  const manager=!!(event.globalAdmin||event.eventAdmin)
  const access=useDeskAccess(api,event,(hidden,limited)=>{
    if(limited&&visible())capture.current?.()
    if(hidden||limited)offer(drafts?.read(draftKey))
    else drafts?.clear()
    active.current?.abort()
    remember(undefined)
    load(undefined)
    if((!hidden&&!limited)||!drafts)back()
  })
  useEffect(()=>()=>active.current?.abort(),[])
  const renew=useEffectEvent(()=>{
    if(!desk||pending||desk.details?.length||desk.preview||reconciled)return
    void run(selectedCodes.length?{action:'charges',codes:selectedCodes}:{action:'list'},undefined,undefined,false,undefined,true)
  })
  useEffect(()=>{
    if(!desk)return
    const ttl=Date.parse(desk.until)-Date.now()
    const renewal=ttl>20000?setTimeout(renew,ttl-15000):undefined
    const timer=setTimeout(()=>{remember(undefined);load(undefined);tell('查閱期限已到，請重新查詢。')},Date.parse(desk.until)-Date.now())
    return ()=>{clearTimeout(timer);clearTimeout(renewal)}
  },[desk])
  const openFocused=useEffectEvent(()=>{if(!pending&&!resume&&!desk){
      if(focusCode&&recheckRow?.(focusCode))void run({action:'recheck',codes:[focusCode]})
      else void run({action:'list'},undefined,undefined,true)
    }})
  useEffect(()=>{
    const timer=setTimeout(openFocused,0)
    return ()=>clearTimeout(timer)
  },[focusCode])
  useEffect(()=>{
    if(!resume)return
    const t=setTimeout(()=>{offer(undefined);tell('暫存期限已過，請核對原單並重新輸入。')},Math.max(0,resume.until-Date.now()))
    return ()=>clearTimeout(t)
  },[resume])
  async function run(command:Command,shortcut?:Purchase|null,restore?:TicketDraft,focused=false,rejected?:TicketDraft,renewal=false){
    if(active.current&&renewing){tell('正在更新授權，請稍後再試。');return}
    if(!visible()||waiting('ticketDesk')||waiting('summary')||active.current||!authorityId||event.paused||!api.officeView)return
    if(restore&&drafts?.read(draftKey)!==restore){offer(undefined);tell('草稿已失效，請重新查詢。');return}
    const needsRevision=['transfer','claim','previewFlight','applyFlight','charge'].includes(command.action)
    const ticketRevision=(needsRevision||command.action==='flight')?desk?.ticketRevision:undefined
    if(needsRevision&&(!registrationId(ticketRevision)||command.action!=='transfer'&&!registrationId(desk?.flightRevision))){
      load(undefined);tell('票務版本已失效，請重新查詢。');return
    }
    if((focused||renewal)&&clock?.nextAutomaticRead()){tell('請稍後重新查詢。');return}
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
    if(!renewal){tell('');working(true);review(false)}else renewalBusy(true)
    try{
      clock?.recordRead()
      const proofId=await issuer.challenge({...binding,action:'tickets'},signal)
      signal.throwIfAborted()
      if(!registrationId(proofId)||!visible())throw Error()
      if(command.confirmUpdated&&(!desk||Date.parse(desk.until)<=Date.now()||!registrationId(desk.recheckToken)||
          command.recheckToken!==desk.recheckToken||!recheckRow?.(command.codes![0])))throw Error()
      const body={...binding,proofId,view:'tickets' as const,ticketDesk:{...command,previewToken:action==='applyFlight'?desk?.flightPreview?.token:undefined,flightAware:true,flightRevision:needsRevision&&action!=='transfer'?desk?.flightRevision:undefined,operationId,ticketRevision,batchId:['claim','charge','transfer','issue'].includes(action)?desk?.batchId:undefined}}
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
      if(!visible()||next.eventId!==eventId||next.eventVersion!==eventVersion||!(Date.parse(next.until)>Date.now())||
        !Array.isArray(next.rows)||!next.rows.every(r=>r?.code&&r.name&&Object.hasOwn(states,r.state))||
        new Set(next.rows.map(r=>r.code)).size!==next.rows.length)throw Error()
      // Validate every sensitive response before it can enter the table or a renewal.
      if(action==='recheck'||action==='detail'){
        const code=command.codes?.[0]
        const row=next.details?.[0]
        const passenger=next.rows.find(r=>r.code===code)
        if(!code||!row||!passenger||next.details?.length!==1||row.length!==columns.length||
          row[0]!==code||row[1]!==passenger.name||!row.every(value=>typeof value==='string'))throw Error()
        if(action==='detail'){
          if(!passenger.mine||passenger.state!=='assigned'||next.recheckToken)throw Error()
        }else{
          const person=recheckRow?.(code)
          if(!person||!passenger.canRecheck||!passenger.changed||passenger.state!=='blocked'||!passenger.flightGroup||
            !registrationId(next.recheckToken)||!registrationId(next.batchId)||!registrationId(next.ticketRevision)||!registrationId(next.flightRevision)||
            row[12]!=='可訂票'||!row.every(value=>value.trim())||person[1]!==row[1]||person[7]!==row[10]||
            person[8]!==row[11]||person[9]!==row[5]||person[10]!==row[4])throw Error()
        }
      }else if(next.details?.length||next.recheckToken)throw Error()
      if(renewal&&desk){
        if(Date.parse(desk.until)<=Date.now())return
        if(next.ticketRevision!==desk.ticketRevision||next.flightRevision!==desk.flightRevision||
            selectedCodes.length&&draftBasis(selectedCodes,next)!==draftBasis(selectedCodes,desk)){
          tell('資料已變更，請重新查詢後核對。')
          return
        }
        load(old=>old===desk?{...next,initialEdit:old.initialEdit,restore:old.restore,start:old.start}:old)
        return
      }
      if(action==='previewFlight'&&(!registrationId(next.flightPreview?.token)||next.ticketRevision!==desk?.ticketRevision||next.flightRevision!==desk?.flightRevision))throw Error()
      if(action==='claim'&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&r.mine&&r.state==='assigned')))throw Error()
      if((command.completeBooking||action==='issue')&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&issued(r))))throw Error()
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
      const start=focused&&focusCode&&next.rows.some(r=>r.code===focusCode&&r.state==='ready'&&r.flightGroup)?focusCode:undefined
      setCodes(action==='previewFlight'?command.codes??[]:start?[start]:action==='charges'&&(!restore||restored)?command.codes??[]:[])
      refresh(n=>n+1);load({...next,preview:action==='previewFlight'?{...command,action:'applyFlight'}:undefined,initialEdit:target,restore:restored,start})
      if(write)tell(action==='claim'?'已開始訂票':command.completeBooking?'已登記購票，訂票完成':'已儲存')
    }catch(reason){
      if(controller.signal.aborted)return
      const status=registrationFailureStatus(reason)
      const limited=stop('ticketDesk',reason)
      // A throttled background read must not discard edits or replay a purchase.
      // Capture only while the original desk is valid, before unmounting its form.
      if(limited&&renewal&&action==='charges'&&desk&&Date.parse(desk.until)>Date.now()&&visible()&&capture.current){
        capture.current()
        offer(drafts?.read(draftKey))
      }
      remember(undefined);load(undefined)
      if(limited){
        if(write&&!sent&&visible()&&rejected&&drafts&&draftKey===rejected.scope&&rejected.until>Date.now()){
          drafts.save(rejected)
          offer(rejected)
        }
        if(!write||!sent)tell('查詢暫停，請於倒數結束後重新查詢。')
        else tell('操作結果未確認，請先查詢原操作。')
        return
      }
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
      active.current=null;working(false);renewalBusy(false)
    }
  }
  const resumeActions=resume&&!pending&&!event.paused&&<div className="ticket-resume">
      <Button isDisabled={busy||!!delay} onPress={()=>run({action:'charges',codes:resume.codes},undefined,resume)}>{tr('繼續未完成的登記')}</Button>
      <Button variant="ghost" isDisabled={busy} onPress={()=>{drafts?.clear();offer(undefined)}}>{tr('捨棄草稿')}</Button>
    </div>
  return <section className="annual-desk ticket-desk sentry-block" data-sentry-block="">
    <div className="ticket-tools" data-embedded={!!embedded && !!desk && !pending}>
      {!embedded&&<Button variant="ghost" onPress={back} isDisabled={busy}>{tr(person?'關閉備註':'返回')}</Button>}
      {event.paused?<p>{tr('本場已暫停。')}</p>:pending?
        <Button isDisabled={busy||!!delay} onPress={()=>run({action:'status',operationId:pending})}>{tr('查詢原操作')}</Button>:
        <Button variant={desk||resume?'secondary':'primary'} isDisabled={busy||!!delay} onPress={()=>run({action:'list'})}>{tr(desk?'重新查詢':person?'查詢備註':'查詢代訂清單')}</Button>}
      {desk&&<Button variant="ghost" isDisabled={busy} onPress={()=>{active.current?.abort();remember(undefined);load(undefined)}}>{tr('隱藏資料')}</Button>}
    </div>
    {!!delay&&<p role="status">{tr('請等候 {0} 秒',delay)}</p>}
    {!desk&&resumeActions}
    {busy&&<p role="status">{tr('核對權限與資料中…')}</p>}
    {message&&<p role="status">{tr(message)}</p>}
    {!busy&&pending&&<p>{tr('待核對操作')} <code>{pending}</code>
      {checked&&<Button variant="secondary" onPress={()=>{clearOperation(pending);tell('已清除提示，請重新查詢原單。')}}>{tr('已與主管核對原單，清除提示')}</Button>}
    </p>}
    {desk&&<fieldset disabled={busy} inert={!!delay} className="ticket-work">
      <Queue capture={capture} recheckRow={recheckRow} preview={desk.preview} resumeActions={resumeActions} start={desk.start} position={position} remember={remember} restore={desk.restore} operationScope={scope} draftKey={draftKey} focusCode={focusCode} initialEdit={desk.initialEdit} reconciled={reconciled} selectedCodes={selectedCodes} key={sequence} desk={desk} manager={manager} person={person} run={(c,shortcut,rejected)=>run(c,shortcut,undefined,false,rejected)} verify={access.verify} allowExport={manager&&allowExport}/>
    </fieldset>}
  </section>
}

type QueueProps={capture:React.Ref<()=>void>;recheckRow?:Props['recheckRow'];preview?:Command;resumeActions?:React.ReactNode;operationScope:string;start?:string;position?:ViewPosition;remember:(p:ViewPosition)=>void;restore?:DraftFields;draftKey:string;initialEdit?:Purchase|null;reconciled:boolean;selectedCodes:string[];desk:Result;focusCode?:string;person?:string;manager:boolean;allowExport?:boolean;run:(c:Command,shortcut?:Purchase|null,rejected?:TicketDraft)=>void;verify:(f:()=>void,delay?:number)=>void}
function Queue({capture,recheckRow,preview,resumeActions,operationScope,start,position,remember,restore,draftKey,focusCode,initialEdit,desk,reconciled,selectedCodes,person,manager,run:request,verify,allowExport}:QueueProps){
  const tr=useStaffCopy()
  const drafts=useTicketDraft()
  const roster=useContext(TicketRoster)
  const {profile}=useAuth()
  const candidates=desk.transferCandidates?.filter(c=>registrationId(c.userId)&&registrationId(c.assignmentId)&&c.userId!==profile?.id)??[]
  const [receiptChecked,checkReceipt]=useState(false)
  const changeEnabled=manager&&desk.flightChangesEnabled===true&&!!desk.flightRevision
  const extras=new Map(roster?.extras.map(r=>[r.code,r]))
  const authorizedCodes=new Set(desk.rows.map(r=>r.code))
  const rows=[...desk.rows,...Array.from(extras.values()).filter(r=>!authorizedCodes.has(r.code))]
  const [flight,setFlight]=useState(position?.flight??'')
  const [page,go]=useState(position?.page??1)
  const [matrix,toggle]=useState(false)
  const [expanded,expand]=useState<string>()
  const grid=useRef<HTMLDivElement>(null)
  const [scope,filter]=useState(position?.scope??'全部')
  const [sort,order]=useState(position?.sort??'編號')
  const [direction,setDirection]=useState<SortDirection>(position?.direction??'asc')
  const headings=['姓名／編號','家族','家園','兒童年齡','訂單進度','金額','英文名字','購票日期','訂單編號','電子機票票號','訂位代號','票務備註']
  function changeSort(key:string){
    verify(()=>{order(key);setDirection(key===sort&&direction==='asc'?'desc':'asc');search(input);go(1)})
  }
  const [term,search]=useState(position?.term??focusCode??'')
  const [input,typeSearch]=useState(term)
  const [codes,select]=useState<string[]>(selectedCodes)
  const [note,setNote]=useState(person)
  const [confirm,ask]=useState<Command|undefined>(preview??(start?{action:'claim',codes:[start]}:undefined))
  const [updated,confirmUpdate]=useState(false)
  const [restored,resetDraft]=useState(restore)
  const [editing,edit]=useState<Purchase|null|undefined>(initialEdit)
  function reset(){select([]);setNote(undefined);edit(undefined);ask(undefined)}
  const org=useAffiliation(rows.flatMap(r=>r.groups??[]),verify,()=>{search(input);go(1)},position)
  const filters:Record<string,(r:Passenger)=>boolean>={
    '全部':()=>true,'待訂票':r=>r.state==='ready','訂票中':r=>r.state==='assigned','已扣款待出票':r=>!!r.paid&&r.state==='assigned',
    '已出票':issued,'需處理':r=>r.state==='blocked',
    '待補票號':r=>!!byCode.get(r.code)?.some(({line})=>!line.ticketNumber),
    '已排追蹤':r=>!!(r.followAt||extras.get(r.code)?.followAt),
    '已選取':r=>codes.includes(r.code)
  }
  for(const item of extras.values())for(const task of item.tasks)filters[task]=r=>!!extras.get(r.code)?.tasks.includes(task)
  function values(r:Passenger){
    const lines=byCode.get(r.code)
    switch(sort){
      case '姓名':return r.name
      case '家族／家園':return affiliation(r.groups)
      case '家族':return r.groups?.map(g=>g.family).join()
      case '家園':return r.groups?.map(g=>g.home).join()
      case '兒童年齡':return r.age
      case '訂單進度':return ticketProgress(r,tr)
      case '金額':return lines?.reduce((total,item)=>total+item.line.amount,0)
      case '英文名字':return r.englishName
      case '購票日期':return lines?.map(l=>l.purchase.purchaseDate||l.purchase.date).sort()[0]
      case '訂單編號':return lines?.map(l=>l.purchase.platformOrder).join()
      case '電子機票票號':return lines?.map(l=>l.line.ticketNumber).join()
      case '訂位代號':return lines?.map(l=>l.line.bookingCode||l.purchase.bookingCode).join()
      case '票務備註':return desk.notes?.find(n=>n.code===r.code&&n.audience==='ticket')?.text
      default:return r.code
    }
  }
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
  const matching=input!==term?[]:sortTableRows(rows.filter(r=>(!flight||(r.flightGroup?.id??'pending')===flight)&&org.matches(r.groups)&&
    [r.name,r.code,r.handler,affiliation(r.groups),r.englishName,r.flightGroup?.name,r.flightGroup?.flight.outFlight,r.followAt||extras.get(r.code)?.followAt,
      ...(byCode.get(r.code)??[]).flatMap(({purchase:p,line:l})=>[p.ref,p.platformOrder,l.ticketNumber,l.bookingCode||p.bookingCode]),...(desk.notes??[]).filter(n=>n.code===r.code&&(manager||n.audience==='ticket')).map(n=>n.text)]
    .some(v=>v?.toLowerCase().includes(query))),values,direction,tr.locale)
  const results=matching.filter(filters[scope]??filters['全部'])
  const pages=Math.max(1,Math.ceil(results.length/20))
  const current=Math.min(page,pages)
  const visible=results.slice(20*(current-1),20*current)
  const selected=rows.filter(r=>codes.includes(r.code))
  const hidden=selected.filter(r=>!results.includes(r))
  const mixed=new Set(selected.map(r=>[r.flightGroup?.id,r.flightGroup?.version].join('/'))).size>1
  const missingSnapshot=(r:Passenger)=>!!r.flightLocked&&!r.flightGroup
  const verifiedGroups=desk.flightGroups?.filter(g=>g.flight.outZone&&g.flight.backZone)??[]
  const canVerify=(r:Passenger)=>changeEnabled&&r.canVerifyFlight&&missingSnapshot(r)&&r.state==='assigned'&&!r.paid&&!byCode.has(r.code)
  const canTransfer=manager&&selected.length===codes.length&&selected.every(r=>r.state==='assigned'||r.state==='issued'||r.flightLocked)
  const canClaim=(r:Passenger)=>r.state==='ready'&&!!r.flightGroup
  function clear(choice='全部'){verify(()=>{org.clear();setFlight('');search('');typeSearch('');filter(choice);go(1)})}
  const canRecordSelection=selected.length===codes.length&&selected.length>0&&selected.every(r=>canRecord(r)&&(!r.paid&&!missingSnapshot(r)||byCode.has(r.code)))
  const notes=(desk.notes??[]).filter(n=>n.code===note&&(manager||n.audience==='ticket'))
  function run(command:Command,shortcut?:Purchase|null,rejected?:TicketDraft){
    const anchor=command.codes?.[0]??codes[0]??position?.anchor
    remember({term,sort,direction,scope,flight,page:current,family:org.family,home:org.home,anchor,index:results.findIndex(r=>r.code===anchor)})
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
    <h3 tabIndex={-1} ref={formStart}>{tr(({claim:'核對訂票乘客',issue:'完成訂票',transfer:'確認轉派',applyFlight:'確認航班異動'} as Partial<Record<Action,string>>)[confirm.action]??'確認操作')}</h3>
    {selected.map(r=><p key={r.code}>{r.code} · {r.name} · {ticketProgress(r,tr)} · {r.flightGroup?flightLabel(r.flightGroup):tr(r.flightLocked?'歷史航班未知':'待安排')}</p>)}
    {confirm.flightChange&&desk.flightPreview&&<>
      <p>{tr(changeLabels[confirm.flightChange.kind])} · {desk.flightGroups?.find(g=>g.id===confirm.flightChange?.id)?.name??tr(confirm.flightChange.kind==='upsert'?'新增':'待安排')} {confirm.flightChange.name&&' → '+confirm.flightChange.name}</p>
      {desk.flightGroups?.filter(g=>g.id===confirm.flightChange?.id).map(g=><p key={g.id}>{itinerary(g.flight)}</p>)}
      {confirm.flightChange.flight&&<p>{itinerary(confirm.flightChange.flight)}</p>}
      {confirm.flightChange.kind==='verify'&&<label><input type="checkbox" checked={receiptChecked} onChange={e=>checkReceipt(e.target.checked)}/>
        {tr('我已核對原始憑證、乘客與去回班次。補登後即鎖定，不會新增扣款。')}</label>}
      <p>{tr('影響 {0} 人，待安排 {1} 人，已鎖定 {2} 人',desk.flightPreview.affected,desk.flightPreview.unassigned,desk.flightPreview.locked)}</p>
    </>}
    {confirm.accountId&&<p>{desk.transferCandidates?.find(o=>o.userId===confirm.accountId)?.displayName} · {confirm.accountId}</p>}
    <div className="ticket-footer"><Button variant="secondary" onPress={()=>ask(undefined)}>{tr('返回核對')}</Button>
    <Button isDisabled={confirm.flightChange?.kind==='verify'&&!receiptChecked} onPress={()=>submit(confirm)}>{tr(confirm.action==='claim'?'確認開始訂票':confirm.action==='issue'?'完成訂票':'確認送出')}</Button></div>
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
        {manager&&<select aria-label={tr('備註範圍')} name="audience" defaultValue={person?'admin':'ticket'}><option value="admin">{tr('行政')}</option><option value="ticket">{tr('票務')}</option></select>}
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
    {selected.map(r=><small key={r.code}>{r.code} · {r.flightGroup?flightLabel(r.flightGroup):tr('歷史航班未知')}</small>)}
    <TicketPurchase capture={capture} payerPanel={roster?.payerPanel} mixed={!editing&&mixed} restore={restored} stash={fields=>{
      const draft=snapshot(fields)
      if(draft)drafts?.save(draft)
    }} headingRef={formStart} cancel={()=>{resetDraft(undefined);edit(undefined)}} manager={manager} history={authorized} nextOrder={desk.nextOrder} nextRef={desk.nextRef} names={new Map(desk.rows.map(r=>[r.code,r.name]))} existing={editing??undefined} codes={codes} save={(purchase,fields)=>run({
      action:editing?'amend':'charge',mixedReceipt:!editing&&mixed||undefined,completeBooking:editing?undefined:true,purchase,codes:editing?
        [...new Set(authorized?.filter(p=>p.order===editing.order).flatMap(p=>p.lines.map(l=>l.code)))]:codes
    },undefined,snapshot(fields))}/>
  </>
  const updatedCode=desk.recheckToken?desk.details?.[0][0]:undefined
  const updatedFlight=updatedCode?desk.rows.find(r=>r.code===updatedCode)?.flightGroup:undefined
  if(desk.details?.length)return <section className="ticket-detail">
    <h3 tabIndex={-1} ref={formStart}>{tr('乘客資料')}</h3>
    {updatedFlight&&<><p role="alert">{tr('舊檔已失效。請查看此人最新訂票資料，本次訂票只使用剛查詢的新版。')}</p>
      <p>{flightLabel(updatedFlight)} · {itinerary(updatedFlight.flight)}</p></>}
    {desk.details?.map(row=><dl key={row[0]}>{row.map((v,i)=><div key={i}><dt>{tr(columns[i])}</dt><dd>{i===12&&v==='已交辦'?tr('訂票中'):v}</dd></div>)}</dl>)}
    {updatedFlight&&updatedCode&&<><label><input type="checkbox" checked={updated} onChange={e=>confirmUpdate(e.target.checked)}/>
      {tr('已停用舊檔，查驗原訂單確認不會重複訂票，並逐項核對此人新版資料與去回航班無誤。')}</label>
      <Button isDisabled={!updated} onPress={()=>submit({action:'claim',codes:[updatedCode],confirmUpdated:true,recheckToken:desk.recheckToken})}>{tr('確認開始訂票')}</Button></>}
    <Button variant="secondary" onPress={()=>submit({action:'list'})}>{tr('返回清單')}</Button>
  </section>
  return <>
    {resumeActions}
    <div className="ticket-flights">
      {roster?.accounts&&<details><summary>{tr('歷次票款與代墊人')}</summary>{roster.accounts}</details>}
      {desk.flightGroups?.slice(0,3).map(g=><small key={g.id}>{g.name} · {g.flight.outFlight} ／ {g.flight.backFlight}</small>)}
      {!changeEnabled&&manager&&desk.legacyFlightEnabled&&desk.ticketRevision&&<LegacyFlight value={desk.flight} save={flight=>submit({action:'flight',flight})}/>}
      {changeEnabled&&<TicketFlights rows={desk.rows} groups={desk.flightGroups??[]} preview={flightChange=>submit({action:'previewFlight',flightChange})}/>}
    </div>
    <div className="annual-query">
      <input type="search" aria-label={tr('搜尋代訂')} placeholder={tr('姓名、票號、訂單或備註')} autoComplete="off" value={input} onChange={e=>{const v=e.target.value;typeSearch(v);verify(()=>{search(v);go(1)},250)}}/>
      <details className="ticket-filters"><summary>{tr('篩選及排序')} {org.active&&'✓'}</summary><div className="annual-query">
      {org.fields}
      <select aria-label={tr('代訂排序')} value={sort} onChange={e=>{changeSort(e.target.value)}}>
        {['編號','姓名','家族／家園',...headings.slice(1)].map(k=><option key={k} value={k}>{tr(k)}</option>)}
      </select>
      </div></details>
      {!!desk.flightGroups?.length&&<select aria-label={tr('篩選航班')} value={flight} onChange={e=>{const v=e.target.value;verify(()=>{setFlight(v);search(input);go(1)})}}>
        <option value="">{tr('全部航班')}</option><option value="pending">{tr('待安排')}</option>
        {Array.from(new Map([...desk.flightGroups,...rows.flatMap(r=>r.flightGroup?[r.flightGroup]:[])].map(g=>[g.id,g.name])),([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>}
      <Button variant="ghost" onPress={()=>clear()}>{tr('清除篩選')}</Button>
      <Button className="ticket-matrix-switch" variant="secondary" onPress={()=>toggle(!matrix)}>{tr(matrix?'清單':'橫表')}</Button>

    </div>
    <div className="ticket-bar"><div className="annual-shortcuts">{Object.keys(filters).filter(k=>['全部','待訂票','訂票中','已出票','需處理'].includes(k)||scope===k||matching.some(filters[k])).map(k=>
      <button key={k} aria-pressed={scope===k} onClick={()=>verify(()=>{filter(k);search(input);go(1)})}>{tr(k)} <b>{matching.filter(filters[k]).length}</b></button>)}</div>
    {results.length!==rows.length&&<p className="annual-hint">{tr('符合 {0} 人',results.length)}</p>}
    <small>{tr('同一人可有多項待辦。')}</small>
    {allowExport&&<Button variant="secondary" onPress={()=>submit({action:'reconcile'})}>{tr('票務對帳')}</Button>}
    </div>
    {checked&&!authorized.length&&codes.some(c=>byCode.has(c))&&<p>{tr('查無可更新交易，請先核對同單乘客是否全部選取。')}</p>}
    <div className={'ticket-sheet'+(matrix?' matrix':'')} ref={grid}>
    <table aria-label={tr('訂票工作表')}><thead><tr>{headings.map((k,i)=>{
      const key=i===0?'姓名':k
      return <SortableColumnHeader key={key} direction={sort===key?direction:undefined} onSort={()=>changeSort(key)}>{tr(k)}</SortableColumnHeader>
    })}</tr></thead>
    <tbody>{visible.map(r=>{
      const lines=byCode.get(r.code)??[]
      const extra=extras.get(r.code)
      const available=authorizedCodes.has(r.code)
      const last=desk.notes?.find(n=>n.code===r.code&&n.audience==='ticket')
      const column=(key:string,values:(string|undefined)[]=[])=><td data-label={tr(key)}>{values.length?values.map((v,i)=><div key={i}>{v||'—'}</div>):'—'}</td>
      return <tr tabIndex={-1} data-passenger={r.code} data-open={expanded===r.code} key={r.code}>
      <th scope="row" data-sort-excluded="detail"><label><input type="checkbox" checked={codes.includes(r.code)} disabled={!available||(codes.length>=100&&!codes.includes(r.code))}
        onChange={e=>select(e.target.checked?[...codes,r.code]:codes.filter(c=>c!==r.code))}/> {r.name} <small>{r.code}</small></label>
        {r.flightGroup?<details><summary>{flightLabel(r.flightGroup)}</summary>{itinerary(r.flightGroup.flight)}</details>:<small>{tr(r.flightLocked?'歷史航班未知':'待安排')}</small>}
        <button type="button" className="ticket-expand" aria-expanded={expanded===r.code} onClick={()=>expand(expanded===r.code?undefined:r.code)}>{tr(expanded===r.code?'收合':'查看 12 欄')}</button>
        {extra&&<button type="button" className="ticket-origin" onClick={extra.open}>{tr('原單詳情')}</button>}
      </th>
      {column('家族',r.groups?.map(g=>g.family))}
      {column('家園',r.groups?.map(g=>g.home))}
      {column('兒童年齡',[minor(r.age)])}
      <td><span>{!available&&extra?tr(extra.status):r.state==='assigned'&&r.paid&&lines.length?tr('已登記，待完成'):ticketProgress(r,tr)}</span>
        <small>{r.handler||(r.mine?tr('本人承辦'):'—')}</small>
        {(r.followAt||extra?.followAt)&&<small>{r.followAt||extra?.followAt}</small>}
        {r.paid&&!lines.length&&<small>{tr('已扣款，請管理員核對')}</small>}
        {r.state==='blocked'&&r.changed&&(r.canRecheck&&r.flightGroup&&recheckRow?.(r.code)?
          <Button variant="secondary" isDisabled={!!codes.length} onPress={()=>submit({action:'recheck',codes:[r.code]})}>{tr('核對後開始訂票')}</Button>:
          <small>{tr('請回名單核對最新資料後再開始訂票。')}</small>)}
        {extra?.action}

      <div className="ticket-actions">
        {!codes.length&&canClaim(r)&&<Button variant="secondary" onPress={()=>{select([r.code]);ask({action:'claim',codes:[r.code]})}}>{tr('開始訂票')}</Button>}
        {canVerify(r)&&<small>{tr(verifiedGroups.length?'請單選此人，依原始憑證補登航班後再登記購票。':'請先在管理航班確認去回程時區，再補登此人航班。')}</small>}
        {!codes.length&&canRecord(r)&&!missingSnapshot(r)&&!r.paid&&!byCode.has(r.code)&&<Button variant="primary" onPress={()=>run({action:'charges',codes:[r.code]},null)}>{tr('登記購票')}</Button>}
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
        {available&&!codes.length&&r.mine&&r.state==='assigned'&&<details>
          <summary>{tr('更多操作')}</summary>
          <Button variant="ghost" onPress={()=>submit({action:'detail',codes:[r.code]})}>{tr('查閱乘客資料')}</Button>
        </details>}
      </div>
      </td>
      <td data-label={tr('金額')}>{lines.length?lines.reduce((sum,l)=>sum+l.line.amount,0).toLocaleString('zh-TW'):'—'}
        {lines.map(({purchase:p,line:l},i)=><details key={p.ref+'-'+i}>
          <summary>{tr(legs[l.leg])} · NT$ {l.amount.toLocaleString('zh-TW')}</summary>
          <small>{tr('交易碼')} {p.ref} · {p.order}</small>
          <small>{tr('付款人')} {p.payer==='office'?tr('辦公室'):p.payer}</small>
        </details>)}
      </td>
      {column('英文名字',[r.englishName])}
      {column('購票日期',lines.map(l=>l.purchase.purchaseDate||l.purchase.date))}
      {column('訂單編號',lines.map(l=>l.purchase.platformOrder))}
      {column('電子機票票號',lines.map(l=>l.line.ticketNumber))}
      {column('訂位代號',lines.map(l=>l.line.bookingCode||l.purchase.bookingCode))}
      <td data-label={tr('票務備註')}>{last?<><span>{last.text.slice(0,40)}</span><small>{last.author} · {last.at}</small></>:'—'}
        {available&&!codes.length&&<Button variant="ghost" size="sm" onPress={()=>setNote(r.code)}>{tr('同工備註')}</Button>}
      </td>
    </tr>})}</tbody></table>
    </div>
    <PaginationBar page={current} totalPages={pages} countLabel={results.length+' '+tr('人')} labels={{previous:tr('上一頁'),next:tr('下一頁')}} onPageChange={n=>verify(()=>go(n))}/>

    {!results.length&&<p role="status">{tr("目前沒有符合的人員。")}</p>}
    {selected.length>0&&<div className="ticket-batch">
      <strong>{tr('已選 {0} 人',selected.length)}</strong>
      <Button variant="ghost" onPress={reset}>{tr('取消選取')}</Button>
      {hidden.length?<Button onPress={()=>clear('已選取')}>{tr('核對隱藏的 {0} 人',hidden.length)}</Button>:<>
      {mixed&&<small>{tr('航班或版本不同，請分批訂票。')}</small>}
      {changeEnabled&&desk.flightGroups&&desk.flightGroups.length>1&&selected.every(r=>!r.flightLocked)&&<select value="" aria-label={tr('安排航班')} onChange={e=>submit({action:'previewFlight',flightChange:{kind:'assign',id:e.target.value==='pending'?undefined:e.target.value},codes})}>
        <option disabled value="">{tr('安排航班')}</option>
        {desk.flightGroups.map(g=><option key={g.id} value={g.id}>{flightLabel(g)}</option>)}
        {desk.flightGroups.length>1&&<option value="pending">{tr('待安排')}</option>}
      </select>}
      {verifiedGroups.length>0&&selected.length===1&&canVerify(selected[0])&&<select value="" aria-label={tr('補登已確認航班')} onChange={e=>submit({action:'previewFlight',flightChange:{kind:'verify',id:e.target.value},codes})}>
        <option disabled value="">{tr('補登已確認航班')}</option>
        {verifiedGroups.map(g=><option key={g.id} value={g.id}>{g.name} · {itinerary(g.flight)}</option>)}
      </select>}
      {!mixed&&selected.length===codes.length&&selected.every(canClaim)&&<Button onPress={()=>ask({action:'claim',codes})}>{tr('開始訂票')}</Button>}
      {canRecordSelection&&<>
        {checked?selected.every(r=>!missingSnapshot(r))&&<Button onPress={()=>edit(null)}>{tr(mixed?'已實扣跨班核對':'登記購票')}</Button>:
          <Button onPress={()=>submit({action:'charges',codes})}>{tr('查詢原交易')}</Button>}
      </>}
      {canTransfer&&!candidates.length&&<small>{tr('請全域管理員確認本場是否有其他有效單場管理員。不可轉派給自己。')}</small>}
      {canTransfer&&!!candidates.length&&
        <select aria-label={tr('轉派案件')} value="" onChange={e=>ask({action:'transfer',codes,accountId:e.target.value,targetAssignmentId:candidates.find(o=>o.userId===e.target.value)?.assignmentId})}>
          <option value="" disabled>{tr('轉派案件')}</option>
          {candidates.map(o=><option value={o.userId} key={o.userId}>{o.displayName}{candidates.some(other=>o.userId!==other.userId&&o.displayName===other.displayName)&&' · '+o.userId}</option>)}
        </select>}
      </>}
      {!canRecordSelection&&selected.some(r=>r.state==='ready')&&selected.some(r=>r.state!=='ready')&&<small>{tr('請分開選取待訂票與已開始訂票的乘客。')}</small>}
    </div>}
  </>
}
