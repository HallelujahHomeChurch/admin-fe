import {annualPage} from './annual-table-size'
import {AnnualTableToolbar} from './AnnualTable'
import {AnnualPagination} from './AnnualPagination'
import {progressLabels} from './ticket-progress'
import { type DeskAction, AnnualLoading,AnnualMore,AnnualRefresh } from './AnnualControls'
import { MessageSquare, Plane } from 'lucide-react'
import { StatusBadge } from '../../components/StatusBadge'
import { ticketColumns as columns, verifiedTicketRow, type PassportNameParts } from './passport-name'
import { CopyField, PassportNameRows } from './PassportNameRows'
import {Sheet} from './AnnualGrid'
import {AnnualMatrix,TicketPassenger,useTicketColumns} from './AnnualMatrix'
import {AnnualSearch,AppliedFilters} from './AnnualSearch'
import { FlightManager } from './FlightManager'
import { TicketFlights, LegacyFlight, FlightLegs } from './TicketFlights'
import { flightSettings,flightBasis,validFlightGroups,validSegments,changeLabels, flightLeg, itinerary, flightLabel, type SegmentOption, type FlightChange, type GroupFlight } from './ticket-flight'
import {annualRenewalLead,runAnnualRead} from './annual-read'
import {FlightToolbar} from './FlightToolbar'
import { PersonPanel, TicketRoster,RegistrationTools } from './ticket-roster'
import { useOfficeCooldown } from './useOfficeCooldown'
import { OfficeClock, useVisibleOffice } from './office-session'
import './ticket-sheet.css'
import './annual-ticket-grid.css'
import {createPortal} from 'react-dom'
import { draftBasis, useTicketDraft, type DraftFields, type TicketDraft } from './ticket-draft'
import { TicketReport } from './TicketReport'
import { legs } from './fees/ledger'
import { downloadTickets, legStatus, passengerPassportParts, worksheetStatus, states, ticketProgress, type Passenger } from './ticket-tools'
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { sortTableRows, type SortDirection } from '../../lib/table-sort'
import { Button, Checkbox, Select } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useAuth } from '../../auth/auth-context'
import { useDeskAccess } from './useOfficeAccess'
import { useSettingsRequest } from './settings-busy'
import { registrationFailureStatus, registrationId } from './registration-receipts'
import { affiliation, minor, useAffiliation } from './Affiliation'
import { TicketPurchase, type Purchase } from './TicketPurchase'
import { BookingNameForm, type BookingNameConfirmation, type BookingNameInstruction } from './BookingNameForm'
import type { AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'
import './annual-office.css'

type Note={id:string;code:string;text:string;worksheet?:boolean;author:string;at:string;corrects?:string}
type Result={
  flightSegments?:SegmentOption[];usedSegments?:string[];showFlights?:boolean
  recheckToken?:string
  ticketRevision?:string;eventId:string;eventVersion:string;until:string;batchId:string;rows:Passenger[]
  nextRef?:string;nextOrder?:string;notes?:Note[];flightChangesEnabled?:boolean;legacyFlightEnabled?:boolean;flightGroups?:GroupFlight[];flightRevision?:string;flightPreview?:{token:string;affected:number;unassigned:number;locked:number};flight?:Record<string,string>;completed?:boolean
  purchases?:Purchase[];selectedPurchases?:Purchase[];details?:string[][]
  bookingNameInstructions?:Record<string,BookingNameInstruction>
}
export type ViewPosition={expires?:number;flight?:string;page?:number;term:string;sort:string;direction?:SortDirection;scope:string;home:string;anchor?:string;index?:number}
type Action='recheck'|'claim'|'flight'|'list'|'issue'|'detail'|'previewFlight'|'applyFlight'|'note'|'charges'|'charge'|'amend'|'reconcile'|'confirmName'|'status'
type Command={previewToken?:string;flightGroupIds?:Record<string,string>;confirmUpdated?:true;recheckToken?:string;flightChange?:FlightChange;mixedReceipt?:boolean;action:Action;completeBooking?:boolean;codes?:string[];operationId?:string;flight?:Record<string,string>;purchase?:Purchase;text?:string;corrects?:string;nameConfirmation?:BookingNameConfirmation;nameConfirmations?:Record<string,string>}
type Props={officeUntil?:string;intent?:number;recheckRow?:(code:string)=>string[]|undefined;onChange?:()=>void;api:WindowProps['api'];event:AnnualEvent;back:()=>void;allowExport?:boolean;focusCode?:string;person?:string}
function remainingLeg(code:string,purchases:Purchase[]){
  const legs=new Set(purchases.flatMap(p=>p.lines.filter(l=>l.code===code).map(l=>l.leg)))
  if(legs.size!==1||legs.has('both'))return
  return legs.has('out')?'back' as const:'out' as const
}
function receiptVersions(code:string,purchases:Purchase[]){
  return JSON.stringify(purchases.filter(p=>p.lines.some(l=>l.code===code)).map(p=>[p.ref,p.revision]).sort())
}
function issued(row:Passenger){
  return row.state==='issued'||row.state==='blocked'&&row.bookingState==='issued'
}
const allowsChoice=(d:Result,manager:boolean)=>manager&&!!d.flightChangesEnabled&&!!d.flightRevision&&!!d.flightGroups?.length
const recordable=(r:Passenger,d:Result,manager:boolean)=>!r.registrationManaged&&!r.bookingNamePending&&
  ((r.state==='ready'&&(!!r.flightGroup||(!r.flightLocked&&allowsChoice(d,manager))))||r.state==='assigned'||issued(r))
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
  return <ScopedDesk key={[scope,props.event.authorityId,props.event.assignmentId,props.event.canViewOverseas===true,!!props.event.globalAdmin,!!props.event.eventAdmin,props.event.paused,props.event.ticketDeskEnabled].join('/')} {...props} scope={scope}/>
}
function ScopedDesk({officeUntil,intent,recheckRow,onChange,api,event,back,person,focusCode,allowExport,scope}:Props&{scope:string}){
  const tr=useStaffCopy()
  const visible=useVisibleOffice()
  const clock=useContext(OfficeClock)
  const {waiting,stop}=useOfficeCooldown()
  const delay=Math.max(waiting('ticketDesk'),waiting('summary'))
  const rosterContext=useContext(TicketRoster)
  const registrationTools=useContext(RegistrationTools)
  const setToolsLoading=registrationTools?.setLoading
  const panel=useContext(PersonPanel)
  const embedded=!!rosterContext&&!person
  const [opening,setOpening]=useState(embedded)
  const [compact,setCompact]=useState(false)
  useLayoutEffect(()=>{
    if(!embedded||!window.matchMedia)return
    const media=window.matchMedia('(max-width:960px)')
    const update=()=>setCompact(media.matches)
    update();media.addEventListener?.('change',update)
    return ()=>media.removeEventListener?.('change',update)
  },[embedded])
  const {api:account}=useAuth()
  const [desk,load]=useState<Result & {preview?:Command;initialEdit?:Purchase|null;restore?:DraftFields;start?:string}>()
  const [message,tell]=useState('')
  const [busy,working]=useState(false)
  const [renewing,renewalBusy]=useState(false)
  useSettingsRequest(busy)
  const [selectedCodes,setCodes]=useState<string[]>([])
  const [reconciled,reconcile]=useState(false)
  const [sequence,refresh]=useState(0)
  // A shortcut belongs to the open passenger only. Drop it when leaving that section.
  const [editingPerson,setEditingPerson]=useState<string>()
  const activePerson=panel?.tab==='ticket'?panel.code:undefined
  useLayoutEffect(()=>{
    if(!editingPerson||activePerson===editingPerson)return
    setEditingPerson(undefined)
    setCodes([])
    load(current=>current&&{...current,initialEdit:undefined,restore:undefined})
    refresh(n=>n+1)
  },[activePerson,editingPerson])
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
  const captureEnabled=!person||!!panel
  useLayoutEffect(()=>{
    if(!drafts||!captureEnabled)return
    const save=()=>{if(visible())capture.current?.()}
    drafts.captureUnsent=save
    return ()=>{if(drafts.captureUnsent===save)delete drafts.captureUnsent}
  },[drafts,visible,captureEnabled])
  const draftKey=JSON.stringify([scope,authorityId,assignmentId,!!event.globalAdmin,!!event.eventAdmin,event.canViewOverseas===true])
  const [resume,offer]=useState(()=>{
    const saved=drafts?.read(draftKey)
    if(person||!saved||focusCode&&!saved.codes.includes(focusCode))return
    return saved
  })
  const [position,remember]=useState<ViewPosition|undefined>(()=>{
    const saved=rosterContext?.ticketPosition?.current
    return !person&&!focusCode&&saved?.expires&&saved.expires>Date.now()?saved:undefined
  })
  const manager=!!(event.globalAdmin||event.eventAdmin)
  const [flightDenied,denyFlights]=useState(false)
  const [flightStale,markStale]=useState(false)
  const [flightDraft,saveFlightDraft]=useState<{change:FlightChange;conflict:boolean;sequence:number}>()
  const access=useDeskAccess(api,event,(hidden,limited)=>{
    denyFlights(true)
    saveFlightDraft(undefined)
    if(limited&&visible())capture.current?.()
    if(hidden||limited)offer(drafts?.read(draftKey))
    else drafts?.clear()
    active.current?.abort()
    remember(undefined)
    load(undefined)
    if((!hidden&&!limited)||!drafts)back()
  })
  useEffect(()=>()=>active.current?.abort(),[])
  const toolsInitialLoading=!!registrationTools&&!desk&&!message&&!delay&&(opening||busy)
  useLayoutEffect(()=>{
    if(!setToolsLoading)return
    setToolsLoading(toolsInitialLoading)
    return ()=>setToolsLoading(false)
  },[setToolsLoading,toolsInitialLoading])
  const renew=useEffectEvent(()=>{
    if(!desk||pending||desk.details?.length||desk.preview||reconciled)return
    void run(selectedCodes.length?{action:'charges',codes:selectedCodes}:{action:'list'},undefined,undefined,false,undefined,true)
  })
  useEffect(()=>{
    if(!desk)return
    const ttl=Date.parse(desk.until)-Date.now()
    const renewal=ttl>20000?setTimeout(renew,ttl-annualRenewalLead(ttl)):undefined
    const timer=setTimeout(()=>{remember(undefined);load(undefined);tell('查閱期限已到，請重新查詢。')},Date.parse(desk.until)-Date.now())
    return ()=>{clearTimeout(timer);clearTimeout(renewal)}
  },[desk])
  const openFocused=useEffectEvent(()=>{setOpening(false);if(!pending&&!resume&&(!desk||focusCode)){
      if(focusCode)remember(undefined)
      if(focusCode&&recheckRow?.(focusCode))void run({action:'recheck',codes:[focusCode]})
      else void run({action:'list'},undefined,undefined,true)
    }})
  useEffect(()=>{
    const timer=setTimeout(openFocused,0)
    return ()=>clearTimeout(timer)
  },[focusCode,intent])
  useEffect(()=>{
    if(!resume)return
    const t=setTimeout(()=>{offer(undefined);tell('暫存期限已過，請核對原單並重新輸入。')},Math.max(0,resume.until-Date.now()))
    return ()=>clearTimeout(t)
  },[resume])
  const flightAccess=()=>visible()&&!event.paused&&event.ticketDeskEnabled!==false&&!!authorityId&&
    (officeUntil===undefined||Date.parse(officeUntil)>Date.now())
  useEffect(()=>{
    if(!registrationTools?.tickets||!officeUntil)return
    const timer=setTimeout(()=>{
      active.current?.abort()
      denyFlights(true)
      saveFlightDraft(undefined)
      load(undefined)
    },Math.max(0,Date.parse(officeUntil)-Date.now()))
    return ()=>clearTimeout(timer)
  },[officeUntil,registrationTools?.tickets])
  function readTickets(owner:AbortSignal,action:'flightSettings'|'list'){
    return runAnnualRead(owner,async signal=>{
      const issuer=account&&'registrationOffice' in account&&account.registrationOffice
      if(!issuer||!authorityId||!api.officeView)throw Error()
      const binding={eventId,eventVersion,authorityId,assignmentId}
      clock?.recordRead()
      try{
        const proofId=await issuer.challenge({...binding,action:'tickets'},signal)
        signal.throwIfAborted()
        if(!registrationId(proofId)||!flightAccess())throw Error()
        const body={...binding,proofId,view:'tickets' as const,ticketDesk:{action,flightAware:true}}
        const result=action==='flightSettings'&&'flightSettings' in api&&typeof api.flightSettings==='function'
          ?await api.flightSettings({...binding,proofId},signal)
          :await api.officeView(body,signal)
        signal.throwIfAborted()
        if(!flightAccess())throw Error()
        return result
      }catch(reason){
        if(!signal.aborted)stop('ticketDesk',reason)
        throw reason
      }
    },{valid:flightAccess,wait:()=>Math.max(clock?.nextAutomaticRead()??0,waiting('summary')*1000,waiting('ticketDesk')*1000)})
  }
  async function run(command:Command,shortcut?:Purchase|null,restore?:TicketDraft,focused=false,rejected?:TicketDraft,renewal=false,detail?:DetailRead):Promise<void>{
    if(active.current&&renewing){tell('正在更新授權，請稍後再試。');return}
    const autoList=(focused||renewal)&&command.action==='list'&&registrationTools?.tickets
    if(!visible()||!autoList&&(waiting('ticketDesk')||waiting('summary'))||active.current||!authorityId||event.paused||!api.officeView)return
    if(restore&&drafts?.read(draftKey)!==restore){offer(undefined);tell('草稿已失效，請重新查詢。');return}
    const needsRevision=['previewFlight','applyFlight','claim','charge','confirmName'].includes(command.action)
    const ticketRevision=(needsRevision||command.action==='flight')?desk?.ticketRevision:undefined
    if(needsRevision&&(!registrationId(ticketRevision)||!registrationId(desk?.flightRevision))){
      load(undefined);tell('票務版本已失效，請重新查詢。');return
    }
    // Opening a person or the ticket list is an explicit staff request. Keep server cooldowns above.
    if((renewal||focused&&!person&&!embedded&&!focusCode)&&clock?.nextAutomaticRead()){tell('請稍後重新查詢。');return}
    const issuer=account&&'registrationOffice' in account&&account.registrationOffice
    if(!issuer){tell('無法取得票務授權。');return}
    const controller=new AbortController()
    const signal=autoList?controller.signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000),...(detail?[detail.signal]:[])])
    if(!detail)active.current=controller
    const {action}=command
    const write=!reads.has(action)
    const operationId=write?crypto.randomUUID():command.operationId
    const binding={eventId,eventVersion,authorityId,assignmentId}
    let sent=false
    if(!detail){
      if(!renewal){tell('');working(true);review(false)}else renewalBusy(true)
    }
    try{
      let next:Result
      if(autoList){
        next=await readTickets(signal,'list') as unknown as Result
      }else{
        if(!write)clock?.recordRead()
        const proofId=await issuer.challenge({...binding,action:'tickets'},signal)
        signal.throwIfAborted()
        if(!registrationId(proofId)||!visible())throw Error()
        if(command.confirmUpdated&&(!desk||Date.parse(desk.until)<=Date.now()||!registrationId(desk.recheckToken)||
            command.recheckToken!==desk.recheckToken||!recheckRow?.(command.codes![0])))throw Error()
        if((action==='previewFlight'||action==='applyFlight')&&(flightStale||!flightAccess()||!desk?.flightChangesEnabled||
          !(Date.parse(desk.until)>Date.now())||action==='applyFlight'&&!registrationId(command.previewToken)&&
          (command!==desk.preview||!registrationId(desk.flightPreview?.token))))throw Error()
        const body={...binding,proofId,view:'tickets' as const,ticketDesk:{...command,previewToken:action==='applyFlight'?command.previewToken??desk?.flightPreview?.token:undefined,flightAware:true,flightRevision:needsRevision?desk?.flightRevision:undefined,operationId,ticketRevision,batchId:['claim','charge','issue'].includes(action)?desk?.batchId:undefined}}
        if(write&&operationId){
          const prior=savedOperation(scope)
          if(prior){track(prior);load(undefined);tell('請先查詢原操作。');return}
          sessionStorage.setItem(scope,operationId)
          track(operationId)
        }
        if(write)onChange?.()
        sent=true
        next=await api.officeView(body,signal) as unknown as Result
      }
      signal.throwIfAborted()
      if(!visible()||next.eventId!==eventId||next.eventVersion!==eventVersion||!(Date.parse(next.until)>Date.now())||
        !Array.isArray(next.rows)||!next.rows.every(r=>r?.code&&r.name&&Object.hasOwn(states,r.state))||
        new Set(next.rows.map(r=>r.code)).size!==next.rows.length)throw Error()
      if(registrationTools?.tickets&&next.flightChangesEnabled===true&&(!validFlightGroups(next.flightGroups)||next.flightSegments!==undefined&&(!validSegments(next.flightSegments)||!Array.isArray(next.usedSegments)||!next.usedSegments.every(registrationId))))throw Error()
      // Validate every sensitive response before it can enter the table or a renewal.
      if(action==='recheck'||action==='detail'){
        const code=command.codes?.[0]
        if(!Array.isArray(next.details)||next.details.length!==1)throw Error()
        const passenger=next.rows.find(r=>r.code===code)
        if(!code||!passenger)throw Error()
        const supplied=passenger.passportSurname!==undefined||passenger.passportGivenNames!==undefined
          ? {surname:passenger.passportSurname,givenNames:passenger.passportGivenNames,blank:passenger.passportNameBlank}
          : undefined
        const {row,parts}=verifiedTicketRow(next.details[0],passenger.englishName,supplied)
        // Roster rechecks may open directly without an earlier ticket list.
        const listed=desk?.rows.find(r=>r.code===code)
        if(row[0]!==code||row[1]!==passenger.name||
          (listed&&(listed.name!==row[1]||!matchesPassengerName(listed,row[2],parts))))throw Error()
        next.details=[row]
        if(action==='detail'){
          const expected=detail?.person
          const pendingName=passenger.bookingNamePending===true&&expected?.bookingNamePending===true
          const booking=next.bookingNameInstructions?.[code]
          const progress=pendingName&&passenger.bookingState==='assigned'?'已交辦':
            ({ready:'可訂票',assigned:'已交辦',issued:'已出票',blocked:'待出票方確認填法'})[passenger.state]
          if(!detail||!expected||!desk||expected.code!==code||expected.name!==passenger.name||
            !listed||!matchesPassengerName(expected,row[2],parts)||
            expected.state!==passenger.state||passenger.state==='blocked'&&!pendingName||passenger.changed&&!pendingName||next.recheckToken||
            !registrationId(next.ticketRevision)||next.ticketRevision!==desk.ticketRevision||
            !registrationId(next.flightRevision)||next.flightRevision!==desk.flightRevision||
            row[11]!==progress||
            booking&&(!registrationId(booking.id)||booking.document!==passenger.passportDocument)||
            !row.slice(2,9).every(v=>v.trim()))throw Error()
          detail.show(row,Date.parse(next.until),parts,registrationId(passenger.passportDocument)?passenger.passportDocument:undefined,booking)
          return
        }else{
          passenger.passportSurname=parts?.surname
          passenger.passportGivenNames=parts?.givenNames
          passenger.passportNameBlank=parts?.blank
          const person=recheckRow?.(code)
          if(!person||!passenger.canRecheck||!passenger.changed||passenger.state!=='blocked'||(!passenger.flightGroup&&!allowsChoice(next,manager))||
            !registrationId(next.recheckToken)||!registrationId(next.batchId)||!registrationId(next.ticketRevision)||!registrationId(next.flightRevision)||
            row[11]!=='可訂票'||!row.every(value=>value.trim())||person[1]!==row[1]||person[7]!==row[9]||
            person[8]!==row[10]||person[9]!==row[4]||person[10]!==row[3])throw Error()
        }
      }else if(next.details?.length||next.recheckToken)throw Error()
      if(registrationTools?.tickets&&action==='list')markStale(false)
      if(renewal&&desk){
        if(Date.parse(desk.until)<=Date.now())return
        if(next.ticketRevision!==desk.ticketRevision||next.flightRevision!==desk.flightRevision||
            selectedCodes.length&&(!draftBasis(selectedCodes,next)||draftBasis(selectedCodes,next)!==draftBasis(selectedCodes,desk))){
          if(registrationTools?.tickets)markStale(true)
          tell('資料已變更，請重新查詢後核對。')
          return
        }
        load(old=>old===desk?{...next,initialEdit:old.initialEdit,restore:old.restore,start:old.start}:old)
        return
      }
      if(action==='previewFlight'&&(!registrationId(next.flightPreview?.token)||!next.flightChangesEnabled||
        ![next.flightPreview.affected,next.flightPreview.unassigned,next.flightPreview.locked].every(count=>Number.isSafeInteger(count)&&count>=0)||
        next.ticketRevision!==desk?.ticketRevision||next.flightRevision!==desk?.flightRevision||
        flightBasis(next.flightGroups)!==flightBasis(desk?.flightGroups)))throw Error()
      if(action==='previewFlight'||action==='applyFlight')saveFlightDraft(undefined)
      const change=command.flightChange
      const inManager=!!(registrationTools||rosterContext||desk?.flightSegments)&&!!change&&change.kind!=='verify'&&change.kind!=='assign'
      // A second group preserves existing assignments. The first can assign waiting passengers.
      const direct=inManager&&(change.kind.endsWith('Segment')||change.kind==='clearPlan'||(change.kind==='upsert'&&!change.id&&desk?.flightGroups?.length))
      if(action==='previewFlight'&&direct){
        active.current=null
        working(false)
        return run({...command,action:'applyFlight',previewToken:next.flightPreview!.token})
      }
      if((command.completeBooking||action==='issue')&&!command.codes?.every(c=>next.rows.some(r=>r.code===c&&issued(r))))throw Error()
      if(action==='status'){
        if(typeof next.completed!=='boolean')throw Error()
        if(!next.completed){review(true);tell('尚無完成紀錄，請查原單並請主管核對，勿重新送出。');return}
        clearOperation(operationId);tell('原操作已完成，請重新查詢。');return
      }
      if(write)clearOperation(operationId)
      if(action==='applyFlight'&&inManager)registrationTools?.flightsSaved?.()
      if(action==='note')panel?.saved()
      if(write&&resume&&command.codes?.some(code=>resume.codes.includes(code))&&['charge','amend','issue'].includes(action)){
        drafts?.clear();offer(undefined)
      }
      reconcile(action==='reconcile')
      // Open a shortcut only after an authorized, fresh whole-order lookup.
      let target:Purchase|null|undefined
      if(action==='charges'&&shortcut!==undefined){
        const eligible=command.codes?.every(c=>next.rows.some(r=>r.code===c&&recordable(r,next,manager)))
        if(eligible&&next.selectedPurchases&&next.purchases){
          if(shortcut===null){
            const code=command.codes?.length===1?command.codes[0]:undefined
            const missing=code&&remainingLeg(code,next.purchases)
            const unchanged=code&&desk&&missing&&missing===remainingLeg(code,desk.purchases??[])&&
              next.rows.some(r=>r.code===code&&r.state==='issued'&&r.paid&&r.flightGroup)&&
              receiptVersions(code,desk.purchases??[])===receiptVersions(code,next.purchases)&&
              desk.ticketRevision===next.ticketRevision&&desk.flightRevision===next.flightRevision
            if(unchanged||(!next.selectedPurchases.length&&!next.purchases.some(p=>p.lines.some(l=>command.codes?.includes(l.code)))&&
              command.codes?.every(c=>next.rows.some(r=>r.code===c&&!r.paid&&(!r.flightLocked||r.flightGroup)))))target=null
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
          target=original;restored=restore.fields
          tell('已恢復草稿，請核對後送出。')
        }else tell('交易或乘客資料已變更，請重新核對。')
      }
      const start=focused&&focusCode&&next.rows.some(r=>r.code===focusCode&&r.state==='ready')?focusCode:undefined
      if(start)rosterContext?.extras.find(r=>r.code===start)?.open('ticket')
      setEditingPerson(action==='charges'&&shortcut!==undefined?activePerson:undefined)
      setCodes(action==='previewFlight'?command.codes??[]:action==='recheck'?command.codes??[]:action==='charges'&&(!restore||restored)?command.codes??[]:[])
      refresh(n=>n+1);load({...next,showFlights:inManager,preview:action==='previewFlight'?{...command,action:'applyFlight'}:undefined,initialEdit:target,restore:restored,start})
      if(write)tell(command.completeBooking?'已登記購票':'已儲存')
    }catch(reason){
      if(controller.signal.aborted||detail?.signal.aborted)return
      const status=registrationFailureStatus(reason)
      const limited=stop('ticketDesk',reason)
      if(status===401||status===403){denyFlights(true);saveFlightDraft(undefined)}
      if(registrationTools?.tickets&&action==='list'&&desk&&Date.parse(desk.until)>Date.now()&&
        visible()&&![401,403,404,410].includes(status)){
        markStale(true)
        tell('資料已變更，請重新查詢後核對。')
        return
      }
      if(status===409&&registrationTools?.tickets&&command.flightChange){
        saveFlightDraft({change:command.flightChange,conflict:true,sequence})
      }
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
      if(status===401||status===403){tell('權限或資料已變更，請重新查詢。');return}
      if([400,404,409,410,422].includes(status)){
        tell(action==='charge'?'未能登記。請核對航段、金額和付款人。若已入帳，請從「查看紀錄」更新資料。':'資料或進度已變更，請核對最新版後再操作。')
        return
      }
      if(write&&!sent&&signal.aborted===false&&reason instanceof DOMException&&['QuotaExceededError','SecurityError'].includes(reason.name)){
        tell('無法保存操作編號，未送出。請確認瀏覽器允許工作階段儲存。');return
      }
      if(write&&sent){tell('操作結果未確認，請查詢原操作，勿重複購票或記帳。')}
      else tell('查詢失敗，請確認場次、權限及資料版本後再試。')
    }finally{
      if(active.current===controller){active.current=null;working(false);renewalBusy(false)}
    }
  }
  const setBusy=panel?.setBusy
  useLayoutEffect(()=>{
    setBusy?.(busy)
    return ()=>setBusy?.(false)
  },[setBusy,busy])
  const resumeActions=resume&&!pending&&!event.paused&&<div className="ticket-resume">
      <Button isDisabled={busy||!!delay} onPress={()=>run({action:'charges',codes:resume.codes},undefined,resume)}>{tr('繼續未完成的登記')}</Button>
      <Button variant="ghost" isDisabled={busy} onPress={()=>{drafts?.clear();offer(undefined)}}>{tr('捨棄草稿')}</Button>
    </div>
  if(registrationTools){
    const slot=registrationTools.tickets&&registrationTools.toolbarSlot
    return <>
      {slot&&!flightDenied&&createPortal(<FlightToolbar key={flightDraft?.sequence??'current'} draft={flightDraft?.change} discard={()=>saveFlightDraft(undefined)} conflict={flightDraft?.conflict}
        desk={desk} blocked={!flightAccess()||!!pending||!!resume||!!desk?.preview} wait={delay}
        loading={busy||opening||renewing} failed={flightStale||!!message&&!desk}
        read={async signal=>flightSettings(await readTickets(signal,'flightSettings'),eventId,eventVersion)} deny={()=>{denyFlights(true);active.current?.abort();load(undefined);back()}}
        reload={()=>void run({action:'list'})} preview={(flightChange,codes)=>void run({action:'previewFlight',flightChange,codes})}/>,slot)}
      {message&&registrationTools.tickets&&<p role="status">{tr(message)}</p>}
      {pending&&registrationTools.tickets&&!event.paused&&!flightDenied&&<Button isDisabled={busy||!!delay}
        onPress={()=>run({action:'status',operationId:pending})}>{tr('查詢原操作')}</Button>}
      {desk&&<Queue compact={compact} dismissPreview={()=>{
        if(desk.preview?.flightChange)saveFlightDraft({change:desk.preview.flightChange,conflict:false,sequence})
        load({...desk,preview:undefined,flightPreview:undefined})
      }} refreshList={!pending&&!event.paused?()=>run({action:'list'}):undefined} clearList={()=>{active.current?.abort();remember(undefined);load(undefined)}} readDetail={detail=>run({action:'detail',codes:[detail.person.code]},undefined,undefined,false,undefined,false,detail)} busy={busy} renewing={renewing} notice={message} capture={capture} recheckRow={recheckRow} preview={desk.preview} resumeActions={resumeActions} start={desk.start} position={position} remember={remember} restore={desk.restore} operationScope={scope} draftKey={draftKey} focusCode={focusCode} initialEdit={desk.initialEdit} reconciled={reconciled} selectedCodes={selectedCodes} key={sequence} desk={desk} manager={manager} person={person} run={(c,shortcut,rejected)=>run(c,shortcut,undefined,false,rejected)} verify={access.verify} allowExport={manager&&allowExport}/>}
    </>
  }
  if(embedded&&!desk&&!resume&&!pending&&!message&&!delay&&(opening||busy))return <AnnualLoading/>
  const content=<section className="annual-desk ticket-desk sentry-block" data-sentry-block="">
    <div className="ticket-tools" data-embedded={!!embedded && !!desk && !pending}>
      {!person&&!embedded&&<Button variant="ghost" onPress={back} isDisabled={busy}>{tr('返回')}</Button>}
      {event.paused?<p>{tr('本場已暫停。')}</p>:pending?
        <Button isDisabled={busy||!!delay} onPress={()=>run({action:'status',operationId:pending})}>{tr('查詢原操作')}</Button>:
        !busy&&!((embedded||person)&&desk)&&<Button variant={desk||resume?'secondary':'primary'} isDisabled={busy||!!delay} onPress={()=>run({action:'list'})}>{tr(desk||person?'重新查詢':'查詢機票名單')}</Button>}
      {embedded&&!desk&&rosterContext.officeActions&&<AnnualMore items={rosterContext.officeActions} disabled={busy}/>}
      {desk&&!person&&!embedded&&<Button variant="ghost" isDisabled={busy} onPress={()=>{active.current?.abort();remember(undefined);load(undefined)}}>{tr('隱藏資料')}</Button>}
    </div>
    {!!delay&&<p role="status">{tr('請等候 {0} 秒',delay)}</p>}
    {!desk&&resumeActions}
    {busy&&<p role="status">{tr('核對權限與資料中…')}</p>}
    {message&&<p role="status">{tr(message)}</p>}
    {!busy&&pending&&<p>{tr('待核對操作')} <code>{pending}</code>
      {checked&&<Button variant="secondary" onPress={()=>{clearOperation(pending);tell('已清除提示，請重新查詢原單。')}}>{tr('已與主管核對原單，清除提示')}</Button>}
    </p>}
    {desk&&<fieldset disabled={busy} inert={!!delay} className="ticket-work">
      <Queue compact={compact} refreshList={!pending&&!event.paused?()=>run({action:'list'}):undefined} clearList={()=>{active.current?.abort();remember(undefined);load(undefined)}} readDetail={detail=>run({action:'detail',codes:[detail.person.code]},undefined,undefined,false,undefined,false,detail)} busy={busy} renewing={renewing} notice={message} capture={capture} recheckRow={recheckRow} preview={desk.preview} resumeActions={resumeActions} start={desk.start} position={position} remember={remember} restore={desk.restore} operationScope={scope} draftKey={draftKey} focusCode={focusCode} initialEdit={desk.initialEdit} reconciled={reconciled} selectedCodes={selectedCodes} key={sequence} desk={desk} manager={manager} person={person} run={(c,shortcut,rejected)=>run(c,shortcut,undefined,false,rejected)} verify={access.verify} allowExport={manager&&allowExport}/>
    </fieldset>}
  </section>
  if(panel&&person)return panel.target?createPortal(content,panel.target):null
  if(panel?.target&&!desk)return createPortal(content,panel.target)
  return person?<Sheet title={tr('同工備註')} busy={busy} close={back}>{content}</Sheet>:content
}

