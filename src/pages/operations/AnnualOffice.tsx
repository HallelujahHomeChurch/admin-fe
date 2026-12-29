import {ItineraryDesk,type ItineraryAccess} from './ItineraryDesk'
import {passportKey,useAnnualRoster,type PassportAccess} from './usePassports'
import {OverseasLinks} from './OverseasLinks'
import {passportDisplay, passportLabels} from './passport-status'
import { StatusBadge } from '../../components/StatusBadge'
import { AnnualMore } from './AnnualControls'
import {ChevronDown,Download} from 'lucide-react'
import {Sheet} from './AnnualGrid'
import {AnnualMatrix} from './AnnualMatrix'
import {useRosterBalances} from './fees/useRosterBalances'
import {AnnualSearch,AppliedFilters} from './AnnualSearch'
import { PersonPanel, TicketRoster } from './ticket-roster'
import { affiliation, minor, useAffiliation } from './Affiliation'
import { useContext } from 'react'
import { useTicketPurchases } from './fees/useTicketPurchases'
import { AnnualTabs } from './AnnualTabs'
import type {ViewPosition} from './TicketDesk'
import { annualRoomManagement } from './annual-room-feature'
import { AnnualWorkspace, type AnnualPosition } from './annual-context'
import { useStaffCopy } from '../../preferences/staff-copy'
import { RosterExport } from './AnnualWorkspace'
import { AlignmentPreview,type AlignmentResult } from './AlignmentPreview'
import { useLayoutEffect,useRef, useState, type ReactNode } from 'react'
import { Button, PaginationBar, Select } from '@hallelujahhomechurch/ui'
import { classify } from './annual-queue'
import {progressLabels} from './ticket-progress'
import { annualFlightLabel } from './annual-flight-copy'
import { roomIntentLabel, caseLabels, needsOrderDecision, type FollowUp, type OfficeCase, type OfficeTable } from './office-rows'
import { groupLabels, roomProgress, stayChoices } from './annual-stay'
import './annual-office.css'
import {AnnualPeople} from './AnnualPeople'
import {AnnualWorkbookDialog,type AnnualWorkbookPort} from './AnnualWorkbookDialog'

type Tab='名單'|'訂票'|'住宿'
type Person=ReturnType<typeof classify>&{row:string[]}
const normalize=(value:string)=>value.normalize('NFKC').trim().toLowerCase()
const nameKey=(value:string)=>normalize(value).replace(/\s+/g,'')

// Registration and room decisions remain on the roster. The ticket desk
// receives an explanation, never a second way to approve those requests.
function ticketHold(p:Person) {
  if(p.row[2]!=='已核准')return p.row[2]
  if(p.tasks.includes('待審核異動')){
    if(p.row[4].includes('改自購待審'))return '改自購待審'
    return p.stay?.pending?'住宿異動待審':'購票方式異動待審'
  }
  if(p.recheck)return
  return p.tasks[0]
}

