import {OfficeClock} from './office-session'
import {registrationFailureStatus} from './registration-receipts'
import {missingFares,receiptLeg,type Direction} from './ticket-receipt'
import {flightLabel} from './flight-designator'
import {Airline} from './TicketFlights'
import {annualPage} from './annual-table-size'
import {AnnualTable,AnnualTableToolbar,AnnualActionHeader,AnnualActionCell} from './AnnualTable'
import {AnnualPagination} from './AnnualPagination'
import {uniqueAnnualNames} from './annual-names'
import {useContext,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {AlertDialog,Button,Checkbox,Modal,Select,SortableColumnHeader} from '@hallelujahhomechurch/ui'
import {Download} from 'lucide-react'
import {ItineraryForm,type BatchDraft} from './ItineraryForm'
import {useTicketPurchases} from './fees/useTicketPurchases'
import {passportDisplay, passportLabels} from './passport-status'
import {StatusBadge} from '../../components/StatusBadge'
import {useStaffCopy} from '../../preferences/staff-copy'
import {EmergencyContact} from './EmergencyContact'
import {type DeskAction,AnnualCellLoading,AnnualLoading,AnnualMore,AnnualUpdating} from './AnnualControls'
import {AnnualStaySummary} from './AnnualStaySummary'
import {annualRoomManagement} from './annual-room-feature'
import {canRejectStay} from './annual-stay'
import {verifyingParticipant,verifyingLabel} from './office-rows'
import {classify} from './annual-queue'
import {AnnualTabs} from './AnnualTabs'
import {AnnualWorkspace} from './annual-context'
import {AnnualColumns,Sheet} from './AnnualGrid'
import {AnnualSearch,AppliedFilters} from './AnnualSearch'
import {OverseasLinks} from './OverseasLinks'
import {useAnnualRoster,type Person} from './usePassports'
import {useRosterBalancesState} from './fees/useRosterBalances'
import {affiliation,homes,minor} from './Affiliation'
import {PersonPanel,RegistrationTools,TicketRoster} from './ticket-roster'
import {keyOf,exportTrips,arrangement,commonDirections} from './itinerary'
import {actionLabel,canRegisterInOffice,ticketRestriction,methods,progressLabels,useRegistrations,type Registration} from './annual-registration'
import type {TicketProgress} from './ticket-progress'
import {TicketRegistrationDialog,type TicketWork} from './TicketRegistrationDialog'
import {CopyField} from './PassportNameRows'
import {formatPayerLabel} from './TicketSelectors'
import type {AnnualOfficeProps} from './AnnualOffice'
import {AnnualWorkbookDialog} from './AnnualWorkbookDialog'
import './annual-people.css'

const tabs=['個人','護照','機票'] as const
type Section=typeof tabs[number]
type Props=AnnualOfficeProps&Required<Pick<AnnualOfficeProps,'itinerary'>>
type Participant={id:string;name:string;verifying:boolean;code:string;group:string;row?:string[];doc?:Person;trip?:Registration;english:string;cells:Record<string,string>}
const columns=['訂票方式','機票','護照','護照英文姓','護照英文名','航班','購票日期','票款（NT$）','訂位代號（PNR）','購票平台／訂單','付款人','電子機票號碼']
const defaults=['付款人','電子機票號碼']
const preference='hhc.admin.annual.ticket.hidden.v2'
function readColumns(){
  try{
    const saved=localStorage.getItem(preference)
    if(saved){
      const list=JSON.parse(saved)
      if(Array.isArray(list))return columns.filter(c=>list.includes(c))
    }
    const old=JSON.parse(localStorage.getItem('hhc.admin.annual.ticket.hidden.v1')??'null')
    if(Array.isArray(old))return ['航班／航段','購票進度','日期／交易','付款資訊','票款 (NT$)','PNR／電子票號','平台／訂單','PNR／電子票號']
      .flatMap((k,i)=>old.includes(k)?[columns[[5,1,6,10,7,8,9,11][i]]]:[])
  }catch{/* Private browsing may disable storage. */}
  return defaults
}
function passport(p?:Person){
  return p ? passportLabels[passportDisplay(p)] : ''
}
function ticketCells(p:Registration|undefined,payers:Map<string,string>,tr:(s:string)=>string, fallback?:TicketProgress){
  const lines=p?.legs??[]
  const purchases=p?.sharedPurchase?lines.slice(0,1):lines
  const total=purchases.reduce((sum,l)=>sum+(l.amount??0),0)
  const progress=p?.progress??fallback
  return {
    機票:progress&&Object.hasOwn(progressLabels,progress)?progressLabels[progress]:'',
    訂票方式:p?arrangement(p)??methods[p.mode]:'',
    航班:lines.map(l=>l.flight).join('\n'),
    購票日期:purchases.map(l=>l.purchaseDate||'—').join('\n'),
    '票款（NT$）':total?total.toLocaleString('zh-TW'):lines.length?'—':'',
    '訂位代號（PNR）':lines.map(l=>l.bookingCode||'—').join('\n'),
    '購票平台／訂單':purchases.map(l=>[l.platform,l.order].filter(Boolean).join('／')||'—').join('\n'),
    付款人:purchases.map(l=>formatPayerLabel(l.payer,payers,tr)).join('\n'),
    電子機票號碼:lines.map(l=>l.ticketNumber||'—').join('\n'),
  }
}
type BatchBill={targets:Direction[];original?:string}
export type PeoplePosition={
  batch?:{keys:string[];bill?:BatchBill;work:BatchDraft}
  selection:Map<string,string|undefined>
  cursor?:{start:number;end:number}
  expires:number; query:string; filters:Record<string,string>; sort:{field:string;asc:boolean}; page:number
  tab:'名單'|'訂票'; focus:string; section:Section; note?:typeof emptyNote; revision?:string
  top:number; left:number; gridTop:number; panelTop:number; editor?:{id:string;scope:string;work?:TicketWork}
}

function batchKey(p:Registration){
  return JSON.stringify([keyOf(p),p.revision,editScope(p),p.sharedRefs,p.restriction,p.hasDraft,p.emptyDraft])
}
function editScope(p:Registration){
  return JSON.stringify([p.mode,p.canChooseArrangement,p.paymentRestricted,p.canEdit,p.canCompleteMissingLeg,p.canCorrectLeg,p.canAddLeg,p.canRegister,p.sharedPurchase,p.legs.map(l=>[l.direction,l.selfArranged])])
}

const emptyNote={text:'',correction:'new'}
export function AnnualPeople({documents,readContact,revoked,position,table,passports,overseas,itinerary,ticketDesk,verify,workbook,hide,original,application,reviewRooms,allocation,finishAllocation}:Props){
  const tr=useStaffCopy()
  const {initialTab,onTab,fees,openSettings,openLateRegistration}=useContext(AnnualWorkspace)
  const enabled=!!(ticketDesk&&documents&&itinerary.event.ticketRegistrationEnabled&&(!itinerary.event.boundAnnualOffice||itinerary.event.itineraryEnabled))
  const [tab,setTab]=useState<'名單'|'訂票'>(enabled&&initialTab==='訂票'?'訂票':'名單')
  const capture=useRef<() => TicketWork | undefined>(null)
  const [resume,setResume]=useState<TicketWork>()
  const panel=useRef<HTMLDivElement>(null)
  const [rooms,setRooms]=useState<boolean>(enabled&&annualRoomManagement&&initialTab==='住宿')
  const [assigning,allocate]=useState(false)
  const tickets=enabled&&tab==='訂票'&&!rooms
  const [draft,change]=useState(emptyNote)
  const docs=useAnnualRoster(passports,table,true,revoked)
  const service=useRegistrations(itinerary,table,docs.identities,docs.loading||!enabled,()=>{
    if(position)delete position.people
    setResume(undefined)
    change(emptyNote)
  },revoked)
  const {statuses:balances,loading:balancesLoading,retry:retryBalances}=useRosterBalancesState(table,tab==='名單')
  const [compact,setCompact]=useState(()=>window.matchMedia?.('(max-width: 640px)').matches??false)
  const [ticketActions,setTicketActions]=useState<DeskAction[]>([])
  useLayoutEffect(()=>{
    const media=window.matchMedia?.('(max-width: 640px)')
    if(!media)return
    const update=()=>setCompact(media.matches)
    update()
    media.addEventListener?.('change',update)
    return ()=>media.removeEventListener?.('change',update)
  },[])
  const [ticketDeskLoading,setTicketDeskLoading]=useState(false)
  const [ticketHidden,hideTickets]=useState(readColumns)
  const [overviewHidden,hideOverview]=useState<string[]>([])
  const hidden=tickets?ticketHidden:overviewHidden
  const [columnsOpen,configure]=useState(false)
  const [query,search]=useState('')
  const [filters,filter]=useState<Record<string,string>>({})
  const [sort,order]=useState({field:'',asc:true})
  const [page,setPage]=useState(1)
  const [selection,setSelection]=useState(new Map<string,string|undefined>())
  const [batch,group]=useState<Registration[]>()
  const [bill,setBill]=useState<BatchBill>()
  const batchCapture=useRef<BatchDraft>(null)
  const [batchResume,resumeBatch]=useState<BatchDraft>()
  function openBatch(rows:Registration[],targets?:Direction[],original?:string){
    report('');setPosted('');tell('')
    resumeBatch(undefined)
    setBill(targets?{targets,original}:undefined)
    group(rows)
  }
  function openReceipt(ref:string){
    const rows=[...trips.values()].filter(p=>receiptLeg(p,ref))
    if(rows.length<2||rows.some(p=>p.hasDraft&&!p.emptyDraft||p.paymentRestricted||p.restriction)){tell('共同交易尚有草稿或資料待核對。');return}
    openBatch(rows,rows.map(p=>receiptLeg(p,ref)!),ref)
  }
  const [batchError,report]=useState('')
  const [focus,inspect]=useState('')
  const [section,choose]=useState<Section>('個人')
  const [startDirection,setStartDirection]=useState<'out'|'back'>()
  const [dialog,open]=useState<Registration>()
  const [ticketOpsSlot,setTicketOpsSlot]=useState<HTMLDivElement|null>(null)
  const journal=useTicketPurchases(tickets||dialog?.mode==='office',table,verify)
  const payers=new Map(journal?.payers)
  for(const code of journal?.advances??[])payers.set(code,tr('外部代墊人'))
  useLayoutEffect(()=>{
    if(!service.data){open(undefined);group(undefined);setSelection(new Map())}
  },[service.data])
  const [busy,working]=useState(false)
  const [exportOpen,setExportOpen]=useState(false)
  const canExport=!!(workbook?.download||workbook?.getStatus)
  const [notice,tell]=useState('')
  const [posted,setPosted]=useState('')
  const [notes,target]=useState<HTMLDivElement|null>(null)
  const [discard,askDiscard]=useState<{trip?:Registration}>()
  const dirty=useRef(false)
  const anchor=useRef<HTMLElement|null>(null)
  const grid=useRef<HTMLTableElement|null>(null)
  function go(next:number){
    const body=grid.current?.parentElement
    if(body)body.scrollTop=0
    setPage(next)
  }
  const trips=new Map((service.data?.rows as Registration[]|undefined)?.map(p=>[keyOf(p),p]))
  function registration(code:string,row?:string[]){
    if(!row)return '海外團體'
    const review=table.participantRefs?.[code]?.review
    if(review==='flight'||table.flightRequests?.[code])return '機票變更待審'
    if(review==='append')return '追加家屬待審'
    if(row[2]==='已核准'&&table.stays?.[code]?.pending)return '同房調整待審'
    return row[2]==='已核准'?'已報名':row[2]
  }
  const waiting=(p:Participant)=>['待審查','取消待審','重新報名待審','追加家屬待審','機票變更待審','同房調整待審'].includes(p.cells.報名)
  function participant(id:string,code:string,name:string,group:string,doc?:Person,row?:string[]):Participant{
    const trip=trips.get(id)
    const verifying=!!row&&verifyingParticipant(table,code,row[2])
    if(verifying&&row)row=row.with(2,verifyingLabel)
    const parts=doc?.NameParts
    const english=doc?.EnglishName||''
    const age=minor(table.ages?.[code])
    const title=name+(age?`（${age}）`:'')
    return {id,name:title,code,group,doc,row,trip,english,cells:{
      人員:title,報名:registration(code,row),'家園':group,護照:passport(doc),
      護照英文姓:parts?.blank==='family'?tr('已確認留空'):parts?.surname??'',
      護照英文名:parts?.blank==='given'?tr('已確認留空'):parts?.givenNames??'',
      護照英文姓名:english,住宿:row?[table.stays?.[code]?.room,table.stays?.[code]?.pending&&tr('同房調整待審')].filter(Boolean).join(' · '):'',費用:balances?.get(code)??'',...ticketCells(trip,payers,tr,table.participantRefs?.[code]?.ticketProgress??doc?.TicketProgress),
    },verifying}
  }
  const people=table.rows.map(row=>{
    const code=row[0],ref=table.participantRefs?.[code]
    return participant(ref?keyOf(ref):code,code,row[1],affiliation(table.affiliations?.[code]),docs.lookup(code),row)
  })
  for(const [id,p] of docs.groups)people.push(participant(id,p.Code,p.Name,'',p))
  const rawName=(p:Participant)=>p.row?.[1]??p.doc?.Name??''
  const unique=uniqueAnnualNames(people.map(rawName))
  const availableColumns=tickets?columns:['報名','家園',...(documents?['護照英文姓','護照英文名']:[]),...(enabled?['訂票方式','航班','機票']:[]),...(documents?['護照']:[]),...(table.stays?['住宿']:[]),...(fees?['費用']:[])]
  const headings=['人員',...availableColumns.filter(k=>!hidden.includes(k))]
  const pending=new Map(people.filter(waiting).map(p=>{
    const ref=table.participantRefs?.[p.code]
    return [ref?.review==='entry'?ref.entryId:p.id,p.cells.報名] as const
  }))
  const term=query.trim().normalize('NFKC').toLowerCase()
  const statuses=[...new Set(['已報名',...people.map(p=>p.cells.報名).filter(v=>v&&v!=='報名')])]
  const status=statuses.includes(filters.報名)?filters.報名:'已報名'
  const homeOptions=[...new Set(table.rows.flatMap(([code])=>homes(table.affiliations?.[code])))].sort()
  function matchesRegistration(p:Participant){
    if(tickets)return !p.row||!['已取消','已退回'].includes(p.row[2])
    if(filters.待處理)return waiting(p)
    if(status==='海外團體')return !p.row
    return !!p.row&&p.cells.報名===status
  }
  const matches=people.filter(p=>{
    if(!matchesRegistration(p))return false
    if(filters.家園&&(!p.row||!homes(table.affiliations?.[p.code]).includes(filters.家園)))return false
    if(filters.訂票方式&&p.cells.訂票方式!==filters.訂票方式)return false
    return [p.code,p.english,p.doc?.GroupLabel??'',...Object.values(p.cells)].some(s=>s.normalize('NFKC').toLowerCase().includes(term))
  })
  const ticketMatches=matches.filter(p=>(!filters.護照||p.cells.護照===filters.護照)&&(!filters.待補票款||missingFares(p.trip).length))
  const results=ticketMatches.filter(p=>!filters.機票||p.cells.機票===filters.機票)
  if(sort.field)results.sort((a,b)=>(sort.asc?1:-1)*a.cells[sort.field].localeCompare(b.cells[sort.field],'zh-TW',{numeric:true}))
  const {pages,current,rows}=annualPage(results,page)
  const person=people.find(p=>p.id===focus)
  const pendingStay=person?.row&&table.stays?.[person.code]?.pending
  const editing=dialog&&people.find(p=>p.id===keyOf(dialog))
  const action=actionLabel(person?.trip)
  // The session owns only this short-lived position. Rehydrate from newly authorized rows.
  const session=useContext(OfficeClock)
  const suspend=useEffectEvent(()=>{
    if(!position || position.people||rooms||application)return
    const expires=Math.min(Date.parse(table.until),service.data?Date.parse(service.data.until):Infinity,Date.now()+300000)
    if(!(expires>Date.now()))return
    const scroll=grid.current?.parentElement
    const input=document.activeElement
    const cursor=input instanceof HTMLInputElement&&input.closest('.annual-query')&&input.selectionStart!==null
      ? {start:input.selectionStart,end:input.selectionEnd??input.selectionStart}:undefined
    const saved:PeoplePosition={expires,tab,query,filters,sort,page,focus,section,cursor,selection,
      top:window.scrollY,left:scroll?.scrollLeft??0,gridTop:scroll?.scrollTop??0,panelTop:panel.current?.scrollTop??0,
      note:!busy&&draft.text.trim()?draft:undefined,revision:person?.trip?.revision,
      batch:!busy&&batch&&batchCapture.current?{keys:batch.map(batchKey),bill,work:batchCapture.current}:undefined,
      editor:dialog?{id:keyOf(dialog),scope:editScope(dialog),work:capture.current?.()}:undefined}
    position.people=saved
    setTimeout(()=>{if(position.people?.expires===expires)delete position.people},expires-Date.now())
  })
  useLayoutEffect(()=>{
    const hide=()=>{if(document.hidden)suspend()}
    const leave=()=>suspend()
    if(session)session.capturePeople=leave
    window.addEventListener('visibilitychange',hide,true)
    window.addEventListener('pagehide',leave,true)
    return ()=>{
      window.removeEventListener('visibilitychange',hide,true)
      window.removeEventListener('pagehide',leave,true)
      if(session?.capturePeople===leave)session.capturePeople=undefined
    }
  },[session])
  const recover=useEffectEvent(()=>{
    if(!docs.complete)return
    if(position?.jump&&!document.hidden){
      const {code,expires}=position.jump
      delete position.jump
      const targets=people.filter(p=>p.code===code)
      if(!(expires>Date.now()&&Date.parse(table.until)>Date.now())||targets.length!==1){
        tell('無法定位此人，請重新核對報名編號。')
        return
      }
      const [target]=targets
      search(code);go(1)
      filter(tickets?{}:{報名:target.cells.報名})
      inspect(target.id)
      choose('個人')
      return
    }
    const saved=position?.people
    if(!saved || !position || enabled&&!service.data || document.hidden)return
    delete position.people
    if(saved.expires<=Date.now()||saved.tab!==tab)return
    const restoredFilters={...saved.filters}
    if(tickets||!statuses.includes(restoredFilters.報名))delete restoredFilters.報名
    if(tickets)delete restoredFilters.待處理
    if(!homeOptions.includes(restoredFilters.家園))delete restoredFilters.家園
    search(saved.query);filter(restoredFilters);setPage(saved.page)
    if(headings.includes(saved.sort.field))order(saved.sort)
    const restored=new Map([...saved.selection].filter(([id])=>people.some(p=>p.id===id)))
    setSelection(restored)
    if(restored.size!==saved.selection.size)tell('部分人員已無法查閱，請重新核對選取名單。')
    const row=people.find(p=>p.id===saved.focus)
    if(row){
      inspect(row.id);choose(saved.section==='護照'&&!documents||saved.section==='機票'&&!enabled?'個人':saved.section)
    }
    if(saved.note){
      if(row?.trip && row.trip.revision===saved.revision)change(saved.note)
      else tell('資料已變更，未還原尚未儲存的備註。')
    }
    if(saved.batch){
      // Ticket numbers and split fares are indexed by the original passenger order.
      const current=new Map([...trips.values()].map(p=>[batchKey(p),p]))
      const rows=saved.batch.keys.flatMap(key=>current.get(key)??[])
      if(rows.length===saved.batch.keys.length){
        setBill(saved.batch.bill)
        resumeBatch(saved.batch.work)
        group(rows)
      }else tell('名單或票款已變更，請重新核對批次資料。')
    }
    if(saved.editor){
      const {id,scope,work}=saved.editor
      const trip=trips.get(id)
      if(trip?.hasDraft && actionLabel(trip) && work && editScope(trip)===scope){
        if(work.revision!==trip.revision){
          position.people=saved
          void begin(trip,true,work)
          return
        }
        setResume(work)
        open(trip)
      }else tell('機票資料已變更或尚未確認，請核對最新紀錄。')
    }
    requestAnimationFrame(()=>{
      if(!grid.current)return
      const scroll=grid.current.parentElement
      if(scroll){scroll.scrollLeft=saved.left;scroll.scrollTop=saved.gridTop}
      const code=saved.editor?trips.get(saved.editor.id)?.code:row?.code
      if(code)anchor.current=Array.from(grid.current.querySelectorAll<HTMLButtonElement>('button.annual-name')).find(b=>b.dataset.code===code)??null
      if(panel.current)panel.current.scrollTop=saved.panelTop
      if(saved.cursor){
        const input=grid.current.closest('.annual-people')?.querySelector<HTMLInputElement>('.annual-query input:not([type="hidden"])')
        input?.focus({preventScroll:true})
        input?.setSelectionRange(saved.cursor.start,saved.cursor.end)
      }
      if(saved.top)window.scrollTo(0,saved.top)
    })
  })
  const pendingTrips=enabled&&(service.refreshing||!service.data&&!service.error)
  const loadingTable=!people.length&&(docs.loading||pendingTrips)
  const incomplete=!docs.complete||pendingTrips||!!service.error
  useLayoutEffect(()=>{if(!incomplete)recover()},[incomplete,service.data])
  function switchTab(next:typeof tab){
    const body=grid.current?.parentElement
    if(next!==tab&&body)body.scrollLeft=0
    setTab(next);onTab?.(next==='訂票'?'訂票':'名單');go(1);search('');filter({});select([]);order({field:'',asc:true})
  }
  function saveColumns(values:string[]){
    if(values.includes(sort.field)){order({field:'',asc:true});go(1)}
    if(!tickets)return hideOverview(values)
    hideTickets(values)
    try{localStorage.setItem(preference,JSON.stringify(values))}catch{/* Keep only this session's preference. */}
  }
  function restore(){
    requestAnimationFrame(()=>{
      const target=anchor.current
      const fallback=grid.current?.querySelector<HTMLButtonElement>('button.annual-name')??grid.current
      ;(target?.isConnected?target:fallback)?.focus({preventScroll:true})
    })
  }
  function dismiss(trip?:Registration,confirmed=false){
    if(busy)return false
    if(draft.text.trim()&&!confirmed){askDiscard({trip});return false}
    inspect('');change(emptyNote)
    return true
  }
  async function begin(p:Registration,confirmed=false,local?:TicketWork){
    if(!actionLabel(p))return
    if(!local && position?.people?.editor){
      void service.reload()
      return
    }
    if(!local && !dismiss(p,confirmed))return
    working(true);tell('')
    try{
      const started=await service.save('start',p)
      if(!started.draft)throw Error()
      if(local){
        if(!position?.people || position.people.editor?.work!==local || position.people.expires<=Date.now())throw Error()
        delete position.people
        if(!started.hasDraft || !actionLabel(started) || editScope(started)!==editScope(p))throw Error()
      }
      setStartDirection(undefined);setResume(local);open(started)
    }catch{tell('無法開啟登記，請重新載入。');restore()}finally{working(false)}
  }
  function restriction(trip:Registration|undefined,brief=false){
    if(trip?.group!==undefined&&trip.progress!=='purchased'&&!trip.restriction&&trip.mode!=='review')return null
    const message=tr(ticketRestriction(trip))
    return <><StatusBadge tone="warning">{brief?<span title={message}>{tr(ticketRestriction(trip,true))}</span>:message}</StatusBadge>
      {!trip&&<Button variant="ghost" isDisabled={busy} onPress={()=>void service.reload()}>{tr('重新載入')}</Button>}</>
  }
  function badge(value:string){
    if(!value)return '—'
    const tone = [progressLabels.purchased,'已提供'].includes(value) ? 'success' :
      value==='待補件' ? 'warning' : value==='待補照片' ? 'info' : value==='已逾期' ? 'danger' : 'neutral'
    return <span data-progress={value}><StatusBadge tone={tone}>{tr(value)}</StatusBadge></span>
  }
  function apply(k:string,v:string){
    const next={...filters,[k]:v}
    if(k==='報名')delete next.待處理
    filter(next);go(1)
  }
  const checked=Array.from(selection.keys())
  function select(ids:string[]){
    setSelection(new Map(ids.map(id=>[id,selection.has(id)?selection.get(id):trips.get(id)?.revision])))
  }
  const stale=checked.filter(id=>!trips.has(id)||selection.get(id)!==trips.get(id)?.revision)
  const reconcile=useEffectEvent(()=>{
    if(incomplete||!checked.some(id=>!people.some(p=>p.id===id)))return
    select(checked.filter(id=>people.some(p=>p.id===id)))
    tell('部分人員已無法查閱，請重新核對選取名單。')
  })
  useLayoutEffect(()=>{reconcile()},[incomplete,table,service.data])
  const selectedPeople=people.filter(p=>checked.includes(p.id))
  const outside=checked.length-results.filter(p=>checked.includes(p.id)).length
  const reviewRef=person?.row&&table.participantRefs?.[person.code]
  const canOpen=person&&reviewRef&&(!table.stays?.[person.code]||table.stays[person.code].entryId===reviewRef.entryId)
  const actionable=person&&waiting(person)
  const reviewStay=pendingStay&&person?.row&&person.row[2]==='已核准'
  const allowStay=reviewStay&&person.row&&canRejectStay(pendingStay)&&!classify(table,person.row).restricted
  const targets=checked.map(id=>trips.get(id)).filter((p):p is Registration=>!!p)
  const fillable:Direction[]=!targets.length?[]:(['both','out','back'] as const).filter(d=>targets.length===checked.length&&targets.every(p=>missingFares(p).includes(d)))
  const bookable=(p:Registration)=>canRegisterInOffice(p)||!!p.canCompleteMissingLeg||!!p.canAddLeg
  const candidates=checked.flatMap(id=>{const p=trips.get(id);return p&&bookable(p)&&(!p.hasDraft||p.emptyDraft)?[p]:[]})
  const batchChanged=batch?.some(p=>{
    const current=trips.get(keyOf(p))
    return !current||(!bill&&!bookable(current))||current.hasDraft&&!current.emptyDraft||current.revision!==p.revision
  })
  const noDirection=checked.length>1 && candidates.length===checked.length && !commonDirections(candidates).length
  async function exportSelected(){
    working(true)
    try{
      const selected=checked.map(id=>{
        const trip=trips.get(id)
        if(!trip)throw Error()
        return trip
      })
      exportTrips(await service.exportSelected(selected),selected)
    }catch{tell('無法匯出所選行程，請重新載入並核對選取名單及匯出權限。')}
    finally{working(false)}
  }
  function renderPayerCell(p:Participant){
    const lines=p.trip?.legs??[]
    const purchases=p.trip?.sharedPurchase?lines.slice(0,1):lines
    if(!purchases.length)return '—'
    const unique=Array.from(new Set(purchases.map(l=>l.payer||'')))
    if(unique.every(v=>!v))return '—'
    return <div className="ticket-cell-payers">{unique.map((code,idx)=>{
      if(!code)return <span key={idx}>—</span>
      if(code==='office')return <span key={code} className="ticket-cell-payer"><strong>{tr('辦公室')}</strong></span>
      const name=payers.get(code)
      return <span key={code} className="ticket-cell-payer">
        {name?<><strong>{name}</strong><small>{code}</small></>:<small>{code}</small>}
      </span>
    })}</div>
  }
  function renderLegCell(p:Participant,k:'航班'|'訂位代號（PNR）'|'電子機票號碼'){
    const legs=p.trip?.legs??[]
    if(!legs.length)return '—'
    return <div className="ticket-cell-legs">{legs.map(l=>{
      const val=k==='航班'?l.flight:k==='訂位代號（PNR）'?l.bookingCode:l.ticketNumber
      return <span key={l.direction} className="ticket-cell-leg">
        <span className="leg-tag">{tr(l.direction==='out'?'去':'回')}</span>
        <span>{k==='航班'&&val&&<span className="ticket-table-icon" aria-hidden><Airline number={val}/></span>}{k==='航班'&&val?flightLabel(val):val||'—'}</span>
      </span>
    })}</div>
  }
  const navigation=<AnnualTabs rosterOnly={!enabled} tab={rooms?'住宿':tab} disabled={busy||application?.busy} choose={key=>{
    if(key==='住宿'){
      if(annualRoomManagement)verify(()=>{setRooms(true);onTab?.(key)})
    }else if(rooms)verify(()=>{setRooms(false);if(key!==tab)switchTab(key);else onTab?.(key)})
    else switchTab(key)
  }} fees={fees?()=>verify(()=>fees(table)):undefined}/>
  if(rooms)return <div className="annual-desk">{navigation}
    <div className="toolbar-actions">
      {reviewRooms&&<Button variant="secondary" onPress={()=>verify(reviewRooms)}>{tr('同房審核')}</Button>}
      {allocation&&<Button onPress={()=>verify(()=>allocate(true))}>{tr('安排房間')}</Button>}
    </div>
    {assigning&&<Sheet title={tr('安排房間')} busy={busy} close={()=>{allocate(false);finishAllocation?.()}}>{allocation?.(working)}</Sheet>}
  </div>
  const appliedItems:[string,()=>void][]=[
    [!tickets&&!filters.待處理&&status!=='已報名'?tr(status):'',()=>apply('報名','')],
    [filters.待補票款?tr('待補票款'):'',()=>apply('待補票款','')],
    [filters.待處理?tr('待處理'):'',()=>apply('待處理','')],
    [filters['家園']?`${tr('家園')}：${filters['家園']}`:'',()=>apply('家園','')],
    [filters['訂票方式']?`${tr('訂票方式')}：${tr(filters['訂票方式'])}`:'',()=>apply('訂票方式','')],
    [filters['機票']?`${tr(tickets?'登記狀態':'機票')}：${tr(filters['機票'])}`:'',()=>apply('機票','')],
    [filters['護照']?`${tr('護照')}：${tr(filters['護照'])}`:'',()=>apply('護照','')],
  ]
  const filterKeys=['家園',...enabled?['訂票方式','機票']:[],...documents?['護照']:[]]
  return <div className="annual-desk annual-people">
    {navigation}
    <AnnualTableToolbar actions={<>
        {tab==='名單'&&overseas&&<OverseasLinks {...overseas}/>}
        {tickets&&<div className="annual-ticket-tools-slot" ref={setTicketOpsSlot}/>}
        {canExport&&<Button aria-label={tr('匯出名單')} variant="secondary" aria-haspopup="dialog" onPress={()=>verify(()=>setExportOpen(true))}><Download size={16} aria-hidden/><span className="annual-tool-label">{tr('匯出名單')}</span></Button>}
        <AnnualMore items={[
          {id:'columns',label:tr('欄位'),run:()=>configure(true)},
          ...(tickets?ticketActions:[]),
          ...(openLateRegistration?[{id:'late',label:tr('補報名'),run:openLateRegistration}]:[]),
          ...(openSettings?[{id:'settings',label:tr('設定'),run:openSettings}]:[]),{id:'hide',label:tr('隱藏名單'),run:hide}]} disabled={busy}/>
      </>}>
      <AnnualSearch sharedSearch label={tr('搜尋名單')} placeholder={tr('姓名、編號或訂位代號')} value={query} onValueChange={v=>{search(v);go(1)}} filtered={appliedItems.some(([label])=>!!label)}>
        {!tickets&&<Select hideLabel label={tr('報名狀態')} selectedKey={filters.待處理?'':status} placeholder={tr('待處理')}
          onSelectionChange={v=>apply('報名',v)}
          items={statuses.map(id=>{
            const count=Array.from(pending.values()).filter(value=>value===id).length
            return {id,label:count?tr(id)+' ('+count+')':tr(id)}
          })}/>}
        {filterKeys.map(k=>{
          const progress=tickets&&k==='機票'
          const label=tr(progress?'登記狀態':k)
          const options=k==='家園'?homeOptions:progress?Object.values(progressLabels):Array.from(new Set(people.map(p=>p.cells[k]).filter(Boolean)))
          return <Select key={k} hideLabel isDisabled={k==='護照'?!docs.complete:k!=='家園'&&incomplete} label={label} selectedKey={filters[k]||'__all__'}
            onSelectionChange={v=>apply(k,v==='__all__'?'':v)}
            items={[{id:'__all__',label:k==='家園'?tr('全部家園'):label},...options.map(v=>{
              if(progress&&!incomplete)return {id:v,label:tr(v)+' ('+ticketMatches.filter(p=>p.cells.機票===v).length+')'}
              return {id:v,label:k==='家園'?v:tr(v)}
            })]}/>
        })}
        <Button variant="ghost" onPress={()=>{filter({});go(1)}}>{tr('清除篩選')}</Button>
      </AnnualSearch>
      {tickets&&<Button variant={filters.待補票款?'primary':'secondary'} onPress={()=>apply('待補票款',filters.待補票款?'':'1')}>{tr('待補票款')} ({people.filter(p=>missingFares(p.trip).length).length})</Button>}
      {!tickets&&<Button variant={filters.待處理?'primary':'secondary'} isDisabled={busy} onPress={()=>{
        filter(filters.待處理?{}:{待處理:'1'});search('');go(1)
      }}>{compact?tr('待處理 ({0})',pending.size):tr('待處理')+' ('+pending.size+')'}</Button>}
      <AppliedFilters items={appliedItems} clear={()=>{filter({});go(1)}}/>
    </AnnualTableToolbar>
    <RegistrationTools.Provider value={{flightsSaved:()=>void service.reload(),setActions:setTicketActions,setLoading:setTicketDeskLoading,tickets,toolbarSlot:ticketOpsSlot}}>
      <TicketRoster.Provider value={{extras:[]}}>
        <PersonPanel.Provider value={person&&section==='個人'?{code:person.code,tab:'notes',target:notes,recordOnly:false,purchaseDirty:dirty,draft,change,saved:()=>change(emptyNote),setBusy:working,leave:dismiss,openTickets:()=>choose('機票')}:undefined}>
          {(tickets||person?.row&&section==='個人')&&ticketDesk?.(revoked ?? hide)}
        </PersonPanel.Provider>
      </TicketRoster.Provider>
    </RegistrationTools.Provider>
    {tickets&&checked.length>0&&<div className="annual-bulk-bar" data-multiple={checked.length>1} role="region" aria-label={tr('批次操作')}>
      <strong>{tr('已選 {0} 人',checked.length)}</strong>
      {outside>0&&<span>{tr('目前篩選外 {0} 人',outside)}</span>}
      <details><summary>{tr('查看已選')}</summary>
        {selectedPeople.map(p=><div key={p.id}>{p.name} · {p.code}
          <Button size="sm" variant="ghost" isDisabled={busy} onPress={()=>select(checked.filter(id=>id!==p.id))}>{tr('移除')}</Button>
        </div>)}
      </details>
      {stale.length>0&&<span role="alert">{tr('資料已異動，請重新選取。')} {selectedPeople.filter(p=>stale.includes(p.id)).map(p=>p.code).join('、')}</span>}
      {fillable.map(d=><Button key={d} isDisabled={busy||incomplete||!!stale.length||checked.length>50} onPress={()=>openBatch(targets,targets.map(()=>d))}>{tr(d==='both'?'補登來回票款':d==='out'?'補登去程票款':'補登回程票款')}</Button>)}
      {!fillable.length&&candidates.length!==checked.length&&checked.length>1&&<span>{tr('部分人員無法批次登記，請查看已選名單。')}</span>}
      {noDirection&&<span>{tr('沒有共同缺少的航段，請將缺去程與缺回程的人分批登記。')}</span>}
      {checked.length>1&&(!fillable.length||candidates.length===checked.length)&&<Button variant="secondary" size="sm" isDisabled={busy||incomplete||!!stale.length||noDirection||checked.length>50||candidates.length!==checked.length}
        onPress={()=>openBatch(candidates)}>{tr(candidates.length===checked.length&&candidates.some(p=>p.legs.length)?'批次補登航段':'批次登記機票')}</Button>}
      {checked.length>1&&checked.some(id=>{const p=trips.get(id);return p?.group===undefined&&p?.hasDraft&&!p.emptyDraft})&&<span role="status" className="annual-bulk-hint">{tr('已有草稿，請逐人繼續登記。')}</span>}
      {checked.length>50&&<span>{tr('一次最多 50 人，請分批選取。')}</span>}
      {itinerary.event.canExportTickets&&<Button variant="secondary" size="sm" isDisabled={busy||incomplete||!!stale.length||checked.length>50} onPress={()=>void exportSelected()}>{tr('匯出所選行程')} ({checked.length})</Button>}
      <Button variant="ghost" size="sm" isDisabled={busy} onPress={()=>select([])}>{tr('清除選取')}</Button>
    </div>}
    {docs.message}
    {retryBalances&&<p role="alert">{tr('無法載入費用狀態。')} <Button variant="ghost" onPress={retryBalances}>{tr('重新載入')}</Button></p>}
    {tickets&&posted&&<p role="status">{posted}</p>}
    {(service.error||notice)&&<p role="alert">{tr(service.error||notice)} <Button variant="ghost" onPress={()=>{tell('');void service.reload()}}>{tr('重新載入')}</Button></p>}
    {loadingTable?<AnnualLoading/>:<AnnualTable empty={!incomplete&&!rows.length&&<p role="status">{tr('目前沒有符合的人員。')}</p>} grid={grid} tabIndex={-1} aria-label={tr(tickets?'機票':'總覽')} frameClass={'person-grid'+(tickets?' annual-ticket-grid':'')} footer={<AnnualPagination page={current} totalPages={pages} countLabel={docs.loading||pendingTrips||ticketDeskLoading||balancesLoading?<AnnualUpdating/>:!docs.complete?'—':`${results.length} ${tr('人')}`} onPageChange={go}/>}>
        <thead><tr>{tickets&&<th scope="col" data-sort-excluded="action"><Checkbox disabled={busy||incomplete} aria-label={tr('全選本頁')} checked={!!rows.length&&rows.every(p=>checked.includes(p.id))} onChange={e=>select(e.target.checked?[...new Set([...checked,...rows.map(p=>p.id)])]:checked.filter(id=>!rows.some(p=>p.id===id)))}/></th>}
          {headings.map(k=><SortableColumnHeader key={k} direction={sort.field===k?sort.asc?'asc':'desc':undefined} onSort={()=>{order({field:k,asc:sort.field!==k||!sort.asc});go(1)}}>{tr(k)}</SortableColumnHeader>)}
          {tickets&&<AnnualActionHeader/>}
        </tr></thead>
        {rows.map(p=>{
          const label=actionLabel(p.trip)
          const simple=docs.complete&&unique(rawName(p))
          return <tbody key={p.id} data-selected={checked.includes(p.id)}><tr>
            {tickets&&<td><Checkbox disabled={busy||incomplete} aria-label={simple?p.name:p.name+' · '+p.code} checked={checked.includes(p.id)} onChange={e=>select(e.target.checked?[...checked,p.id]:checked.filter(id=>id!==p.id))}/></td>}
            {headings.map(k=><td key={k} data-label={tr(k)} data-empty={tickets&&columns.indexOf(k)>=3&&!p.cells[k].replace(/[—\s]/g,'')||undefined}>
              {k==='人員'&&p.verifying&&!headings.includes('報名')&&<small>{tr(verifyingLabel)}</small>}
              {k==='人員'?<button className="annual-name" data-code={p.code} disabled={busy} onClick={e=>{
                anchor.current=e.currentTarget
                verify(()=>{choose(tickets?'機票':'個人');inspect(p.id)})
              }}>{p.name}<small className={simple?'annual-secondary-code':undefined}>{p.code}</small></button>:
              k==='報名'?<StatusBadge tone={waiting(p)?'warning':'neutral'}>{tr(p.cells.報名)}{!p.row&&' · '+p.doc?.GroupLabel}</StatusBadge>:
              ((k.startsWith('護照')&&docs.loading&&!p.doc)||(k==='費用'&&balancesLoading)||(!p.trip&&pendingTrips&&columns.includes(k)&&!k.startsWith('護照')))?<AnnualCellLoading/>:
              k==='機票'||k==='護照'?badge(p.cells[k]):
              k==='護照英文姓名'?<span className="annual-copy-cell">{p.english||'—'}{p.english&&<CopyField value={p.english} label="複製護照英文姓名"/>}</span>:
              tickets&&k==='票款（NT$）'&&p.trip?<div className="receipt-links">
                {p.cells[k]!=='—'&&p.cells[k]}
                {missingFares(p.trip).map(d=><button disabled={busy} key={d} onClick={()=>openBatch([p.trip!],[d])}>{tr(d==='both'?'待補票款':d==='out'?'待補去程票款':'待補回程票款')}</button>)}
                {[...new Set(Object.values(p.trip.sharedRefs??{}))].map(ref=>ref&&<button disabled={busy} key={ref} onClick={()=>openReceipt(ref)}>{tr(receiptLeg(p.trip!,ref)==='both'?'編輯共同交易':receiptLeg(p.trip!,ref)==='out'?'去程共同交易':'回程共同交易')}</button>)}
                {!p.cells[k]?.replace('—','')&&!missingFares(p.trip).length&&(p.trip.legs.length&&p.trip.legs.every(l=>l.selfArranged)?tr('自理'):'—')}
              </div>:
              tickets&&k==='付款人'?renderPayerCell(p):
              (k==='航班'||tickets&&(k==='訂位代號（PNR）'||k==='電子機票號碼'))?renderLegCell(p,k):
              p.cells[k]||'—'}
            </td>)}
            {tickets&&(label&&p.trip
              ? <AnnualActionCell isDisabled={busy} onPress={e=>{anchor.current=e.target as HTMLElement;void begin(p.trip!)}}>{tr(label)}</AnnualActionCell>
              : <AnnualActionCell>{service.data&&restriction(p.trip,true)}</AnnualActionCell>)}
          </tr></tbody>
        })}
    </AnnualTable>}
    {exportOpen&&canExport&&<AnnualWorkbookDialog workbook={workbook} close={()=>setExportOpen(false)}/>}
    {batch&&service.data&&<Modal isOpen onOpenChange={open=>{if(!open&&!busy)group(undefined)}}>
      <Modal.Backdrop className="modal-backdrop"><Modal.Container className="registration-modal sentry-block">
        <Modal.Dialog><Modal.Header><Modal.Heading>{tr(bill?.original?'編輯共同交易':bill?'補登票款':batch.some(p=>p.legs.length)?'批次補登航段':'批次登記機票')}</Modal.Heading></Modal.Header>
          <Modal.Body>
            {batchError&&<p role="alert">{tr(batchError)}</p>}
            {batchChanged&&<p role="alert">{tr('名單已變更，請取消後重新選取。')}</p>}
            {batch.some(p=>p.mode!=='office'||p.paymentRestricted)&&<p role="note">{tr('本次選取含自理或無法入帳的旅客，僅儲存行程。')}</p>}
          <ItineraryForm capture={batchCapture} resume={batchResume} billing={batch.every(p=>p.mode==='office'&&!p.paymentRestricted)?{
              rows:batch,kind:bill?.original?'replace':bill?'fill':'purchase',targets:bill?.targets,original:bill?.original,
              payers,payerPanel:journal?.showPayer?journal.payerPanel:undefined
            }:undefined} stale={batchChanged} samePurchase people={batch} groups={service.data.flightGroups??[]} busy={busy} cancel={()=>group(undefined)} save={(changes,receipt)=>{
              working(true)
              report('')
              void service.registerBatch(changes,receipt).then(()=>{
                group(undefined)
                select([])
                if(receipt){
                  journal?.retry()
                  setPosted(tr('已入帳 {0} 人',batch.length)+' · NT$ '+receipt.amount.toLocaleString())
                  void service.reload()
                }
                void docs.reload()
              }).catch(error=>{
                const status=registrationFailureStatus(error)
                report(status===409?'資料有異動或已入帳，請重新載入名單後核對。':
                  status===400||status===422?'未儲存，請核對航段、票號、付款人及票款。':
                  '無法確認儲存結果，請重查名單及最新紀錄，勿重複送出。')
              }).finally(()=>working(false))
            }}/>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container></Modal.Backdrop>
    </Modal>}
    {columnsOpen&&<AnnualColumns columns={availableColumns} label={k=>tr(k)} hidden={hidden} save={saveColumns}
      defaults={tickets?defaults:undefined} close={()=>configure(false)}/>}
    {person&&<Sheet title={person.name} busy={busy||application?.busy} close={()=>{if(application){application.close();return}if(dismiss())restore()}}>
      {discard&&<AlertDialog isOpen title={tr('確認操作')} description={tr('捨棄尚未儲存的備註？')} confirmLabel={tr('確定')} cancelLabel={tr('取消')}
        onOpenChange={open=>{if(!open)askDiscard(undefined)}} onConfirm={()=>{
          askDiscard(undefined)
          if(discard.trip)void begin(discard.trip,true)
          else if(dismiss(undefined,true))restore()
        }}/>}
      {application?application.content:<div className="person-file">
        {person.row&&<StatusBadge tone={waiting(person)?'warning':'neutral'}>{tr(person.cells.報名)}</StatusBadge>}
        <small>{[person.code,person.row?person.group:person.doc?.GroupLabel].filter(Boolean).join(' · ')}</small>
        <nav aria-label={tr('個人分類')}>{tabs.filter(k=>k==='個人'||k==='護照'&&documents||k==='機票'&&enabled).map(k=><button key={k} aria-current={section===k?'page':undefined} disabled={busy} onClick={()=>choose(k)}>{tr(k)}</button>)}</nav>
        <div className="person-detail" key={section} ref={panel}>
          {section==='個人'&&<>
            {person.row&&<div className="person-review">
              {canOpen&&(reviewStay?allowStay:actionable||person.row[2]==='已核准')&&<Button isDisabled={busy||!!draft.text.trim()}
                onPress={()=>verify(()=>original(reviewRef.entryId,person.code,!actionable))}>
                {tr(reviewStay?'審核同房調整':actionable?'審核申請':'代辦與補正')}
              </Button>}
              {actionable&&!canOpen&&<span>{tr('無法核對報名，請重新查詢。')}</span>}
            </div>}
            <h3>{tr('基本資料')}</h3>
            {person.verifying&&!person.cells.報名&&<StatusBadge>{tr(verifyingLabel)}</StatusBadge>}
            <dl className="person-basics">{[1,9,10,5,6,11].map(i=>person.row&&table.headers[i]&&<div key={i}><dt>{tr(i===5?'活動同行組':table.headers[i])}</dt><dd>{person.row[i]||'—'}</dd></div>)}
              <div><dt>{tr('家園')}</dt><dd>{person.group||'—'}</dd></div>
              {table.needs?.[person.code]&&<div><dt>{tr('特殊需求')}</dt><dd>{table.needs[person.code]}</dd></div>}
            </dl>
            {person.row&&<><AnnualStaySummary table={table} code={person.code} busy={busy||!!draft.text.trim()} visit={code=>{
              const other=people.find(p=>p.row&&p.code===code)
              if(other)verify(()=>{change(emptyNote);inspect(other.id);if(panel.current)panel.current.scrollTop=0})
            }}/>
            <h3>{tr('聯絡資訊')}</h3><dl>{[7,8].map(i=><div key={i}><dt>{tr(table.headers[i])}</dt><dd>{person.row?.[i]||'—'}</dd></div>)}
              {table.emergencyDeferred ? readContact&&reviewRef?.emergencyRevision ?
                <EmergencyContact key={person.id+reviewRef.emergencyRevision} read={readContact} entryId={reviewRef.entryId} subjectId={reviewRef.subjectId} revision={reviewRef.emergencyRevision}/> :
                <div><dt>{tr('緊急聯絡人')}</dt><dd>{tr('無可查閱資料')}</dd></div> :
                <><div><dt>{tr('緊急聯絡人')}</dt><dd>{table.emergencyContacts?.[person.code]?.name||'—'}</dd></div>
              <div><dt>{tr('緊急聯絡電話')}</dt><dd>{table.emergencyContacts?.[person.code]?.phone||'—'}</dd></div></>}
            </dl>{ticketDesk&&<><h3>{tr('同工備註')}</h3><div ref={target}/></>}</>}
          </>}
          {section==='護照'&&(person.doc && person.doc.Status!=='unverified'?docs.detail(person.doc,working,true)
            :<><h3>{tr('護照')}</h3>{person.doc?<p>{tr('無法判斷')}</p>:docs.message||<p>{tr(docs.loading?'讀取中…':'暫無可顯示的護照資訊')}</p>}</>)}
          {section==='機票'&&<>
            <h3>{tr('訂票資訊')} {badge(person.cells.機票)}</h3>
            <dl><div><dt>{tr('訂票方式')}</dt><dd>{person.cells.訂票方式||'—'}</dd></div>
              <div><dt>{tr('護照英文姓名')}</dt><dd className="annual-copy-cell">{person.english||'—'}{person.english&&<CopyField value={person.english} label="複製護照英文姓名"/>}</dd></div></dl>
            {!action&&service.data&&restriction(person.trip)}
            <h3>{tr('航班資訊')}</h3>
            {person.trip?.legs.map((l,index)=><section key={l.direction} className="person-leg">
              <header><span>{tr(l.direction==='out'?'去程':'回程')}{person.trip?.mode==='office'&&<> · {tr(l.selfArranged?'自行安排':'辦公室代訂')}</>}</span>
                <time>{l.date} {l.time} · {l.zone}</time></header>
              <div className="person-flight"><Airline number={l.flight}/> <b>{flightLabel(l.flight)}</b></div>
              <strong>{l.route}</strong>
              <dl><div><dt>{tr('訂位代號')}</dt><dd>{l.bookingCode||'—'}</dd></div><div><dt>{tr('電子機票號碼')}</dt><dd>{l.ticketNumber||'—'}</dd></div>
                {(person.trip?.mode!=='overseas'||l.purchaseDate||l.amount||l.platform||l.order||l.payer)&&(!person.trip?.sharedPurchase||index===0)&&<>
                  <div><dt>{tr('購票日期')}</dt><dd>{l.purchaseDate||'—'}</dd></div><div><dt>{tr(person.trip?.sharedPurchase?'來回合計（NT$）':'票款（NT$）')}</dt><dd>{l.amount?.toLocaleString('zh-TW')||'—'}</dd></div>
                  <div><dt>{tr('購票平台／訂單')}</dt><dd>{[l.platform,l.order].filter(Boolean).join('／')||'—'}</dd></div><div><dt>{tr('付款人')}</dt><dd>{!l.payer?'—':l.payer==='office'?tr('辦公室'):payers.has(l.payer)?<span className="ticket-cell-payer"><strong>{payers.get(l.payer)}</strong><small>{l.payer}</small></span>:l.payer}</dd></div>
                </>}
              </dl>
            </section>)}
            {person.trip&&!person.trip.legs.length&&<p>{tr('尚未登記航班')}</p>}
            {!person.trip&&<p>{tr(service.error||(pendingTrips?'讀取中…':'暫無可顯示的機票資訊'))}</p>}
          </>}
        </div>
        {section==='機票'&&action&&<div className="person-footer"><Button isDisabled={busy} onPress={()=>void begin(person.trip!)}>{tr(action)}</Button></div>}
      </div>}
    </Sheet>}
    {editing&&dialog&&service.data&&<TicketRegistrationDialog key={dialog.revision} startDirection={startDirection} nextLeg={async(saved,direction)=>{
        try{
          const next=await service.save('start',saved)
          if(!next.draft||!next.canEdit||next.sharedPurchase||next.legs.length!==2)throw Error()
          setResume(undefined);setStartDirection(direction);open(next)
        }catch{
          setResume(undefined);open(undefined);tell('已儲存，請重新載入後編輯另一航段。');restore()
        }
      }} capture={capture} resume={resume} person={dialog} latestRevision={editing.trip?.revision??null} title={editing.name} english={editing.english}
      payers={payers} payerPanel={journal?.showPayer?journal.payerPanel:undefined} groups={service.data.flightGroups??[]} save={async(...args)=>{
        const saved=await service.save(...args)
        if(args[0]==='finish'||args[0]==='completeMissingLeg'){
          if(dialog.mode==='office')journal?.retry()
          void docs.reload()
        }
        return saved
      }} reload={service.reload} close={()=>{setStartDirection(undefined);setResume(undefined);open(undefined);restore()}}/>}
  </div>
}