type DetailRead={person:Passenger;signal:AbortSignal;show:(row:string[],until:number,parts?:PassportNameParts,document?:string,booking?:BookingNameInstruction)=>void}
type ReadDetail=(detail:DetailRead)=>Promise<void>

function matchesPassengerName(person:Passenger,name:string,parts?:PassportNameParts){
  if(person.passportSurname===undefined&&person.passportGivenNames===undefined)return person.englishName===name
  return !!parts&&person.passportSurname===parts.surname&&person.passportGivenNames===parts.givenNames&&person.passportNameBlank===parts.blank
}

// The sheet owns the only document copy. Never store it in queue/draft state.
function PassengerDocument({person,read,confirmName,children}:{person:Passenger;read:ReadDetail;confirmName:(input:BookingNameConfirmation)=>void;children?:React.ReactNode}){
  const tr=useStaffCopy()
  const [data,setData]=useState<{person:Passenger;row:string[]|null;parts?:PassportNameParts;document?:string;booking?:BookingNameInstruction}>()
  const row=data?.person===person?data.row:undefined
  const request=useEffectEvent(read)
  useLayoutEffect(()=>{
    const controller=new AbortController()
    let timer:ReturnType<typeof setTimeout>|undefined
    let shown=false
    void request({person,signal:controller.signal,show:(values,until,parts,document,booking)=>{
      if(controller.signal.aborted)return
      shown=true
      setData({person,row:values,parts,document,booking})
      timer=setTimeout(()=>setData({person,row:null}),Math.max(0,until-Date.now()))
    }}).finally(()=>{if(!shown&&!controller.signal.aborted)setData({person,row:null})})
    return ()=>{controller.abort();clearTimeout(timer)}
  },[person])
  if(!row)return <p role="status">{tr(row===null?'目前無法顯示護照資料，請重新開啟詳情。':'正在讀取護照資料')}</p>
  return <section className="ticket-detail">
    <h4>{tr('護照資料')}</h4>
    <dl><PassportNameRows name={row[2]} parts={data?.parts} />
    {[6,8,3,4,5,7,9,10].map(i=><div key={i}>
      <dt>{tr(columns[i])}</dt><dd>{row[i]||'—'}
      {i===6&&row[i]&&row[i]!=='-'&&row[i]!=='—'&&<CopyField value={row[i]} label="複製護照號碼"/>}</dd>
    </div>)}</dl>
    {person.canConfirmBookingName&&data?.document&&<BookingNameForm key={data.document} document={data.document} value={data.booking} save={confirmName} />}
    {children}
  </section>
}
type QueueProps={compact:boolean;dismissPreview?:()=>void;refreshList?:()=>void;clearList:()=>void;readDetail:ReadDetail;busy:boolean;renewing:boolean;notice:string;capture:React.Ref<()=>void>;recheckRow?:Props['recheckRow'];preview?:Command;resumeActions?:React.ReactNode;operationScope:string;start?:string;position?:ViewPosition;remember:(p:ViewPosition)=>void;restore?:DraftFields;draftKey:string;initialEdit?:Purchase|null;reconciled:boolean;selectedCodes:string[];desk:Result;focusCode?:string;person?:string;manager:boolean;allowExport?:boolean;run:(c:Command,shortcut?:Purchase|null,rejected?:TicketDraft)=>void;verify:(f:()=>void,delay?:number)=>void}
function ReportAction({publish,label,run}:{publish:(items:DeskAction[])=>void;label:string;run:()=>void}){
  const latest=useRef(run)
  useLayoutEffect(()=>{latest.current=run})
  useLayoutEffect(()=>{
    publish([{id:'reconcile',label,run:()=>latest.current()}])
    return ()=>publish([])
  },[publish,label])
  return null
}