export type AnnualOfficeProps={
  readContact?:import('./EmergencyContact').ReadContact
  revoked?:()=>void
  itinerary?:ItineraryAccess
  passports?:PassportAccess
  overseas?:Omit<PassportAccess,'endsAt'>&{deadline?:string}
  ticketDesk?:(close:()=>void,code?:string,focusCode?:string,onChange?:()=>void,intent?:number)=>ReactNode
  reloadRoster?:()=>void
  table:OfficeTable
  verify:(apply:()=>void,wait?:number)=>void
  original:(id:string,code:string,tools?:boolean)=>void
  application?:{content:ReactNode;close:()=>void;busy:boolean}
  documents:boolean
  resolve:(view:'tickets'|'missing'|'close',code:string)=>void
  download?:()=>void
  workbook?:AnnualWorkbookPort
  hide:()=>void
  openTable?:(view:'missing')=>void
  reviewRooms:()=>void
  track?:(record:FollowUp)=>ReactNode
  followUp?:(code:string,record:OfficeCase,actions:ReactNode,canRelease:boolean)=>ReactNode
  position?:AnnualPosition
  allocation?:(busy:(value:boolean)=>void)=>ReactNode
  finishAllocation?:()=>void
  inspectAlignment?:(signal:AbortSignal)=>Promise<AlignmentResult>
  globalAdmin:boolean
}
export function AnnualOffice(props:AnnualOfficeProps){
  if(props.itinerary&&(props.itinerary.event.boundAnnualOffice||props.itinerary.event.ticketRegistrationEnabled&&props.ticketDesk&&props.documents)){
    return <AnnualPeople {...props} itinerary={props.itinerary} ticketDesk={props.ticketDesk}/>
  }
  return <LegacyAnnualOffice {...props}/>
}
function LegacyAnnualOffice({table,itinerary,passports,overseas,ticketDesk,reloadRoster,verify,original,application,resolve,documents,download:exportRoster,workbook,hide,reviewRooms,openTable,track,followUp,allocation,finishAllocation,position,globalAdmin,inspectAlignment}:AnnualOfficeProps) {
  const {edit,fees,initialTab,onTab,target:actionsTarget}=useContext(AnnualWorkspace)
  const tr = useStaffCopy()

  const documentsList=useAnnualRoster(passports,table)
  const [itineraryFilter,setFilter]=useState('office')
  const [guestKey,selectGuest]=useState<string>()
  const guests=[...documentsList.groups.values()]
  const guest=guestKey?documentsList.groups.get(guestKey):undefined
  useLayoutEffect(()=>{if(guestKey&&!guest)selectGuest(undefined)},[guestKey,guest])
  const people=table.rows.map(row=>({...classify(table,row),row}))
  const download=people.length?exportRoster:undefined
  const canExport=!!(download||workbook?.downloadWorkingRoster||workbook?.getStatus)
  const names=new Map<string,number>()
  for(const p of people){
    const key=nameKey(p.row[1])
    if(key&&key!=='-'&&key!=='資料待確認')names.set(key,(names.get(key)??0)+1)
  }
  const sameName=(p:Person)=>(names.get(nameKey(p.row[1]))??0)>1
  const groups=groupLabels(Object.values(table.stays??{}))
  const [start]=useState<(Partial<NonNullable<AnnualPosition['place']>>&{external:boolean})|undefined>(()=>{
    const jump=position?.jump
    const saved=position?.place
    if (jump && jump.expires>Date.now()) {
      const matches=people.filter(p=>p.code===jump.code)
      const state=matches.length===1?matches[0].row[2]:undefined
      const scope=state==='已取消'||state==='已退回'?state:'全部'
      return {tab:'名單' as const,scope,code:jump.code,external:true}
    }
    if (!annualRoomManagement && saved?.tab==='住宿') return
    if (saved && saved.expires>Date.now() && saved.tab===(initialTab??saved.tab)) return {...saved,external:false}
  })
  const ticketPosition=useRef<ViewPosition|undefined>(undefined)
  const [tab,setTab]=useState<Tab>(start?.tab??(!annualRoomManagement&&initialTab==='住宿'?'名單':initialTab??'名單'))
  const [page,go]=useState(start?.page??1)
  const [scope,filter]=useState(start?.scope??'全部')
  const [query,type]=useState(start?.query??'')
  const [term,search]=useState(start?.query??'')
  const [group,onlyGroup]=useState(start?.group??'')
  const [direction,setDirection]=useState<'asc'|'desc'>(start?.direction??'asc')
  const [sort,order]=useState(start?.sort??'原順序')
  const [focus,select]=useState<string>()
  const [mode,panel]=useState<'preview'|'export'|'allocate'>()
  const [intent,refocus]=useState(0)
  const [focusCode,setFocusCode]=useState<string>()
  const dirtyDesk=useRef(false)
  const [personSection,setPersonSection]=useState('profile')
  const [deskOpened,setDeskOpened]=useState(false)
  const [recordOnly,setRecordOnly]=useState(false)
  const [notesSlot,setNotesSlot]=useState<HTMLDivElement|null>(null)
  const [slot,setSlot]=useState<HTMLDivElement|null>(null)
  const [personBusy,setPersonBusy]=useState(false)
  const purchaseDirty=useRef(false)
  const emptyNote={text:'',correction:''}
  const [draft,setDraft]=useState(emptyNote)
  const [assigning,setAssigning]=useState(false)
  const tools=useRef<HTMLDetailsElement>(null)
  const preview=mode==='preview'
  const person=people.find(p=>p.code===focus)
  const detailsFields=[1,7,8,9,10,5,6,11]
  const entry=person?.stay?.entryId
  const companions=entry?people.filter(p=>p.stay?.entryId===entry&&p!==person):[]
  const rooms=tab==='住宿',tickets=tab==='訂票',overview=tab==='名單'
  // Check the same journal when an open order is reached via the roster.
  const journeys=tickets&&itinerary&&itineraryFilter!=='office'
  const journal=useTicketPurchases(tickets&&!journeys || !!(person?.booked&&!person.issued),table,verify)
  const purchase=tickets?journal:undefined
  const balances=useRosterBalances(table,overview)
  const payment=person && journal?.paymentState(person.code)
  const canRelease=payment!=='unknown' && payment!=='outstanding'
  const list=people.filter(p=>rooms?!p.closed&&p.stay&&['已核准','取消待審'].includes(p.row[2]):tickets?
    (p.attention||!p.closed||p.chase)&&(p.row[4]!=='不適用'||p.chase||p.contact||!!p.record):true)
  const predicates:Record<string,(p:Person)=>boolean>={
    '全部':p=>!p.closed||p.attention||tickets&&p.chase,
    '已取消':p=>p.row[2]==='已取消','已退回':p=>p.row[2]==='已退回',
    '待核對':p=>p.review,'待購票':p=>p.ready,'訂票中':p=>p.booked&&!p.issued,
    '已購票':p=>p.issued,'異動追蹤':p=>p.chase,
    '調整待審':p=>!!p.stay?.pending,'取消待審':p=>p.row[2]==='取消待審',
    '待成組':p=>!!p.stay&&roomProgress(p.row[2],p.stay)==='待成組',
    '尚無配房紀錄':p=>!!p.stay&&roomProgress(p.row[2],p.stay)==='尚無配房紀錄','特殊需求':p=>!!table.needs?.[p.code]
  }
  const categories=['待聯絡','查原訂單','待同工核對','待追蹤異動','待補護照資料','待審核異動','待確認聯絡方式','已退件待補正','暫停或資格待確認']
  for (const task of categories) predicates[task]=p=>p.tasks.includes(task)
  const passportFilters:string[]=Object.values(passportLabels)
  const statusFor=(code:string)=>passportLabels[passportDisplay(documentsList.lookup(code))]
  for(const label of passportFilters)predicates[label]=p=>!!passports&&!p.closed&&statusFor(p.code)===label
  const includesGuest=(scope:string,status:string)=>scope==='全部'||scope===status
  const count=(id:string)=>list.filter(predicates[id]).length+guests.filter(p=>includesGuest(id,passportLabels[passportDisplay(p)])).length
  const statusOptions=passports?passportFilters.filter(label=>label!=='無法核對'||scope===label||count(label)):[]
  const active=categories.filter(k=>scope===k||list.some(predicates[k]))
  const choices=rooms?['全部','調整待審','尚無配房紀錄','待成組','取消待審','特殊需求']:tickets?['全部','異動追蹤','待核對','待購票',...active.filter(k=>k!=='待同工核對'),'訂票中','已購票']:['全部',...active,'已取消','已退回','特殊需求']
  const limit=rooms?choices.length:tickets?4:1+active.length
  const extra=choices.slice(limit).filter(k=>!overview||scope===k||list.some(predicates[k]))
  const org=useAffiliation(Object.values(table.affiliations??{}).flat(),verify,()=>{go(1);search(query)})
  const sizes=new Map<string,number>()
  if(rooms)for(const p of list){
    const id=p.stay?.groupId
    if(id)sizes.set(id,(sizes.get(id)??0)+1)
  }
  const words=normalize(term).split(/\s+/)
  function matches(p:Person){
    if(!words[0])return true
    const flight=p.row[3]
    const fields=[p.code,p.row[1],nameKey(p.row[1]),affiliation(table.affiliations?.[p.code]),p.stay?.room,p.stay?.groupId,p.stay?.pending?.groupId,groups.get(p.stay?.groupId??''),groups.get(p.stay?.pending?.groupId??''),flight,tr(flight),tr(annualFlightLabel(flight))].map(v=>normalize(v??''))
    return words.every(word=>fields.some(field=>field.includes(word)))
  }
  const members=term===query?list.filter(p=>predicates[scope](p)&&org.matches(table.affiliations?.[p.code])&&(!group||group===p.stay?.groupId)&&matches(p)):[]
  // Group participants belong only to the overview, never to ticket, room or finance inputs.
  const visitors=overview&&term===query&&!org.active&&!group?guests.filter(p=>
    includesGuest(scope,passportLabels[passportDisplay(p)])&&words.every(word=>[p.Name,nameKey(p.Name),p.Code,p.GroupLabel].some(value=>normalize(value).includes(word)))
  ).map(visitor=>({visitor,code:passportKey(visitor),row:[visitor.Code,visitor.Name],stay:undefined})):[]
  const results=[...members,...visitors]
  function family(p:typeof results[number]){
    return 'visitor' in p?p.visitor.GroupLabel:affiliation(table.affiliations?.[p.code])
  }
  if(sort==='有效同房組別')results.sort((a,b)=>(a.stay?.groupId??'~').localeCompare(b.stay?.groupId??'~','en')||a.code.localeCompare(b.code))
  else if(sort==='家族／家園')results.sort((a,b)=>family(a).localeCompare(family(b),'zh-TW')||a.code.localeCompare(b.code))
  else if(sort!=='原順序')results.sort((a,b)=>a.row[sort==='姓名'?1:0].localeCompare(b.row[sort==='姓名'?1:0],'zh-TW'))
  if(overview&&direction==='desc'&&sort!=='原順序')results.reverse()
  const pending=members.filter(p=>p.stay?.pending)
  const caseCount=pending.length&&pending.every(p=>table.stayCases?.[p.code])?
    new Set(pending.map(p=>table.stayCases![p.code])).size:0
  const pages=Math.max(1,Math.ceil(results.length/20)), visible=Math.min(page,pages)
  // The list may have been reordered or the previous task completed.
  // Only focus a uniquely matching row. A fee link must never fall back to another person.
  const [restoring,setRestoring]=useState(!!start)
  const unique=(code?:string)=>code && people.filter(p=>p.code===code).length===1 ? results.findIndex(p=>!('visitor' in p)&&p.code===code) : -1
  const anchor=restoring?unique(start?.code):-1
  const index=restoring && anchor<0 && !start?.external ? unique(start?.neighbor) : anchor
  const target=useRef<HTMLButtonElement>(null)
  const [unavailable,setUnavailable]=useState(!!start?.external && anchor<0)
  useLayoutEffect(()=>{
    if(!restoring)return
    if(position){position.jump=undefined;position.place=undefined}
    if(start?.external && initialTab!=='名單')onTab?.('名單')
    if(index>=0){
      const next=Math.floor(index/20)+1
      if(next!==visible){go(next);return}
      target.current?.focus()
    }
    setRestoring(false)
  },[position,restoring,index,visible,initialTab,onTab,start])
  function remember(p?:Person) {
    if(!position)return
    const i=p?results.indexOf(p):-1
    const neighbor=i<0?undefined:results[i+1]??results[i-1]
    position.place={tab,scope,sort,direction,group,page:visible,code:p?.code,neighbor:neighbor&&!('visitor' in neighbor)?neighbor.code:undefined,
      expires:Math.min(Date.parse(table.until),Date.now()+300000)}
  }
  const first=results[(visible-1)*20]
  const anchorCode=first&&!('visitor' in first)?first.code:undefined
  useLayoutEffect(()=>{
    function save(){
      if(!position || Date.parse(table.until)<=Date.now())return
      position.place={tab,scope,sort,direction,group,page:visible,query:term,code:anchorCode,
        expires:Math.min(Date.parse(table.until),Date.now()+300000)}
    }
    function hide(){if(document.hidden)save()}
    document.addEventListener('visibilitychange',hide,true)
    window.addEventListener('pagehide',save,true)
    return ()=>{
      document.removeEventListener('visibilitychange',hide,true)
      window.removeEventListener('pagehide',save,true)
    }
  },[position,tab,scope,sort,direction,group,visible,term,anchorCode,table.until])
  function details(p:Person,section='profile',records=false) {
    if(!person)remember(p)
    select(p.code);setDeskOpened(false);setPersonSection(section);setRecordOnly(records);setDraft(emptyNote)
  }
  function choose(next:Tab,choice='全部') {
    if (!annualRoomManagement && next==='住宿') return
    if(ticketDesk&&next!==tab){
      verify(()=>{
        setFilter('office')
        if(dirtyDesk.current){dirtyDesk.current=false;reloadRoster?.()}
        setUnavailable(false);setFocusCode(undefined);setTab(next);onTab?.(next);select(undefined)
      })
      return
    }
    verify(()=>{if(next!==tab&&dirtyDesk.current){dirtyDesk.current=false;reloadRoster?.()}setUnavailable(false);if(next!==tab){org.clear();setFocusCode(undefined)}setTab(next);onTab?.(next);filter(choice);go(1);select(undefined);search(query);onlyGroup('')})
  }
  function showGroup(id:string) {
    if (!annualRoomManagement) return
    verify(()=>{org.clear();setTab('住宿');onTab?.('住宿');onlyGroup(id);filter('全部');type('');search('');go(1);select(undefined)})
  }
  function reviewLabel(p:Person){
    if(!p.stay||p.restricted||!p.tasks.includes('待審核異動'))return
    if(p.row[2]==='取消待審')return '審核取消申請'
    if(p.row[2]==='重新報名待審')return '審核重新報名'
    if(p.row[2]==='待審查')return '審核報名申請'
    if(table.flightRequests?.[p.code]||p.row[4].includes('改自購待審'))return '審核機票異動'
    if(annualRoomManagement&&p.stay.pending)return '審核同房調整'
  }
  function action(p:Person) {
    if(p.closed&&!p.chase)return
    if(rooms)return p.stay?.pending?(['審核','original'] as const):undefined
    if(p.restricted)return
    const review=reviewLabel(p)
    if(review)return [review,'original'] as const
    if((scope==='已退件待補正'||scope==='待確認聯絡方式')&&p.stay&&p.tasks.includes(scope))return [scope==='已退件待補正'?'重開補件期限':'變更代填人','tools'] as const
    if(documents&&p.review&&(scope==='待同工核對'||scope==='待核對'))return ['核對','missing'] as const
    if(p.booked&&!p.issued)return [p.record?.kind==='order'?'查原訂單':'查看詳情','details'] as const
    if(p.trackable)return ['處理異動','details'] as const
    if(p.contact)return ['聯絡確認','details'] as const
    if(documents&&p.review)return ['核對','missing'] as const
    if(documents&&p.recheck)return ['核對異動資料','tickets'] as const
    if(p.waiting||p.chase)return ['查看詳情','details'] as const
    if(documents&&p.ready&&!overview)return ['開始訂票','tickets'] as const
  }
  function startBooking(p:Person){
    select(undefined)
    if(ticketDesk){
      setFilter('office')
      refocus(n=>n+1)
      setFocusCode(p.code)
      setTab('訂票')
      onTab?.('訂票')
    }
    else resolve('tickets',p.code)
  }
  function handle(p:Person){
    const task=action(p)
    if(task)verify(()=>{
      remember(p)
      if(task[1]==='details'){details(p);return}
      if(task[1]==='original'||task[1]==='tools'){
        if(p.stay){details(p);original(p.stay.entryId,p.code,task[1]==='tools')}
        return
      }
      select(undefined)
      if(task[1]==='tickets'){startBooking(p);return}
      resolve(task[1],p.code)
    })
  }
  function open(next:typeof mode) {
    if(tools.current)tools.current.open=false
    verify(()=>{
      if(next==='export'){
        // The authority check can overtake the debounced search; retain the typed filter.
        if(query!==term){search(query);go(1)}
      }else remember()
      panel(next)
    })
  }
  function canLeavePurchase(){
    return !purchaseDirty.current||window.confirm(tr('捨棄尚未儲存的購票資料？'))
  }
  function discard(){
    if(draft.text.trim()&&!window.confirm(tr('捨棄尚未儲存的備註？')))return false
    setDraft(emptyNote)
    return true
  }
  const close=()=>{
    if(person&&(!canLeavePurchase()||!discard()))return false
    if(person&&!tickets&&dirtyDesk.current){dirtyDesk.current=false;reloadRoster?.()}
    application?.close()
    select(undefined);panel(undefined)
    if(mode==='allocate') finishAllocation?.()
    return true
  }
  const withheld=person?.booked&&!person.issued&&person.record?.kind!=='order'
  const orderActions=person?.booked&&!person.issued&&!person.restricted&&person.record?.kind==='order'&&documents&&!needsOrderDecision(person.record)&&<>
    {(!overview||!ticketDesk)&&person.row[4]==='已交辦'&&!person.chase&&<Button onPress={()=>discard()&&verify(()=>startBooking(person))}>{tr(ticketDesk?'查看機票紀錄':'確認購票紀錄')}</Button>}
    {table.batchId&&canRelease&&<Button variant="ghost" onPress={()=>verify(()=>resolve('close',person.code))}>{tr(payment==='returned'?'查證原訂票作業已解除':'查證未購票')}</Button>}
  </>
  const searchLabel=tr('搜尋姓名、編號、購票方式、房號或組別')
  const actions=[
    ...(openTable?[{id:'missing',label:tr('補件與例外'),run:()=>{remember();openTable('missing')}}]:[]),
    ...(globalAdmin?[{id:'preview',label:tr('舊單對齊預覽'),run:()=>open('preview')}]:[]),
    {id:'hide',label:tr('隱藏名單'),run:hide}
  ]
  const officeActions=actions.map(({id,label,run})=><button key={id} onClick={run}>{label}</button>)
  function ticketExtra(p:Person){
    return {code:p.code,name:p.row[1],groups:table.affiliations?.[p.code],state:'blocked' as const,mine:false,tasks:p.tasks,
      status:p.ticket,blockedReason:ticketHold(p),open:(section='profile',records=false)=>verify(()=>details(p,section,records))}
  }
  const pendingReview=person&&reviewLabel(person)
  const summary=useRef<HTMLDivElement>(null)
  const wasManaging=useRef(false)
  useLayoutEffect(()=>{
    if(wasManaging.current&&!application)summary.current?.focus()
    wasManaging.current=!!application
  },[application])
  const profile=person&&<>
      <dl>
        {detailsFields.map(i=><div key={i}><dt>{tr(table.headers[i])}</dt><dd>{person.row[i]?.trim().replace(/^[-—]$/,'')||'—'}</dd></div>)}
        {companions.length>0&&<div><dt>{tr('一起報名')}</dt><dd>
          <ul className="annual-companions">{companions.map(p=><li key={p.code}>
            <button type="button" disabled={personBusy} onClick={()=>{
              if(!canLeavePurchase()||!discard())return
              verify(()=>{
                details(p)
                summary.current?.focus()
              })
            }}>{p.row[1]}{sameName(p)&&' · '+p.code}</button>
            <StatusBadge>{tr(p.row[2]==='已核准'?'已報名':p.row[2])}</StatusBadge>
          </li>)}</ul>
        </dd></div>}
        {table.needs?.[person.code]&&<div><dt>{tr("特殊需求")}</dt><dd>{table.needs[person.code]}</dd></div>}
        {table.emergencyContacts?.[person.code] && <><div><dt>{tr("緊急聯絡人")}</dt><dd>{table.emergencyContacts[person.code].name}</dd></div>
          <div><dt>{tr("緊急聯絡電話")}</dt><dd>{table.emergencyContacts[person.code].phone}</dd></div></>}
      </dl>
      {itinerary&&!person.closed&&!person.restricted&&table.participantRefs?.[person.code]&&
        <ItineraryDesk key={table.participantRefs[person.code].entryId+table.participantRefs[person.code].subjectId} {...itinerary} table={table} guests={documentsList.identities} filter="all" target={table.participantRefs[person.code]}/>}
      {!person.closed&&documentsList.detail(documentsList.lookup(person.code),setPersonBusy)}
      {person.tasks.length>0&&<p>{tr("待辦 · {0}", person.tasks.map(task=>tr(task)).join('、'))}</p>}

      <dl><div><dt>{tr("機票安排")}</dt><dd>{tr(annualFlightLabel(person.row[3]))}{person.row[3]!==person.ticket&&' · '+tr(annualFlightLabel(person.ticket))}</dd></div>
        {person.row[4]&&person.row[4]!=='不適用'&&person.row[4]!==person.ticket&&person.row[4]!=='已出票'&&(!table.participantRefs?.[person.code]?.ticketProgress||!/^已(交辦|出票)/.test(person.row[4]))&&<div><dt>{tr('目前狀態')}</dt><dd>{tr(person.row[4])}</dd></div>}
        {table.flightRequests?.[person.code]&&<div><dt>{tr("申請變更")}</dt><dd>{tr(annualFlightLabel(table.flightRequests[person.code]))}</dd></div>}
      </dl>
      {annualRoomManagement&&person.stay&&<><h4 className="annual-block-title">{tr('住宿')}</h4>
        <dl><div><dt>{tr('同房意願')}</dt><dd>{tr(stayChoices[person.stay.choice])}</dd></div>
          {person.stay.groupId&&<div><dt>{tr('有效同房組別')}</dt><dd>
            <button className="annual-group" onClick={()=>showGroup(person.stay!.groupId!)}>{groups.get(person.stay.groupId)}</button>
          </dd></div>}
          {person.stay.pending&&<div><dt>{tr("同房調整待審")}</dt><dd>{tr(stayChoices[person.stay.pending.choice])}{roomIntentLabel(person.stay.pending,tr)} {person.stay.pending.groupId&&groups.get(person.stay.pending.groupId)}</dd></div>}
          <div><dt>{tr('逐晚配房紀錄')}</dt><dd>{person.stay.room||tr('尚無配房紀錄')}</dd></div>
        </dl></>}
      {purchase?.payment(person.code,close)}
      {(person.booked&&!person.issued&&(['unknown','outstanding','returned'].includes(payment??'')||person.chase)||
        person.chase&&(person.changed||person.booked)||person.review&&!documents||person.contact&&!person.record||withheld)&&
      <div className="annual-callout">
      {person.booked&&!person.issued&&<>
        {payment==='unknown'&&<p role="status">{tr('票款尚未核對，請先查帳再解除訂票。')}
          {journal?.error&&<Button isDisabled={!!journal.delay} onPress={journal.retry}>{tr('重新查詢票款')}</Button>}</p>}
        {payment==='outstanding'&&<p>{tr('已登記扣款，請核對原訂單及購票狀態。款項未退清前請勿解除訂票。')}</p>}
        {payment==='returned'&&<p>{tr('已登記過扣款，平台已全退。仍須查證原訂單已解除且沒有有效機票。')}</p>}
      </>}
      {(person.chase&&(person.changed||person.booked))&&<p role="alert">{tr("交付後資料有異動，請停用舊檔。")}</p>}
      {person.review&&!documents&&<p>{tr('請其他有權同工核對')}</p>}
      {person.contact&&!person.record&&<p>{tr('請聯絡本人確認購票方式，未確認前請勿代訂。')}</p>}
      {withheld&&<p>{tr('這筆訂票目前僅供查看，請其他有權同工核實原訂單。')}</p>}
      {person.booked&&!person.issued&&person.chase&&<p>{tr('請查證原訂單。若已付款或已購票，請聯絡平台處理變更，不可重複下單。')}</p>}
      </div>}
      {!person.restricted&&person.record&&(person.contact||person.booked&&!person.issued)&&followUp?followUp(person.code,person.record,orderActions,canRelease):orderActions}
      {person.follow&&person.trackable&&track?.(person.follow)}
      <footer>
        {documents&&person.review&&!person.restricted&&<Button onPress={()=>discard()&&verify(()=>resolve('missing',person.code))}>{tr('核對護照')}</Button>}
        {(!overview||!ticketDesk)&&documents&&person.recheck&&<Button onPress={()=>discard()&&verify(()=>startBooking(person))}>{tr('核對異動資料')}</Button>}
      </footer>
  </>
  function section(key:string,label:string,content:ReactNode){
    const expanded=key===personSection
    return <section className="person-section">
      <button type="button" aria-expanded={expanded} disabled={personBusy} onClick={()=>{
        if(!canLeavePurchase())return
        if(key!=='profile')setDeskOpened(true)
        setPersonSection(expanded?'':key)
      }}>{tr(label)}<ChevronDown size={16} aria-hidden/></button>
      {expanded&&content}
    </section>
  }
  const activePanel=person?{
    code:person.code,tab:personSection,target:personSection==='ticket'?slot:personSection==='notes'?notesSlot:null,recordOnly,
    purchaseDirty,draft,change:setDraft,saved:()=>setDraft(emptyNote),setBusy:setPersonBusy,leave:close,openTickets:()=>{if(discard())verify(()=>startBooking(person))},
  }:undefined
  return <div className="annual-desk">
    <div className="annual-nav"><AnnualTabs tab={tab} choose={choose}
      fees={fees?()=>verify(()=>fees(table)):undefined} edit={edit?()=>verify(edit):undefined}/>
    {!overview&&!(tickets&&ticketDesk)&&<details ref={tools}><summary>{tr('更多')}</summary><div>
      {officeActions}
      {canExport&&<RosterExport open={()=>open('export')}/>}
    </div></details>}</div>
    {person&&!tickets&&ticketDesk&&deskOpened&&<PersonPanel.Provider value={activePanel}>
      <TicketRoster.Provider value={{extras:[ticketExtra(person)],payers:purchase?.payers,payerPanel:purchase?.payerPanel}}>
        {ticketDesk(close,person.code,undefined,()=>{dirtyDesk.current=true})}
      </TicketRoster.Provider>
    </PersonPanel.Provider>}
    {tickets&&ticketDesk&&itinerary&&<div className="annual-shortcuts" role="group" aria-label={tr('購票方式')}>
      {Object.entries({office:'辦公室代訂',all:'全部',overseas:'海外',special:'特殊狀況'}).map(([id,label])=>
        <button key={id} aria-pressed={itineraryFilter===id} onClick={()=>verify(()=>setFilter(id))}>{tr(label)}</button>)}
    </div>}
    {journeys?<ItineraryDesk key={itineraryFilter} {...itinerary} table={table} guests={documentsList.identities} loading={documentsList.loading} filter={itineraryFilter}/>:tickets&&ticketDesk?<TicketRoster.Provider value={{ticketPosition,flightSlot:actionsTarget,officeActions:canExport?[...actions,{id:'export',label:tr('匯出名單'),run:()=>open('export')}]:actions,payers:purchase?.payers,accounts:purchase?.panel,payerPanel:purchase?.payerPanel,extras:list.map(ticketExtra)}}>
      <PersonPanel.Provider value={activePanel}>
        {ticketDesk(()=>choose('名單'),undefined,focusCode,()=>{dirtyDesk.current=true},intent)}
      </PersonPanel.Provider>
    </TicketRoster.Provider>:<>
    {rooms&&<div className="annual-tools">
    {rooms&&<div className="toolbar-actions"><Button variant="secondary" onPress={()=>{remember();reviewRooms()}}>{tr("同房審核")}</Button>{allocation&&<Button onPress={()=>open('allocate')}>{tr("安排房間")}</Button>}</div>}
</div>}
    {overview&&overseas&&<OverseasLinks {...overseas}/>}
    {overview&&!person&&!guest&&documentsList.message}
    <div className="list-toolbar annual-query"><AnnualSearch filtered={overview?!!org.active||scope!=='全部'||sort!=='原順序':undefined} label={searchLabel} placeholder={tr('搜尋姓名或編號')}
      value={query} onValueChange={v=>{setUnavailable(false);type(v);verify(()=>{search(v);go(1)},250)}}>
      {table.affiliations&&org.fields}
      {overview&&<Select hideLabel label={tr('篩選報名與待辦')} selectedKey={scope} onSelectionChange={key=>choose(tab,key)}
        items={['全部',...active,...extra,...statusOptions].map(id=>({
          id,label:(passportFilters.includes(id)?tr('護照')+' · ':'')+tr(id)+' · '+count(id)
        }))}/>}
      {!overview&&extra.length>0&&<Select hideLabel label={tr('其他篩選')} selectedKey={extra.includes(scope)?scope:'全部'} onSelectionChange={key=>choose(tab,key)}
        items={[{id:'全部',label:tr('其他篩選')},...extra.map(id=>({id,label:tr('{0} · {1} 人',tr(id),list.filter(predicates[id]).length)}))]}/>}
      <Select hideLabel label={tr('排序')} selectedKey={sort} onSelectionChange={v=>verify(()=>{order(v);setDirection('asc');go(1);search(query)})}
        items={['原順序','姓名','編號','有效同房組別',...(table.affiliations?['家族／家園']:[])].map(id=>({id,label:tr(id)}))}/>
      </AnnualSearch>
      {overview&&<>
        <div className="annual-ops">
          {canExport&&<Button variant="secondary" aria-haspopup="dialog" aria-label={tr('匯出名單')} onPress={()=>open('export')}><Download size={16} aria-hidden/><span className="annual-export-label">{tr('匯出名單')}</span></Button>}
          <AnnualMore items={actions}/>
        </div>
        <AppliedFilters items={[
          [[org.family,org.home].filter(Boolean).join('／'),()=>verify(()=>{org.clear();go(1)})],
          [scope==='全部'?'':tr(scope),()=>choose(tab,'全部')],
          [sort==='原順序'?'':tr(sort)+(direction==='asc'?' ↑':' ↓'),()=>verify(()=>{order('原順序');setDirection('asc');go(1)})]
        ]} clear={()=>verify(()=>{org.clear();type('');search('');filter('全部');order('原順序');setDirection('asc');go(1);setUnavailable(false)})}/>
      </>}
    </div>
    {!overview&&<div className="annual-shortcuts">{choices.slice(0,limit).map(k=><button key={k} aria-pressed={scope===k} onClick={()=>choose(tab,k)}>{tr(k)} <b>{list.filter(predicates[k]).length}</b></button>)}

    {rooms&&<details className="annual-guide"><summary>{tr('配房說明')}</summary>
      {tr("同房意願含仍有效的取消待審者。未查詢當晚配房前，實配人數未知。房號僅列已正式配房的日期。請到「安排房間」逐晚確認資格及床位。")}
    </details>}
    </div>}
    {group&&<p className="annual-filter">{tr('有效同房組別')} {groups.get(group)} · {tr('整組 {0} 人，本次符合 {1} 人',sizes.get(group)??0,results.length)}
      <Button variant="ghost" onPress={()=>showGroup('')}>{tr('清除組別篩選')}</Button></p>}
    {(query||org.active)&&term===query&&<small className={overview?'annual-sr-count':'annual-hint'} role="status">{tr('符合 {0} 人',results.length)}</small>}
    {rooms&&caseCount>0&&<p>{tr("同房調整待審 {0} 件，涉及 {1} 人", caseCount, pending.length)}</p>}
    {unavailable&&<p role="alert">{tr('該筆狀態或權限已變更，請重新查詢。')}</p>}
    {purchase?.panel}
    <AnnualMatrix sort={sort} direction={direction} onSort={key=>verify(()=>{
      order(key);setDirection(key===sort&&direction==='asc'?'desc':'asc');go(1);search(query)
    })} footer={<>
    {overview&&documentsList.loading&&<p role="status">{tr('讀取中…')}</p>}
    {!results.length&&!(overview&&(documentsList.loading||documentsList.message))&&<p role="status">{term!==query?tr("搜尋中…"):tr("目前沒有符合的人員。")}{tab!=='名單'&&<button onClick={()=>verify(()=>{org.clear();type('');search('');onlyGroup('');filter('全部');setTab('名單');onTab?.('名單');setUnavailable(false);go(1)})}>{tr("查全場名單")}</button>}</p>}
    {results.length>5&&purchase?.continueBelow}
    <PaginationBar page={visible} totalPages={pages} countLabel={results.length+' ' + tr("人")} labels={{previous:tr("上一頁"),next:tr("下一頁")}} onPageChange={n=>verify(()=>go(n))}/>
    </>} overview={overview} className={[overview?`annual-overview${fees?'':' without-fees'}`:'',table.affiliations?'with-org':''].join(' ')} headers={overview?
      ['姓名／編號','家族／家園','報名','護照','機票','住宿',...(fees?['費用']:[])].map(k=>tr(k)):[
      tr('姓名／編號'),...(table.affiliations?[tr('家族／家園')]:[]),tr(rooms?'同房意願':'購票方式'),
      tr(rooms?'逐晚配房紀錄':'目前進度'),tr(rooms?'特殊需求':purchase?'票款':'住宿安排'),tr('下一步')
    ]}>
    {results.slice((visible-1)*20,visible*20).map(p=>{
      if('visitor' in p){
        const v=p.visitor
        return <tr key={p.code}>
          <td><button className="annual-name" aria-haspopup="dialog" onClick={()=>verify(()=>selectGuest(p.code))}>{v.Name}<small>{v.Code}</small></button></td>
          <td>{v.GroupLabel}</td><td>{tr('海外團體')}</td>
          <td data-label={tr('護照')}>{tr(passportLabels[passportDisplay(v)])}</td>
          <td>{v.TicketProgress ? tr(progressLabels[v.TicketProgress]) : '—'}</td><td>—</td>{fees&&<td>—</td>}
        </tr>
      }
      const {row,code,stay}=p
      const primary=action(p)
      const tasks=p.tasks.filter(task=>task!==p.ticket)
      const requested=stay?.pending
      const name=<button className="annual-name" ref={results[index]===p?target:undefined} aria-haspopup="dialog" onClick={()=>verify(()=>details(p))}>
          {row[1]}<small>{code} {minor(table.ages?.[code])}</small>
          {sameName(p)&&<small data-attention="true">{tr('同名 · 請核對編號')}</small>}
          {!overview&&row[2]!=='已核准'&&<small data-attention="true">{tr(row[2])}</small>}
        </button>
      if(overview){
        const passport=p.tasks.includes('待補護照資料')?(p.row[4]==='待補照片'?'待補照片':'待補件'):p.review?'待同工核對':p.changed?'資料有異動':
          ['已核對','資料齊備','不適用'].includes(row[4])?row[4]:'—'
        return <tr key={code}>
          <td>{name}</td>
          <td>{affiliation(table.affiliations?.[code])||'—'}</td>
          <td>{tr(row[2]==='已核准'?'已報名':row[2])}
            {reviewLabel(p)&&<button className="annual-action" onClick={()=>handle(p)}>{tr(reviewLabel(p)!)}</button>}</td>
          <td data-label={tr('護照')}>{passports&&!p.closed?<>{documentsList.loading?'…':tr(statusFor(code))}
            {['待同工核對','資料有異動','已核對'].includes(passport)&&<small>{tr(passport)}</small>}</>:tr(passport)}</td>
          <td><StatusBadge tone={p.issued?'success':p.ticket==='待購票'||p.tasks.includes(p.ticket)?'warning':'neutral'}>{tr(annualFlightLabel(p.ticket))}</StatusBadge>
            {tasks.filter(t=>!['待審核異動','待補護照資料','待同工核對'].includes(t)).map(t=><small key={t}>{tr(t)}</small>)}</td>
          <td>{stay?.room||'—'}{stay?.pending&&<small>{tr('同房調整待審')}</small>}</td>
          {fees&&<td>{tr(balances?.get(code)??'—')}</td>}
        </tr>
      }
      return <div className="annual-line" key={code}>
        {purchase?<div className="ticket-passenger">{purchase.checkbox(code)}{name}</div>:name}
        {table.affiliations&&<span data-label={tr('家族／家園')}>{affiliation(table.affiliations[code])||'—'}</span>}
        {rooms?<span data-label={tr('同房意願')}>
          {!stay?'—':<>
          {stay.groupId?<button className="annual-group" onClick={()=>showGroup(stay.groupId!)}>{groups.get(stay.groupId)}</button>:
            tr(stay.choice==='office'?'由辦公室安排':'待成組')}
          {stay.groupId&&<small>{tr('同房意願整組 {0} 人',sizes.get(stay.groupId)??0)}</small>}
          {stay.choice!=='office'&&<small>{tr(stayChoices[stay.choice])}</small>}
          {requested&&<small className="annual-pending">{tr('申請改為')} {tr(stayChoices[requested.choice])}{roomIntentLabel(requested,tr)} {requested.groupId&&<span>{groups.get(requested.groupId)}</span>}</small>}
          </>}
        </span>:<span data-label={tr('購票方式')}>
          {tr(annualFlightLabel(row[3]||'—'))}
        </span>}
        {rooms?<span data-label={tr('逐晚配房紀錄')} data-attention={!!requested||row[2]==='取消待審'}>
          {stay?tr(roomProgress(row[2],stay)):'—'}{stay?.room&&<small className="annual-room">{stay.room}</small>}
        </span>:<span data-label={tr('目前進度')}>
          <StatusBadge tone={p.issued?'success':p.ticket==='待購票'||p.tasks.includes(p.ticket)?'warning':'neutral'}>{tr(annualFlightLabel(p.ticket))}</StatusBadge>
          {tasks.map(task=><StatusBadge key={task} tone="warning">{tr(task)}</StatusBadge>)}
          {(p.record?.outcome==='paid'||p.record?.outcome==='issued')&&<small>{tr(caseLabels[p.record.outcome])}</small>}
          {table.flightRequests?.[code]&&<small>{tr("申請改為{0}", tr(annualFlightLabel(table.flightRequests[code])))}</small>}
        </span>}
        <span className={rooms&&!table.needs?.[code]?'empty-need':undefined} data-label={tr(rooms?'特殊需求':purchase?'票款':'住宿安排')}>
          {rooms?(table.needs?.[code]?tr("有需求"):'—'):purchase?null:stay?stay.room||tr(roomProgress(row[2],stay)):'—' }
          {purchase?.summary(code)}
          {!rooms&&stay?.pending&&<small>{tr("同房調整待審")}</small>}
        </span>
        {primary?<button className={primary[0]==='查看詳情'?'annual-action annual-view':'annual-action'} onClick={()=>handle(p)}>{tr(primary[0])}</button>:
          <button className="annual-action annual-view" onClick={()=>verify(()=>details(p))}>{tr('查看詳情')}</button>}
      </div>
    })}
    </AnnualMatrix>
    </>}
    {guest&&<Sheet title={guest.Name} code={guest.Code} busy={personBusy} close={()=>selectGuest(undefined)}>
      <p>{tr('海外團體')} · {guest.GroupLabel}</p>
      {itinerary&&<ItineraryDesk key={passportKey(guest)} {...itinerary} table={table} guests={documentsList.identities} filter="all" target={{entryId:guest.Entry,subjectId:guest.Subject}}/>}
      {documentsList.detail(guest,setPersonBusy)}
    </Sheet>}
    {person&&<Sheet title={person.row[1]} code={person.code} busy={personBusy||application?.busy} close={close}>
      <div className="person-summary" ref={summary} tabIndex={-1}><h4>{tr('報名狀態')}</h4>
        <StatusBadge>{tr(person.row[2]==='已核准'?'已報名':person.row[2])}</StatusBadge>
      </div>
      {application?application.content:<>
        {pendingReview&&<div className="person-review"><Button onPress={()=>canLeavePurchase()&&discard()&&verify(()=>original(person.stay!.entryId,person.code))}>{tr(pendingReview)}</Button></div>}
        {ticketDesk?<>
          {section('profile','個人資料',profile)}
          {(person.row[4]!=='不適用'||person.booked||personSection==='ticket')&&section('ticket','訂票資料',<div ref={setSlot}/>)}
          {section('notes','同工備註',<div ref={setNotesSlot}/>)}
        </>:profile}
        {!pendingReview&&person.stay&&!person.closed&&!person.restricted&&
          (person.row[3]==='請辦公室協助訂票'||person.row[3]==='辦公室代訂'||!person.code.endsWith('-01')||person.tasks.includes('已退件待補正'))&&
          <div className="person-actions">
            <Button variant="ghost" onPress={()=>canLeavePurchase()&&discard()&&verify(()=>{
              setPersonSection('profile');original(person.stay!.entryId,person.code,true)
            })}>{tr('更多操作')}</Button>
          </div>}
      </>}
    </Sheet>}
    {preview&&<Sheet title={tr("舊單對齊預覽")} close={close}>
      <AlignmentPreview table={table} inspect={inspectAlignment}/>
    </Sheet>}
    {mode==='export'&&canExport&&<AnnualWorkbookDialog workbook={workbook} legacyDownload={download}
      legacyDescription={tr(passports?"完整 Excel 包含會員報名 {0} 人及可訂票者的護照資料，不含海外團體，不套用目前篩選。":"完整 Excel 包含全場 {0} 人及可訂票者的護照資料，不套用目前篩選。", people.length)}
      close={()=>panel(undefined)}/>}
    {mode==='allocate'&&<Sheet title={tr("安排房間")} close={close} busy={assigning}>{allocation?.(setAssigning)}</Sheet>}
  </div>
}
