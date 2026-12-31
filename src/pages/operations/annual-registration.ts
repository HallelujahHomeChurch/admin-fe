import type {Receipt} from './ticket-receipt'
import {annualRenewalLead,runAnnualRead} from './annual-read'
import {useContext,useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {keyOf,mergeTrips,travelers,type Leg,type Traveler,type GuestIdentity,type Change} from './itinerary'
import type {ItineraryAccess} from './ItineraryDesk'
import type {OfficeTable} from './office-rows'
import {OfficeClock,useVisibleOffice} from './office-session'
import {useDeskAccess} from './useOfficeAccess'
import {registrationFailureStatus,registrationId} from './registration-receipts'
import {useOfficeCooldown} from './useOfficeCooldown'

import {progressLabels} from './ticket-progress'
export {progressLabels}
export const methods={office:'辦公室',overseas:'海外',special:'特殊',review:'—'}
export type TicketForm={legs:Leg[];oneWay?:boolean;amount?:number;order?:string;payer?:string;confirmCost?:boolean;confirmOriginal?:boolean}
export type RecordedLeg=Leg&Pick<TicketForm,'order'|'payer'|'amount'>
export type Registration=Omit<Traveler,'legs'>&{
  emptyDraft?:boolean;sharedRefs?:Partial<Record<Leg['direction'],string>>;canChooseArrangement?:boolean;hasDraft?:boolean;paymentRestricted?:boolean;restriction?:'change'|'payment'|'mode'|'booking'|'missingJourney'
  progress:keyof typeof progressLabels;canRegister:boolean;canEdit:boolean;canCompleteMissingLeg?:boolean;canCorrectLeg?:boolean;canAddLeg?:boolean;canAbandon?:boolean;sharedPurchase?:boolean;draft?:TicketForm;legs:RecordedLeg[]
}
type TargetRevision=Pick<Registration,'entryId'|'subjectId'|'revision'>
export type Write='completeMissingLeg'|'start'|'draft'|'finish'|'abandon'
export type Save=(action:Write,person:Registration,form?:TicketForm,operationId?:string)=>Promise<Registration>

export function canRegisterInOffice(p:Registration){
  return p.group===undefined&&p.canRegister&&p.progress!=='purchased'&&p.mode!=='review'
}

export function actionLabel(p?:Registration){
  if(!p||p.mode==='review')return
  if(p.group!==undefined)return p.progress==='purchased'&&p.canEdit?'編輯機票':undefined
  if(!p.hasDraft&&p.out!==p.back&&(p.canAddLeg||(!p.canEdit&&canRegisterInOffice(p))))return p.out?'補登回程':'補登去程'
  if(p.canEdit||p.canAddLeg)return '編輯機票'
  if(!canRegisterInOffice(p))return
  if(p.hasDraft||p.legs?.length)return '繼續登記'
  return '登記機票'
}

export function ticketRestriction(p?:Registration,brief=false){
  switch(p?.restriction){
    case 'change':return brief?'異動待確認':'訂票異動待確認，請先核對異動紀錄。'
    case 'payment':return brief?'付款待核對':'付款待核對，請確認原訂單與扣款，勿重複購票。'
    case 'booking':return brief?'交辦待核對':'交辦待核對，請先查看交辦紀錄。'
    case 'missingJourney':return brief?'缺少航班':'已完成登記，但缺少航班，請核對原票。'
    case 'mode':return brief?'訂票方式待確認':'訂票方式待確認，請核對報名資料。'
    default:
      if(brief)return !p?'資料不完整':p.mode==='review'?'訂票方式待確認':'暫無法登記'
      return !p?'資料不完整，請重新載入。':p.mode==='review'?'訂票方式待確認，請核對報名資料。':'暫無法登記，請重新載入並核對最新紀錄。'
  }
}

export function useRegistrations({api,event}:ItineraryAccess,table:OfficeTable,guests:GuestIdentity[],loading:boolean,discard:()=>void,revoked?:()=>void){
  const {api:account}=useAuth()
  const visible=useVisibleOffice()
  const clock=useContext(OfficeClock)
  const {waiting,stop}=useOfficeCooldown()
  const [data,show]=useState<ReturnType<typeof travelers>>()
  const [error,fail]=useState('')
  const active=useRef<AbortController|null>(null)
  const reading=useRef<AbortController|null>(null)
  const deferred=useRef(false)
  const [revision,update]=useState(0)
  const [refreshing,refresh]=useState(false)
  const batchRetry=useRef<{payload:string;id:string}|undefined>(undefined)
  const pendingRead=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  function clear(hidden=false){
    clearTimeout(pendingRead.current)
    if(!hidden)discard()
    batchRetry.current=undefined
    deferred.current=false
    active.current?.abort()
    active.current=null
    show(undefined)
    fail('查閱已結束，請重新載入。')
  }
  useDeskAccess(api,event,clear)
  async function request(action:Write|'tickets'|'exportSelected'|'batch'|'bill',person?:Registration,form?:TicketForm,operationId:string=crypto.randomUUID(),batch?:(TargetRevision|Change)[],receipt?:Receipt){
    const issuer=account&&'registrationOffice' in account&&account.registrationOffice
    const {authorityId,eventId,eventVersion,assignmentId}=event
    if(action!=='tickets'&&cooldownMs())throw Error()
    if(action!=='tickets'&&reading.current&&active.current===reading.current){
      reading.current.abort()
      active.current=null
      deferred.current=true
    }
    if(!issuer||!api.officeView||!authorityId||event.paused||!visible()||active.current)throw Error()
    const controller=new AbortController()
    active.current=controller
    if(action==='tickets')reading.current=controller
    const view=api.officeView.bind(api)
    let attempted=false
    const attempt=async(signal:AbortSignal)=>{
      attempted=true
      // Account issues a roster proof even for tickets. Only the subsequent Office call uses the ticket cooldown.
      let cooldown:'roster'|'ticketDesk'='roster'
      try{
        const binding={authorityId,eventId,eventVersion,assignmentId}
        // Autosaves use server write limits, not the tab's automatic-read slots.
        if(action==='tickets')clock?.recordRead()
        const proofId=await issuer.challenge({...binding,action:'roster'},signal)
        signal.throwIfAborted()
        if(!registrationId(proofId)||!visible()||Date.parse(table.until)<=Date.now())throw Error()
        const people=person?[{entryId:person.entryId,subjectId:person.subjectId,revision:person.revision}]:batch
        const body={...binding,proofId,view:'tickets' as const,itinerary:{action,operationId,people,form,receipt,selectedOnly:action==='batch'||action==='bill'||undefined}}
        cooldown='ticketDesk'
        // The installed client forwards the full body but its action union predates bill.
        type OfficeRequest=Parameters<typeof view>[0]
        type ReceiptRequest=Omit<OfficeRequest,'itinerary'>&{itinerary:typeof body.itinerary}
        const officeView=view as (request:OfficeRequest|ReceiptRequest,signal:AbortSignal)=>ReturnType<typeof view>
        const result=await officeView(body,signal)
        signal.throwIfAborted()
        if(!visible()||Date.parse(table.until)<=Date.now())throw Error()
        const next=travelers(result,table,event.canViewOverseas===true?guests:[],person)
        for(const row of next.rows as Registration[]){
          if(!Object.hasOwn(progressLabels,row.progress)||typeof row.canRegister!=='boolean'||typeof row.canEdit!=='boolean'||row.canCompleteMissingLeg!=null&&typeof row.canCompleteMissingLeg!=='boolean'||row.canCorrectLeg!=null&&typeof row.canCorrectLeg!=='boolean'||row.canAddLeg!=null&&typeof row.canAddLeg!=='boolean'||!Array.isArray(row.legs))throw Error()
        }
        if(action==='exportSelected' && (next.rows as Registration[]).some(p=>p.restriction||p.mode==='review'||
          !(p.canEdit||p.canAddLeg||p.canRegister&&p.progress!=='purchased')))throw Error()
        return next
      }catch(e){
        if(!controller.signal.aborted){
          const status=registrationFailureStatus(e)
          if(status===401||status===403){clear();revoked?.()}
          else stop(cooldown,e)
        }
        throw e
      }
    }
    try{
      if(action==='tickets')return await runAnnualRead(controller.signal,attempt,{
        valid:()=>visible()&&Date.parse(table.until)>Date.now(),
        wait:()=>Math.max(cooldownMs(),attempted?clock?.nextAutomaticRead()??0:0),
      })
      return await attempt(AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]))
    }finally{
      if(reading.current===controller)reading.current=null
      if(active.current===controller){
        active.current=null
        if(deferred.current){
          deferred.current=false
          update(n=>n+1)
        }
      }
    }
  }
  const cooldownMs=()=>Math.max(waiting('roster'),waiting('ticketDesk'),waiting('summary'))*1000
  async function reload(){
    clearTimeout(pendingRead.current)
    if(active.current){
      if(!reading.current)deferred.current=true
      return
    }
    fail('')
    refresh(true)
    const result=request('tickets')
    const signal=reading.current?.signal
    try{
      const rows=await result
      if(!signal?.aborted)show(rows)
    }catch{
      if(!signal?.aborted||!active.current)fail('無法載入機票資料，請重新查詢。')
    }finally{if(!reading.current)refresh(false)}
  }
  const load=useEffectEvent(()=>{
    if(!visible()||Date.parse(table.until)<=Date.now())return
    clearTimeout(pendingRead.current)
    const delay=Math.max(clock?.nextAutomaticRead()??0,cooldownMs())
    if(delay){
      if(Date.now()+delay<Date.parse(table.until))pendingRead.current=setTimeout(load,delay)
      return
    }
    void reload()
  })
  // Avoid overlapping the passport roster with both time-limited ticket queries.
  const ready=!loading
  const {eventId,eventVersion}=table
  useLayoutEffect(()=>{
    if(ready)void load()
    return ()=>{
      clearTimeout(pendingRead.current)
      if(reading.current&&active.current===reading.current){
        reading.current.abort()
        reading.current=null
        active.current=null
      }
    }
  },[ready,revision,table,event.authorityId,event.assignmentId,event.canViewOverseas])
  useLayoutEffect(()=>{
    show(undefined)
    return ()=>{deferred.current=false;active.current?.abort();active.current=null;batchRetry.current=undefined}
  },[eventId,eventVersion,event.authorityId,event.assignmentId,event.canViewOverseas])
  // Only a shorter trip grant needs its own renewal. Longer grants follow the new roster and verified identities.
  const grant=data?.until
  useEffect(()=>{
    if(!ready||!grant)return
    const until=Date.parse(grant)
    const remaining=until-Date.now()
    if(until>=Date.parse(table.until)||remaining<=20000)return
    const timer=setTimeout(load,remaining-annualRenewalLead(remaining))
    return ()=>clearTimeout(timer)
  },[grant,ready,table.until])
  const expire=useEffectEvent(clear)
  useEffect(()=>{
    if(!data)return
    const id=setTimeout(expire,Math.max(0,Date.parse(data.until)-Date.now()))
    return ()=>clearTimeout(id)
  },[data])
  const save:Save=async(action,person,form,operationId)=>{
    const next=await request(action,person,form,operationId)
    const row=next.rows[0] as Registration
    show(old=>old&&{...old,rows:old.rows.map(r=>keyOf(r)===keyOf(row)?{...row,draft:undefined}:r)})
    return row
  }
  async function registerBatch(people:Change[],receipt?:Receipt){
    const payload=JSON.stringify({people,receipt})
    if(batchRetry.current?.payload!==payload)batchRetry.current={payload,id:crypto.randomUUID()}
    if(!data)throw Error()
    const next=await request(receipt?'bill':'batch',undefined,undefined,batchRetry.current.id,receipt&&receipt.kind!=='purchase'?people.map(({entryId,subjectId,revision})=>({entryId,subjectId,revision})):people,receipt)
    show(mergeTrips(data,next,people))
    batchRetry.current=undefined
  }
  function exportSelected(rows:Registration[]){
    if(!event.canExportTickets || !rows.length || rows.length>50 || new Set(rows.map(keyOf)).size!==rows.length)throw Error()
    return request('exportSelected',undefined,undefined,undefined,rows.map(({entryId,subjectId,revision})=>({entryId,subjectId,revision})))
  }
  return {data,error,refreshing,reload,save,registerBatch,exportSelected}
}