function Queue({compact,dismissPreview,refreshList,clearList,readDetail,busy,renewing,notice,capture,recheckRow,preview,resumeActions,operationScope,start,position,remember,restore,draftKey,focusCode,initialEdit,desk,reconciled,selectedCodes,person,manager,run:request,verify,allowExport}:QueueProps){
  const tr=useStaffCopy()
  const drafts=useTicketDraft()
  const roster=useContext(TicketRoster)
  const tools=useContext(RegistrationTools)
  const panel=useContext(PersonPanel)
  const [receiptCode,showReceipt]=useState<string>()
  const {columns:visibleColumns,columnLabel,showColumns,dialog}=useTicketColumns()
  const [accounts,showAccounts]=useState(false)
  const flightPanel=useRef<HTMLDivElement>(null)
  const [managing,manage]=useState(!!desk.showFlights)
  const [receiptChecked,checkReceipt]=useState(false)
  const changeEnabled=manager&&desk.flightChangesEnabled===true&&!!desk.flightRevision
  const extras=new Map(roster?.extras.map(r=>[r.code,r]))
  const authorizedCodes=new Set(desk.rows.map(r=>r.code))
  const rows=[...desk.rows,...Array.from(extras.values()).filter(r=>!authorizedCodes.has(r.code))]
  const [flight,setFlight]=useState(position?.flight??'')
  const [page,go]=useState(position?.page??1)
  const groups=desk.flightGroups??[]
  const multi=groups.length>1
  const names=new Set<string>()
  const duplicates=new Set<string>()
  for(const {name} of rows){
    if(names.has(name))duplicates.add(name)
    names.add(name)
  }
  const [records,setRecordOnly]=useState(false)
  const recordOnly=panel?.recordOnly??records
  const [expanded,expand]=useState<string|undefined>(start)
  const grid=useRef<HTMLTableElement>(null)
  const [scope,filter]=useState(position?.scope??'全部')
  const [sort,order]=useState(position?.sort==='家族'||position?.sort==='家族／家園'?'家園':position?.sort==='英文名字'?'護照英文姓':position?.sort??'編號')
  const [direction,setDirection]=useState<SortDirection>(position?.direction??'asc')
  const headings=['姓名／編號','家園','兒童年齡','訂單進度','金額','護照英文姓','護照英文名','購票日期','訂單編號','電子機票編號','航空公司訂位代號（PNR）','同工備註']
  function changeSort(key:string){
    verify(()=>{order(key);setDirection(key===sort&&direction==='asc'?'desc':'asc');search(input);go(1)})
  }
  const [term,search]=useState(position?.term??focusCode??'')
  const [input,typeSearch]=useState(term)
  const [codes,select]=useState<string[]>(selectedCodes)
  const [localNote,setNote]=useState(person)
  const note=panel?panel.tab==='notes'?panel.code:undefined:localNote
  const [confirm,ask]=useState<Command|undefined>(preview)
  const [localDraft,changeDraft]=useState({correction:'',text:''})
  const draft=panel?.draft??localDraft
  const change=panel?.change??changeDraft
  const {correction}=draft
  const [updated,confirmUpdate]=useState(false)
  const [restored,resetDraft]=useState(restore)
  const [editing,edit]=useState<Purchase|null|undefined>(initialEdit)
  function reset(){select([]);setNote(undefined);edit(undefined);ask(undefined)}
  const org=useAffiliation(rows.map(r=>r.groups),verify,()=>{search(input);go(1)},position)
  const blocked=(r:Passenger)=>extras.get(r.code)?.blockedReason
  const canRecord=(r:Passenger)=>!blocked(r)&&recordable(r,desk,manager)
  const readyForPurchase=(r:Passenger)=>r.state==='ready'&&canRecord(r)
  const canonical=rows.some(r=>!!r.ticketProgress)
  const pendingLabel=canonical?progressLabels.pending:'待購票'
  const purchasedLabel=canonical?progressLabels.purchased:'已購票'
  const options=['全部',pendingLabel,...(canonical?[progressLabels.booking]:[]),purchasedLabel,'需處理']
  const filters:Record<string,(r:Passenger)=>boolean>={
    '全部':()=>true,[pendingLabel]:r=>r.ticketProgress ? r.ticketProgress==='pending' : readyForPurchase(r)||r.state==='assigned'&&!r.paid,
    ...(canonical&&{[progressLabels.booking]:(r:Passenger)=>r.ticketProgress==='booking'}),
    [purchasedLabel]:r=>r.ticketProgress ? r.ticketProgress==='purchased' : issued(r),'需處理':r=>r.state==='blocked'||!!r.itineraryReview||!!blocked(r),
    '已選取':r=>codes.includes(r.code)
  }
  for(const item of extras.values())for(const task of item.tasks)filters[task]=r=>!!extras.get(r.code)?.tasks.includes(task)
  function values(r:Passenger){
    const lines=byCode.get(r.code)
    switch(sort){
      case '姓名':return r.name
      case '家園':return affiliation(r.groups)
      case '兒童年齡':return r.age
      case '訂單進度':return ticketProgress(r,tr)
      case '金額':return lines?.reduce((total,item)=>total+item.line.amount,0)
      case '護照英文姓':return passengerPassportParts(r)?.surname
      case '護照英文名':return passengerPassportParts(r)?.givenNames
      case '購票日期':return lines?.map(l=>l.purchase.purchaseDate||l.purchase.date).sort()[0]
      case '訂單編號':return lines?.map(l=>l.purchase.platformOrder).join()
      case '電子機票編號':return lines?.map(l=>l.line.ticketNumber).join()
      case '航空公司訂位代號（PNR）':return lines?.map(l=>l.line.bookingCode||l.purchase.bookingCode).join()
      case '同工備註':return desk.notes?.find(n=>n.code===r.code)?.text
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
    [r.name,r.code,affiliation(r.groups),r.englishName,r.passportSurname,r.passportGivenNames,r.flightGroup?.name,r.flightGroup?.flight.outFlight,r.flightGroup?.flight.backFlight,
      ...(byCode.get(r.code)??[]).flatMap(({purchase:p,line:l})=>[p.ref,p.platform,p.platformOrder,l.ticketNumber,l.bookingCode||p.bookingCode]),...(desk.notes??[]).filter(n=>n.code===r.code).map(n=>n.text)]
    .some(v=>v?.toLowerCase().includes(query))),values,direction,tr.locale)
  const results=matching.filter(filters[scope]??filters['全部'])
  const {pages,current,rows:visible}=annualPage(results,page)
  const ticketPosition=roster?.ticketPosition
  useLayoutEffect(()=>{
    if(!ticketPosition||person||focusCode)return
    ticketPosition.current={term:input,sort,direction,scope:scope==='已選取'?'全部':scope,flight,page:current,
      home:org.home,expires:Date.parse(desk.until)}
  },[ticketPosition,person,focusCode,input,sort,direction,scope,flight,current,org.home,desk.until])
  const pageCodes=visible.filter(r=>authorizedCodes.has(r.code)&&!blocked(r)).map(r=>r.code)
  const pageSelected=pageCodes.length>0&&pageCodes.every(c=>codes.includes(c))
  const combined=[...new Set([...codes,...pageCodes])]
  const selected=rows.filter(r=>codes.includes(r.code))
  const hidden=selected.filter(r=>!results.includes(r))
  const [choice,setChoice]=useState(restore?.flightChoice)
  const mixed=new Set(selected.map(r=>[r.flightGroup?.id,r.flightGroup?.version].join('/'))).size>1
  const [individual,setIndividual]=useState<Record<string,string>>(restore?.individual??{})
  const editable=editing===null&&allowsChoice(desk,manager)?selected.filter(r=>
    !r.flightLocked&&!r.paid&&(r.state==='ready'||!!desk.recheckToken)):[]
  const completeRoutes=selected.every(r=>r.flightGroup)
  const preset=editable[0]?.flightGroup?.id
  const chosen=choice??(editable.some(r=>r.flightGroup?.id!==preset)?'individual':preset)??(groups.length===1?groups[0].id:'')
  const flightOptions=groups.map(g=>({id:g.id,label:[g.name,g.flight.outFlight+' / '+g.flight.backFlight,g.flight.outDate,g.flight.outTime].filter(Boolean).join(' · ')}))
  const individualChoice=(r:Passenger)=>individual[r.code]??r.flightGroup?.id??''
  const changes:Record<string,string>={}
  const routed=selected.map(r=>{
    if(!editable.includes(r))return r
    const id=chosen==='individual'?individualChoice(r):chosen
    const flightGroup=groups.find(g=>g.id===id)
    if(flightGroup&&(flightGroup.id!==r.flightGroup?.id||flightGroup.version!==r.flightGroup.version))changes[r.code]=flightGroup.id
    return {...r,flightGroup}
  })
  const flightGroupIds=Object.keys(changes).length?changes:undefined
  const routeRequired=editable.length>0&&routed.some(r=>!r.flightGroup)
  const receiptKey=routed.map(r=>r.flightGroup?.version).join('/')
  const keepMixed=!routeRequired&&new Set(routed.map(r=>r.flightGroup?.id+'/'+r.flightGroup?.version)).size>1
  const missingSnapshot=(r:Passenger)=>!!r.flightLocked&&!r.flightGroup
  const verifiedGroups=desk.flightGroups?.filter(g=>g.flight.outZone&&g.flight.backZone)??[]
  const canVerify=(r:Passenger)=>changeEnabled&&r.canVerifyFlight&&missingSnapshot(r)&&r.state==='assigned'&&!r.paid&&!byCode.has(r.code)
  function clear(choice='全部'){verify(()=>{org.clear();setFlight('');search('');typeSearch('');filter(choice);go(1)})}
  const hasUnpurchasedLeg=selected.every(r=>!missingSnapshot(r)&&
    (!r.paid&&!byCode.has(r.code)||issued(r)&&!!remainingLeg(r.code,purchases??[])))
  const canRecordSelection=selected.length===codes.length&&selected.length>0&&selected.every(r=>canRecord(r)&&(!r.paid&&!missingSnapshot(r)||byCode.has(r.code)))
  const notes=(desk.notes??[]).filter(n=>n.code===note)
  function run(command:Command,shortcut?:Purchase|null,rejected?:TicketDraft){
    if(panel&&!person&&!['note','charges','claim','charge','amend','confirmName'].includes(command.action)&&!panel.leave())return
    const anchor=command.codes?.[0]??codes[0]??position?.anchor
    remember({term,sort,direction,scope,flight,page:current,home:org.home,anchor,index:results.findIndex(r=>r.code===anchor)})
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
  const batch=useRef<HTMLDivElement>(null)
  function selectForFlight(code:string){
    select([code])
    requestAnimationFrame(()=>batch.current?.querySelector<HTMLButtonElement>('.hhc-select__trigger')?.focus())
  }
  const localDirty=useRef(!!restore)
  const sharedDirty=panel?.purchaseDirty
  const dirty=sharedDirty??localDirty
  useLayoutEffect(()=>{
    if(sharedDirty)return ()=>{sharedDirty.current=false}
  },[sharedDirty])
  const formStart=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    if(editing!==undefined||confirm||note||desk.details?.length)formStart.current?.focus()
  },[editing,confirm,note,desk.details])
  if(purchases&&allowExport&&reconciled)return <TicketReport rows={desk.rows} purchases={purchases}
    back={()=>submit({action:'list'})} download={worksheet=>verify(()=>downloadTickets(purchases,desk.rows,desk.until,worksheet?desk.notes??[]:undefined))}/>
  const reviewChange=confirm?.flightChange
  if(managing&&changeEnabled&&reviewChange&&confirm){
    const previous=groups.find(group=>group.id===reviewChange.id)
    const closeReview=()=>{ask(undefined);dismissPreview?.()}
    return <Sheet title={tr('確認航班異動')} busy={busy} close={closeReview}>
      <div className="flight-review">
        <strong>{tr(changeLabels[reviewChange.kind])} · {reviewChange.name??previous?.name}</strong>
        {previous&&<section>{reviewChange.flight&&<strong>{tr('原航班')}</strong>}<FlightLegs flight={previous.flight}/></section>}
        {reviewChange.flight&&<section>{previous&&<strong>{tr('變更後')}</strong>}<FlightLegs flight={reviewChange.flight}/></section>}
        {reviewChange.kind==='upsert'&&!!desk.flightPreview?.affected&&<p>{tr('此變更會套用至尚未鎖定的乘客。')}</p>}
        <footer>
          <Button variant="secondary" isDisabled={busy} onPress={closeReview}>{tr('取消')}</Button>
          <Button isDisabled={busy} onPress={()=>run(confirm)}>{tr(changeLabels[reviewChange.kind])}</Button>
        </footer>
      </div>
    </Sheet>
  }
  if(confirm)return <div className="ticket-confirm">
    <h3 tabIndex={-1} ref={formStart}>{tr(({issue:'完成舊單',applyFlight:'確認航班異動'} as Partial<Record<Action,string>>)[confirm.action]??'確認操作')}</h3>
    {selected.map(r=><p key={r.code}>{r.code} · {r.name} · {ticketProgress(r,tr)} · {r.flightGroup?flightLabel(r.flightGroup):tr(r.flightLocked?'歷史航班未知':'—')}</p>)}
    {confirm.flightChange&&desk.flightPreview&&<>
      <p>{tr(changeLabels[confirm.flightChange.kind])} · {desk.flightGroups?.find(g=>g.id===confirm.flightChange?.id)?.name??tr(confirm.flightChange.kind==='upsert'?'新增':'待安排')} {confirm.flightChange.name&&' → '+confirm.flightChange.name}</p>
      {desk.flightGroups?.filter(g=>g.id===confirm.flightChange?.id).map(g=><p key={g.id}>{itinerary(g.flight)}</p>)}
      {confirm.flightChange.flight&&<p>{itinerary(confirm.flightChange.flight)}</p>}
      {confirm.flightChange.kind==='verify'&&<label><Checkbox checked={receiptChecked} onChange={e=>checkReceipt(e.target.checked)}/>
        {tr('我已核對原始憑證、乘客與去回班次。補登後即鎖定，不會新增扣款。')}</label>}
      <p>{tr('影響 {0} 人，待安排 {1} 人，已鎖定 {2} 人',desk.flightPreview.affected,desk.flightPreview.unassigned,desk.flightPreview.locked)}</p>
    </>}

    <div className="ticket-footer"><Button variant="secondary" onPress={()=>{ask(undefined);if(confirm.action==='applyFlight')dismissPreview?.()}}>{tr('返回核對')}</Button>
    <Button isDisabled={confirm.flightChange?.kind==='verify'&&!receiptChecked} onPress={()=>submit(confirm)}>{tr(confirm.action==='issue'?'完成舊單':'確認送出')}</Button></div>
  </div>
  let editor
  if(note){
    const correcting=notes.find(n=>n.id===correction)
    editor=<fieldset className="staff-notes" disabled={busy}>
    {!panel&&<h3 tabIndex={-1} ref={formStart}>{passenger?.name&&passenger.name+' · '}{note}</h3>}
    {!person&&notice&&<p role="status">{tr(notice)}</p>}
    {notes.map(n=><p key={n.id}>{n.author} · {n.at} {n.corrects&&tr('訂正')}<br/><span className="note-body">{n.text}</span></p>)}
    {(manager||passenger)&&<form autoComplete="off" onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      submit({action:'note',codes:[note],text:String(data.get('text')).trim(),corrects:correcting?.id})
    }}>
      <div className="annual-query">
        {canCorrect&&notes.length>0&&<Select label={tr('訂正紀錄')} selectedKey={notes.some(n=>n.id===correction)?correction:'new'} onSelectionChange={correction=>change({...draft,correction})} items={[{id:'new',label:tr('新增備註')},...notes.map(n=>({id:n.id,label:tr('訂正')+' · '+n.author+' · '+n.at}))]}/>}
        <div className="operations-field"><textarea rows={4} aria-label={tr('備註內容')} required maxLength={500} name="text" value={draft.text} onChange={e=>change({...draft,text:e.target.value})}/></div>
        <Button type="submit" isDisabled={!draft.text.trim()}>{tr('儲存備註')}</Button>
      </div>
    </form>}
    </fieldset>
    if(person)return editor
    if(!panel)return <Sheet title={tr('同工備註')} busy={busy} close={()=>{if(!draft.text.trim()||window.confirm(tr('捨棄尚未儲存的備註？')))setNote(undefined)}}>{editor}</Sheet>
  }
  function snapshot(fields:DraftFields):TicketDraft|undefined{
    const basis=draftBasis(codes,desk)
    if(!basis||!drafts||savedOperation(operationScope))return
    return {scope:draftKey,codes,basis,until:Date.parse(desk.until),fields:{...fields,flightChoice:choice,individual},editing:editing?.ref}
  }
  function closePurchase(){
    if(dirty.current&&!window.confirm(tr('捨棄尚未儲存的購票資料？')))return
    dirty.current=false
    resetDraft(undefined)
    setChoice(undefined)
    setIndividual({})
    edit(undefined)
    if(!desk.recheckToken&&(panel||(!editing&&codes.length===1)))select([])
  }
  let form
  if(editing!==undefined){
    const instructions=editing?[]:selected.flatMap(r=>{
      const booking=desk.bookingNameInstructions?.[r.code]
      return booking&&registrationId(booking.id)?[{r,booking}]:[]
    })
    const nameConfirmations=instructions.length
      ? Object.fromEntries(instructions.map(({r,booking})=>[r.code,booking.id]))
      : undefined
    const defaultLegs=editing?undefined:Object.fromEntries(codes.map(code=>{
      const remaining=remainingLeg(code,purchases??[])
      const confirmed=desk.bookingNameInstructions?.[code]?.leg
      return [code,remaining??(confirmed==='out'||confirmed==='back'?confirmed:undefined)]
    }))
    form=<>
    {(busy||renewing||notice)&&<p role="status">{busy?tr('核對權限與資料中…'):renewing?tr('正在更新授權，請稍後再試。'):tr(notice)}</p>}
    {editable.length>0&&multi&&<div className="purchase-flight">
      <Select label={tr(editable.length===selected.length?'航班':'尚未鎖定的乘客航班')} placeholder={tr('請選擇航班')} selectedKey={chosen}
        onSelectionChange={id=>{dirty.current=true;setChoice(id)}}
        items={editable.length>1?[...flightOptions,{id:'individual',label:tr('依乘客分別選擇')}]:flightOptions}/>
      {chosen==='individual'&&editable.map(r=><Select key={r.code} label={duplicates.has(r.name)?r.name+' · '+r.code:r.name}
        placeholder={tr('選擇航班')} selectedKey={individualChoice(r)} items={flightOptions}
        onSelectionChange={id=>{dirty.current=true;setIndividual({...individual,[r.code]:id})}}/>)}
    </div>}
     <PurchaseRoute passengers={editing?selected.filter(r=>editing.lines.some(l=>l.code===r.code)):routed} choosing={routeRequired}/>
    {instructions.map(({r,booking})=><section key={r.code} className="ticket-detail">
      <h4>{r.name} · {tr('出票方確認的姓名填法')}</h4>
      <p>{booking.platform} · {booking.order} · {booking.bookingCode} · {tr(legs[booking.leg])} · {booking.segments}</p>
      <dl>
        <div><dt>{tr('訂位姓氏')}</dt><dd>{booking.surname||'—'}</dd></div>
        <div><dt>{tr('訂位名字')}</dt><dd>{booking.givenNames||'—'}</dd></div>
      </dl>
    </section>)}
    <TicketPurchase receiptKey={receiptKey} dirty={dirty} defaultLegs={defaultLegs} pending={busy||renewing||routeRequired||instructions.some(({r})=>!!changes[r.code])||selected.some(r=>!!blocked(r))} capture={capture} payerPanel={roster?.payerPanel} mixed={!editing&&keepMixed} restore={restored} stash={fields=>{
      const draft=snapshot(fields)
      if(draft)drafts?.save(draft)
    }} headingRef={formStart} cancel={closePurchase} manager={manager} history={purchases??authorized} nextOrder={desk.nextOrder} nextRef={desk.nextRef} names={new Map([...(roster?.payers??[]),...desk.rows.map(r=>[r.code,r.name] as const)])} existing={editing??undefined} codes={codes} save={(purchase,fields)=>run({
      action:editing?'amend':'charge',...(desk.recheckToken?{confirmUpdated:true as const,recheckToken:desk.recheckToken}:{}),flightGroupIds,nameConfirmations,mixedReceipt:!editing&&keepMixed||undefined,completeBooking:editing?undefined:true,purchase,codes:editing?
        [...new Set(authorized?.filter(p=>p.order===editing.order).flatMap(p=>p.lines.map(l=>l.code)))]:codes
    },undefined,snapshot(fields))}/>
    </>
    if(!panel)return <Sheet title={tr(editing?'編輯紀錄':'登記購票')} close={closePurchase} busy={busy}>{form}</Sheet>
  }
  const updatedCode=desk.recheckToken?desk.details?.[0][0]:undefined
  const updatedFlight=updatedCode?desk.rows.find(r=>r.code===updatedCode)?.flightGroup:undefined
  if(desk.details?.length)return <section className="ticket-detail">
    <h3 tabIndex={-1} ref={formStart}>{tr('乘客資料')}</h3>
    {updatedCode&&<><p role="alert">{tr('舊檔已失效。請查看此人最新訂票資料，本次訂票只使用剛查詢的新版。')}</p>
      {updatedFlight?<p>{flightLabel(updatedFlight)} · {itinerary(updatedFlight.flight)}</p>:<p>{tr('請在登記購票時選擇航班。')}</p>}</>}
    {desk.details?.map(row=>{
      const passenger=desk.rows.find(r=>r.code===row[0])
      return <dl key={row[0]}>
        <PassportNameRows name={row[2]} parts={passenger&&passengerPassportParts(passenger)} />
        {row.map((v,i)=>i!==2&&<div key={i}><dt>{tr(columns[i])}</dt><dd>{i===11&&v==='已交辦'?tr('待購票'):v}</dd></div>)}
      </dl>
    })}
    {updatedCode&&<><label><Checkbox checked={updated} onChange={e=>confirmUpdate(e.target.checked)}/>
      {tr('已停用舊檔，查驗原訂單確認不會重複訂票，並逐項核對此人新版資料。')}</label>
      <Button isDisabled={!updated||!checked} onPress={()=>edit(null)}>{tr('登記購票')}</Button></>}
    <Button variant="secondary" onPress={()=>submit({action:'list'})}>{tr('返回清單')}</Button>
  </section>
  function leaveRow(){
    if(!person&&panel&&!panel.leave())return false
    expand(undefined)
    return true
  }
  const selectedRow=panel&&rows.find(r=>r.code===panel.code)
  const body=panel?.tab==='notes'?editor:panel?.tab==='ticket'&&selectedRow?form??renderRow(selectedRow,true):null
  if(person&&panel)return body
  const openFlights=()=>{
    if(flightPanel.current&&!flightPanel.current.closest('[inert],fieldset:disabled'))manage(true)
  }
  const flightActionLabel=tr(desk.flightSegments||groups.length?'管理航班':'新增航班')
  const flightButton=<Button variant="secondary" aria-label={flightActionLabel} isDisabled={busy} onPress={openFlights}>
    <Plane size={16} aria-hidden/><span className="annual-tool-label">{flightActionLabel}</span>
  </Button>
  const flightManager=managing&&changeEnabled&&<Sheet title={tr('管理航班')} busy={busy} close={()=>manage(false)}>
    {notice&&<p role="status">{tr(notice)}</p>}
    <div inert={busy}>
      {desk.flightSegments?<FlightManager segments={desk.flightSegments} used={desk.usedSegments??[]} rows={desk.rows}
        save={(flightChange,codes)=>submit({action:'previewFlight',flightChange,codes})}/>:
        <TicketFlights panel busy={busy} rows={desk.rows} groups={groups} preview={flightChange=>submit({action:'previewFlight',flightChange})}/>}
    </div>
  </Sheet>
  if(tools){
    return <>
      {panel?.target&&createPortal(editor,panel.target)}
      {tools.tickets&&allowExport&&tools.setActions&&!busy&&<ReportAction
          publish={tools.setActions} label={tr('匯出與對帳')} run={()=>submit({action:'reconcile'})}/>}
    </>
  }
  const more=[
    ...(compact&&changeEnabled?[{id:'flights',label:flightActionLabel,run:openFlights}]:[]),
    {id:'columns',label:columnLabel,run:showColumns},
    ...(compact&&allowExport?[{id:'report',label:tr('匯出與對帳'),run:()=>submit({action:'reconcile'})}]:[]),
    ...(compact&&refreshList?[{id:'refresh',label:tr('重新查詢'),run:refreshList}]:[]),
    ...(roster?.accounts?[{id:'accounts',label:tr('歷次票款與代墊人'),run:()=>showAccounts(true)}]:[]),
    ...(roster?.officeActions??[]),
    {id:'clear',label:tr('清除本頁資料'),run:clearList}
  ]
  const sorted=sort!=='編號'||direction!=='asc'
  return <>
    {panel?.target&&createPortal(<fieldset disabled={busy} className="person-content">{body}</fieldset>,panel.target)}
    {resumeActions}
    {!compact&&roster?.flightSlot&&changeEnabled&&createPortal(flightButton,roster.flightSlot)}
    {roster&&dialog}
    {accounts&&roster?.accounts&&<Sheet title={tr('歷次票款與代墊人')} close={()=>showAccounts(false)} busy={busy}>{roster.accounts}</Sheet>}
    {flightManager}
    <div className="ticket-flights" ref={flightPanel} data-linked={!!roster?.flightSlot&&changeEnabled}>
      {!roster&&allowExport&&<Button size="sm" variant="ghost" onPress={()=>submit({action:'reconcile'})}>{tr('匯出與對帳')}</Button>}
      {!(desk.flightSegments??groups).length&&<span>{tr('尚未設定航班')}{!changeEnabled&&!desk.legacyFlightEnabled&&tr('，請聯絡管理員')}</span>}
      {!roster&&!desk.flightSegments&&groups.length===1&&<span>{groups[0].name} · {groups[0].flight.outDate} {groups[0].flight.outFlight} ／ {groups[0].flight.backDate} {groups[0].flight.backFlight}</span>}
      {!changeEnabled&&manager&&desk.legacyFlightEnabled&&desk.ticketRevision&&<LegacyFlight value={desk.flight} save={flight=>submit({action:'flight',flight})}/>}
      {!roster&&changeEnabled&&desk.flightSegments&&flightButton}
      {!roster&&changeEnabled&&!desk.flightSegments&&<TicketFlights rows={desk.rows} groups={desk.flightGroups??[]} preview={flightChange=>submit({action:'previewFlight',flightChange})}/>}
    </div>
    <AnnualTableToolbar className="booking-query" data-multi={multi} actions={roster&&<>
          {!compact&&<>
            {changeEnabled&&!roster.flightSlot&&flightButton}
            {allowExport&&<Button variant="secondary" onPress={()=>submit({action:'reconcile'})}>{tr('匯出與對帳')}</Button>}
            {refreshList&&<AnnualRefresh disabled={busy} reload={refreshList}/>}
          </>}
          <AnnualMore items={more} disabled={busy}/>
        </>}>
      <AnnualSearch filtered={roster?!!org.active||!!flight||sorted||scope!=='全部':undefined} label={tr('搜尋機票')} placeholder={tr('姓名、票號、訂單或備註')} value={input} onValueChange={v=>{typeSearch(v);verify(()=>{search(v);go(1)},250)}}>
      {roster&&<Select hideLabel label={tr('購票進度')} selectedKey={scope} onSelectionChange={key=>verify(()=>{filter(key);search(input);go(1)})}
        items={Object.keys(filters).filter(k=>k==='全部'||scope===k||matching.some(filters[k])).map(id=>({id,label:tr(id)+' · '+matching.filter(filters[id]).length}))}/>}
      {org.fields}
      <Select hideLabel label={tr('機票排序')} selectedKey={sort} onSelectionChange={changeSort}
        items={['編號','姓名',...headings.slice(1)].map(id=>({id,label:tr(id)}))}/>
      {multi&&desk.flightGroups&&<Select hideLabel label={tr('篩選航班')} selectedKey={flight||'all'} onSelectionChange={v=>verify(()=>{setFlight(v==='all'?'':v);search(input);go(1)})}
        items={[{id:'all',label:tr('全部航班')},...Array.from(new Map([...desk.flightGroups,...rows.flatMap(r=>r.flightGroup?[r.flightGroup]:[])].map(g=>[g.id,g.name])),([id,label])=>({id,label}))]}/>}
      </AnnualSearch>
      {roster?<>
        <div className="annual-progress">{options.map(k=>
          <button type="button" key={k} aria-pressed={scope===k} onClick={()=>verify(()=>{filter(k);search(input);go(1)})}>
            {tr(k)} <b>{matching.filter(filters[k]).length}</b>
          </button>)}</div>
        <AppliedFilters items={[
          [org.home,()=>verify(()=>{org.clear();go(1)})],
          [options.includes(scope)?'':tr(scope),()=>verify(()=>{filter('全部');go(1)})],
          [flight?(groups.find(g=>g.id===flight)?.name??tr('航班')):'',()=>verify(()=>{setFlight('');go(1)})],
          [sorted?tr(sort)+(direction==='asc'?' ↑':' ↓'):'',()=>verify(()=>{order('編號');setDirection('asc');go(1)})]
        ]} clear={()=>verify(()=>{org.clear();setFlight('');search('');typeSearch('');filter('全部');order('編號');setDirection('asc');go(1)})}/>
      </>:(input||org.active||flight||scope!=='全部')&&<Button variant="ghost" onPress={()=>clear()}>{tr('清除篩選')}</Button>}
    </AnnualTableToolbar>
    {!roster&&<div className="ticket-bar"><div className="annual-shortcuts">{Object.keys(filters).filter(k=>options.includes(k)||scope===k||matching.some(filters[k])).map(k=>
      <button key={k} aria-pressed={scope===k} onClick={()=>verify(()=>{filter(k);search(input);go(1)})}>{tr(k)} <b>{matching.filter(filters[k]).length}</b></button>)}</div>
    {results.length!==rows.length&&<p className="annual-hint">{tr('符合 {0} 人',results.length)}</p>}
    <small>{tr('同一人可有多項待辦。')}</small>
    </div>}
    {checked&&!authorized.length&&codes.some(c=>byCode.has(c))&&<p>{tr('查無可更新交易，請先核對同單乘客是否全部選取。')}</p>}
    <AnnualMatrix sort={sort} direction={direction} onSort={changeSort} footer={<>
    {!results.length&&<p role="status">{tr(input!==term?"搜尋中…":"目前沒有符合的人員。")}</p>}
    {selected.length>0&&<div className="ticket-batch" ref={batch}>
      <strong>{tr('已選 {0} 人',selected.length)}</strong>
      <Button variant="ghost" onPress={reset}>{tr('取消選取')}</Button>
      {hidden.length?<Button onPress={()=>clear('已選取')}>{tr('核對隱藏的 {0} 人',hidden.length)}</Button>:<>
      {mixed&&completeRoutes&&<small>{tr('請確認這些乘客是同一筆付款。')}</small>}
      {verifiedGroups.length>0&&selected.length===1&&canVerify(selected[0])&&<Select label={tr('補登已確認航班')} hideLabel placeholder={tr('補登已確認航班')} selectedKey="" onSelectionChange={id=>submit({action:'previewFlight',flightChange:{kind:'verify',id},codes})}
        items={verifiedGroups.map(g=>({id:g.id,label:g.name+' · '+itinerary(g.flight)}))}/>}
      {canRecordSelection&&<>
        {checked?hasUnpurchasedLeg&&<Button onPress={()=>edit(null)}>{tr('登記購票')}</Button>:
          selected.every(r=>readyForPurchase(r)||!r.registrationManaged&&r.state==='assigned'&&!!r.flightGroup&&!r.paid&&!byCode.has(r.code))?<Button onPress={()=>run({action:'charges',codes},null)}>{tr('登記購票')}</Button>:
          <Button onPress={()=>submit({action:'charges',codes})}>{tr('查詢原交易')}</Button>}
      </>}
      </>}
    </div>}
    <AnnualPagination page={current} totalPages={pages} countLabel={results.length+' '+tr('人')} onPageChange={n=>verify(()=>go(n))}/>
    </>} label={tr('機票工作表')} gridRef={grid} className={'booking-list'+(multi?' multiple':'')+(roster?' annual-ticket-grid':'')}
      columns={roster?visibleColumns:undefined} tick={<input type="checkbox" aria-label={tr('選取本頁可用乘客')}
        disabled={!pageCodes.length||combined.length>100} checked={pageSelected}
        ref={el=>{if(el)el.indeterminate=!pageSelected&&pageCodes.some(c=>codes.includes(c))}}
        onChange={e=>select(e.target.checked?combined:codes.filter(c=>!pageCodes.includes(c)))}/>}
      headers={['姓名','護照英文姓','護照英文名',...(multi?['航班']:[]),'購票進度','票款','購票資訊','下一步'].map(k=>tr(k))}>
    {visible.map(r=>renderRow(r))}
    </AnnualMatrix>
  </>

  function renderRow(r:Passenger,details=false){
      const lines=byCode.get(r.code)??[]
      const parts=passengerPassportParts(r)
      const extra=extras.get(r.code)
      const available=authorizedCodes.has(r.code)&&!blocked(r)
      const showDocument=!r.passportCorrected&&!recordOnly&&available&&manager&&(!person||panel?.tab==='ticket')&&(r.bookingNamePending||r.state!=='blocked'&&!r.changed)
      const last=desk.notes?.find(n=>n.code===r.code)
      const amount=lines.reduce((sum,l)=>sum+l.line.amount,0).toLocaleString('zh-TW')
      const open=(records=true)=>extra?extra.open('ticket',records):verify(()=>{setRecordOnly(records);expand(r.code)})
      const unassigned=r.state==='ready'&&!r.flightGroup
      const old=r.flightGroup&&!groups.some(g=>g.id===r.flightGroup?.id&&g.version===r.flightGroup.version)

      const missingLeg=!r.registrationManaged&&r.state==='issued'&&r.paid&&r.flightGroup&&remainingLeg(r.code,purchases??[])
      const label=r.ticketProgress?ticketProgress(r,tr):blocked(r)?tr(blocked(r)!):unassigned?tr(groups.length?'待購票':'尚未設定航班'):missingLeg?legStatus(lines.map(e=>e.line.leg),tr):!available&&extra?tr(extra.status):worksheetStatus(r,lines.length,tr)
      function update(p:Purchase){
        const group=purchases?.filter(item=>item.order===p.order)??[p]
        run({action:'charges',codes:[...new Set(group.flatMap(item=>item.lines.map(l=>l.code)))]},p)
      }
      const payer=(p:Purchase)=>p.payer==='office'?tr('辦公室'):desk.rows.find(row=>row.code===p.payer)?.name??roster?.payers?.get(p.payer)??p.payer
      const booking=!codes.length&&canRecord(r)&&!missingSnapshot(r)&&!r.paid&&!lines.length&&<footer>
        {showDocument&&r.state==='ready'&&r.flightGroup&&<Button variant="secondary"
          onPress={()=>run({action:'claim',codes:[r.code]})}>{tr('確認開始訂票')}</Button>}
        <Button onPress={()=>{expand(undefined);run({action:'charges',codes:[r.code]},null)}}>{tr('登記購票')}</Button>
      </footer>
      function next(){
        const action=(text:string,fn:()=>void)=><button className="annual-action" onClick={fn}>{tr(text)}</button>
         if(!codes.length){
           if(r.registrationManaged)return extra ? action('編輯機票',()=>extra.open('ticket')) : <small>{tr('請至機票登記名單處理')}</small>
           if(r.bookingNamePending&&manager&&available&&!r.registrationManaged)return action('確認訂位填法',()=>open(false))
          if(blocked(r)&&!lines.length&&extra)return action('處理',()=>extra.open('profile'))
          if(blocked(r)&&!lines.length)return <small>{tr('請至總覽處理')}</small>
          if(unassigned&&!groups.length)return <small>{tr('請先設定航班')}</small>
          if(canRecord(r)&&!missingSnapshot(r)&&!r.paid&&!lines.length)
            return roster&&available&&manager&&!person?action('開始訂票',()=>open(false)):action('登記購票',()=>run({action:'charges',codes:[r.code]},null))
          if(!blocked(r)&&missingLeg)return action('登記購票',()=>run({action:'charges',codes:[r.code]},null))
        }
        return <button className="annual-action annual-view" onClick={()=>open()}>{tr('查看紀錄')}</button>
      }
      const checkbox=<Checkbox aria-label={r.name+' '+r.code} checked={codes.includes(r.code)} disabled={!available||(codes.length>=100&&!codes.includes(r.code))}
            onChange={e=>select(e.target.checked?[...codes,r.code]:codes.filter(c=>c!==r.code))}/>
      const name=<button onClick={()=>open(false)}><span>{r.name}</span>{minor(r.age)&&<small>{minor(r.age)}</small>}{(roster||duplicates.has(r.name))&&<small>{r.code}</small>}</button>
      const flight=r.flightGroup?.name||tr(r.flightLocked?'歷史航班未知':'—')
      const progress=<div data-label={tr('購票進度')}><StatusBadge tone={blocked(r)||r.state==='blocked'||r.itineraryReview?'danger':filters[purchasedLabel](r)?'success':filters[pendingLabel](r)?'warning':'neutral'}>{label}</StatusBadge>
          {r.ticketProgress&&blocked(r)&&<small>{tr(blocked(r)!)}</small>}
          {!multi&&missingSnapshot(r)&&<small>{tr('歷史航班未知')}</small>}
          {old&&<small>{tr('原航班')} · {r.flightGroup?.flight.outFlight}</small>}
          {r.paid&&!lines.length&&<small>{tr('已扣款，請管理員核對')}</small>}
        </div>
      const noteLink=last&&<button className="annual-view" onClick={()=>extra?extra.open('notes'):open()}>{tr('有備註')}</button>
      const body=<>
          <div className="person-summary"><h4>{tr(recordOnly?'購票紀錄':'購票進度')}</h4>
            <StatusBadge tone={blocked(r)||r.state==='blocked'||r.itineraryReview?'danger':filters[purchasedLabel](r)?'success':filters[pendingLabel](r)?'warning':'neutral'}>{label}</StatusBadge>
          </div>
          <dl>
            {affiliation(r.groups)&&<div><dt>{tr('家園')}</dt><dd>{affiliation(r.groups)}</dd></div>}
            {!showDocument&&<PassportNameRows name={r.englishName} parts={parts} copy={!recordOnly} />}
            {r.flightGroup?(['out','back'] as const).map(leg=><div key={leg}>
              <dt>{tr(leg==='out'?'去程':'回程')}</dt><dd>{flightLeg(r.flightGroup!.flight,leg)||'—'}</dd>
            </div>):<div><dt>{tr('航班')}</dt><dd>{tr(r.flightLocked?'歷史航班未知':'—')}</dd></div>}
          </dl>
           {showDocument?<PassengerDocument person={r} read={readDetail}
             confirmName={nameConfirmation=>submit({action:'confirmName',codes:[r.code],nameConfirmation})}>{booking}</PassengerDocument>:booking}
          {!codes.length&&!blocked(r)&&<div className="person-actions">
            {r.state==='blocked'&&r.changed&&r.canRecheck&&(r.flightGroup||allowsChoice(desk,manager))&&recheckRow?.(r.code)&&
              <Button onPress={()=>submit({action:'recheck',codes:[r.code]})}>{tr('核對異動資料')}</Button>}
            {canVerify(r)&&verifiedGroups.length>0&&<Button onPress={()=>{if(person&&panel)panel.openTickets();else if(leaveRow())selectForFlight(r.code)}}>{tr('補登已確認航班')}</Button>}
            {!r.registrationManaged&&r.state==='assigned'&&r.paid&&lines.length>0&&(manager||r.mine)&&<Button onPress={()=>{if(!leaveRow())return;select([r.code]);ask({action:'issue',codes:[r.code]})}}>{tr('完成舊單')}</Button>}
          </div>}
          {canVerify(r)&&<p>{tr(verifiedGroups.length?'請單選此人，依原始憑證補登航班後再登記購票。':'請先在管理航班確認去回程時區，再補登此人航班。')}</p>}
          {r.state==='blocked'&&r.changed&&<p>{tr('請回總覽核對最新資料後再登記購票。')}</p>}
          {lines.map(({purchase:p,line:l},i)=><section key={p.ref+'-'+i}>
            <h4>{tr(legs[l.leg])} · NT$ {l.amount.toLocaleString('zh-TW')}</h4>
            <dl>
              <dt>{tr('購票日期')}</dt><dd>{p.purchaseDate||p.date}</dd>
              <dt>{tr('航空公司訂位代號（PNR）')}</dt><dd>{l.bookingCode||p.bookingCode||'—'}</dd>
              <dt>{tr('電子機票編號')}</dt><dd>{l.ticketNumber||'—'}</dd>
              {p.platform&&<><dt>{tr('購票平台')}</dt><dd>{p.platform}</dd></>}
              {p.platformOrder&&<><dt>{tr('訂單編號')}</dt><dd>{p.platformOrder}</dd></>}
              <dt>{tr('付款人')}</dt><dd>{payer(p)}</dd>
            </dl>
            <div className="person-actions">
            {canRecord(r)&&!codes.length&&<Button variant="secondary" onPress={()=>update(p)}>{tr('編輯紀錄')}</Button>}
            {canRecord(r)&&checked&&authorized.some(a=>a.ref===p.ref&&a.revision===p.revision)&&
              <Button variant="secondary" onPress={()=>{if(panel)update(p);else if(leaveRow())edit(authorized.find(a=>a.ref===p.ref))}}>{tr('編輯紀錄')}</Button>}
            </div>
          </section>)}
          {last&&!panel&&<section><h4>{tr('最新同工備註')}</h4><p>{last.text}</p><small>{last.author} · {last.at}</small></section>}
        </>
      if(details)return body
      const sheet=!extra&&expanded===r.code&&<Sheet busy={busy} title={r.name} code={r.code} close={()=>expand(undefined)}>
          {body}
          <footer>
            {available&&!codes.length&&<Button variant="ghost" onPress={()=>{expand(undefined);changeDraft({correction:'',text:''});setNote(r.code)}}>{tr('同工備註')}</Button>}
          </footer>
        </Sheet>
      if(roster)return <TicketPassenger key={r.code} columns={visibleColumns} code={r.code} selected={codes.includes(r.code)}
        surname={parts?.surname} givenNames={parts?.givenNames}
        checkbox={checkbox} name={<>{name}{last&&<button className="matrix-note" aria-label={tr('有備註')} onClick={()=>extra?extra.open('notes'):open()}><MessageSquare size={15} aria-hidden/></button>}</>} flight={flight} progress={progress} action={next()} open={()=>open()}
        expanded={receiptCode===r.code} toggle={lines.length>0&&<button className="matrix-toggle" aria-expanded={receiptCode===r.code} onClick={()=>showReceipt(receiptCode===r.code?undefined:r.code)}>{tr(receiptCode===r.code?'收合購票資料':'展開購票資料')} · NT$ {amount}</button>}
        receipts={lines.map(({purchase:p,line:l})=>[
          <span key="date">{p.purchaseDate||p.date}<small>{p.ref}</small></span>,payer(p),
          <span key="amount">{l.amount.toLocaleString('zh-TW')}<small>{tr(legs[l.leg])}</small></span>,
          <span key="pnr">{l.bookingCode||p.bookingCode||'—'}<small>{l.ticketNumber||'—'}</small></span>,
          <span key="order">{p.platform||'—'}<small>{p.platformOrder||'—'}</small></span>
        ])}>{sheet}</TicketPassenger>
      return <tr tabIndex={-1} data-passenger={r.code} key={r.code}>
        <td><div className="annual-name">{checkbox}{name}</div></td>
        <td data-label={tr('護照英文姓')}>{parts?.surname||'—'}</td>
        <td data-label={tr('護照英文名')}>{parts?.givenNames||'—'}</td>
        {multi&&<td data-label={tr('航班')}>{flight}</td>}<td>{progress}</td>
        <td data-label={tr('票款')} className="booking-money" data-empty={!lines.length}>{lines.length?amount:''}</td>
        <td data-label={tr('購票資訊')} data-empty={!lines.length&&!last}>
          {lines.length?<button onClick={()=>open()}>{lines[0].purchase.purchaseDate||lines[0].purchase.date}
            <small>{lines[0].line.bookingCode||lines[0].purchase.bookingCode}{lines.length>1?' +'+(lines.length-1):''}</small></button>:null}
          {noteLink}
        </td><td>{next()}{sheet}</td>
      </tr>
  }
}


function PurchaseRoute({passengers,choosing}:{passengers:Passenger[];choosing?:boolean}){
  const tr=useStaffCopy()
  const groups=new Map<string,Passenger[]>()
  for(const p of passengers){
    const key=p.flightGroup?p.flightGroup.id+p.flightGroup.version:'legacy'
    groups.set(key,[...(groups.get(key)??[]),p])
  }
  return <div className="purchase-route">
    {Array.from(groups,([key,people])=>{
      const flight=people[0].flightGroup?.flight
      return <div key={key} className="purchase-itinerary">
        <div className="purchase-identity">
          {people.length===1?<><strong>{people[0].name}</strong><small>{people[0].code}</small></>:
          <><strong>{tr('已選 {0} 人',people.length)}</strong><span>{people.map(p=>p.name).join('、')}</span></>}
        </div>
        {flight?<div className="purchase-legs">{(['out','back'] as const).map(leg=>
          <div key={leg} title={flight[leg+'Zone']}>
            <span>{tr(legs[leg])}</span>
            <b>{flight[leg+'Flight']}</b>
            <span>{flight[leg+'Route']}</span>
            <time>{flight[leg+'Date']?.slice(5).replace('-','/')} {flight[leg+'Time']}</time>
          </div>)}</div>:<span>{tr(choosing?'選擇航班後顯示去回程':'歷史航班未知')}</span>}
      </div>
    })}
  </div>
}
