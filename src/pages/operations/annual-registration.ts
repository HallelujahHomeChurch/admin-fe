import {useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {keyOf,travelers,type Leg,type Traveler,type GuestIdentity,type Change} from './itinerary'
import type {ItineraryAccess} from './ItineraryDesk'
import type {OfficeTable} from './office-rows'
import {useVisibleOffice} from './office-session'
import {useDeskAccess} from './useOfficeAccess'
import {registrationFailureStatus,registrationId} from './registration-receipts'
import {useOfficeCooldown} from './useOfficeCooldown'

import {progressLabels} from './ticket-progress'
export {progressLabels}
export const methods={office:'辦公室',overseas:'海外',special:'特殊',review:'—'}
export type TicketForm={legs:Leg[];oneWay?:boolean;amount?:number;order?:string;payer?:string;confirmCost?:boolean;confirmOriginal?:boolean}
export type RecordedLeg=Leg&Pick<TicketForm,'order'|'payer'|'amount'>
export type Registration=Omit<Traveler,'legs'>&{
  canChooseArrangement?:boolean;hasDraft?:boolean;paymentRestricted?:boolean;restriction?:'change'|'payment'|'mode'|'booking'|'missingJourney'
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
  if(p.canEdit||p.canAddLeg)return '編輯機票'
  if(!canRegisterInOffice(p))return
  if(p.hasDraft||p.legs?.length)return '繼續登記'
  return p.mode==='office'?'開始訂票':'登記機票'
}

export function ticketRestriction(p?:Registration){
  switch(p?.restriction){
    case 'change':return '訂票異動待確認，請先核對異動紀錄。'
    case 'payment':return '付款待核對，請確認原訂單與扣款，勿重複購票。'
    case 'booking':return '交辦待核對，請先查看交辦紀錄。'
    case 'missingJourney':return '已完成登記，但缺少航班，請核對原票。'
    case 'mode':return '訂票方式待確認，請核對報名資料。'
    default:return !p?'資料不完整，請重新載入。':p.mode==='review'?'訂票方式待確認，請核對報名資料。':'暫無法登記，請重新載入並核對最新紀錄。'
  }
}

export function useRegistrations({api,event}:ItineraryAccess,table:OfficeTable,guests:GuestIdentity[],loading:boolean,discard:()=>void){
  const {api:account}=useAuth()
  const visible=useVisibleOffice()
  const {waiting,stop}=useOfficeCooldown()
  const [data,show]=useState<ReturnType<typeof travelers>>()
  const [error,fail]=useState('')
  const active=useRef<AbortController|null>(null)
  const batchRetry=useRef<{payload:string;id:string}|undefined>(undefined)
  function clear(hidden=false){
    if(!hidden)discard()
    batchRetry.current=undefined
    active.current?.abort()
    active.current=null
    show(undefined)
    fail('查閱已結束，請重新載入。')
  }
  useDeskAccess(api,event,clear)
  async function request(action:Write|'tickets'|'exportSelected'|'batch',person?:Registration,form?:TicketForm,operationId:string=crypto.randomUUID(),batch?:(TargetRevision|Change)[]){
    const issuer=account&&'registrationOffice' in account&&account.registrationOffice
    const {authorityId,eventId,eventVersion,assignmentId}=event
    if(!issuer||!api.officeView||!authorityId||event.paused||!visible()||active.current||waiting('ticketDesk')||waiting('summary'))throw Error()
    const controller=new AbortController()
    active.current=controller
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])
    try{
      const binding={authorityId,eventId,eventVersion,assignmentId}
      const proofId=await issuer.challenge({...binding,action:'roster'},signal)
      signal.throwIfAborted()
      if(!registrationId(proofId)||!visible()||Date.parse(table.until)<=Date.now())throw Error()
      const people=person?[{entryId:person.entryId,subjectId:person.subjectId,revision:person.revision}]:batch
      const body={...binding,proofId,view:'tickets' as const,itinerary:{action,operationId,people,form}}
      const result=await api.officeView(body,signal)
      signal.throwIfAborted()
      if(!visible()||Date.parse(table.until)<=Date.now())throw Error()
      const next=travelers(result,table,guests,person)
      for(const row of next.rows as Registration[]){
        if(!Object.hasOwn(progressLabels,row.progress)||typeof row.canRegister!=='boolean'||typeof row.canEdit!=='boolean'||row.canCompleteMissingLeg!=null&&typeof row.canCompleteMissingLeg!=='boolean'||row.canCorrectLeg!=null&&typeof row.canCorrectLeg!=='boolean'||row.canAddLeg!=null&&typeof row.canAddLeg!=='boolean'||!Array.isArray(row.legs))throw Error()
      }
      if(action==='exportSelected' && (next.rows as Registration[]).some(p=>p.restriction||p.mode==='review'||
        !(p.canEdit||p.canAddLeg||p.canRegister&&p.progress!=='purchased')))throw Error()
      return next
    }catch(e){
      if(!controller.signal.aborted){
        const status=registrationFailureStatus(e)
        if(status===401||status===403)clear()
        else stop('ticketDesk',e)
      }
      throw e
    }finally{
      if(active.current===controller)active.current=null
    }
  }
  async function reload(){
    fail('')
    try{show(await request('tickets'))}catch{fail('無法載入機票資料，請重新查詢。')}
  }
  const load=useEffectEvent(reload)
  // Avoid overlapping the passport roster with both time-limited ticket queries.
  const ready=!loading
  const {eventId,eventVersion}=table
  useLayoutEffect(()=>{
    if(ready&&!active.current)void load()
  },[ready,eventId,eventVersion,event.authorityId,event.assignmentId])
  useLayoutEffect(()=>{
    show(undefined)
    return ()=>{active.current?.abort();active.current=null;batchRetry.current=undefined}
  },[eventId,eventVersion,event.authorityId,event.assignmentId])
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
  async function registerBatch(people:Change[]){
    const payload=JSON.stringify(people)
    if(batchRetry.current?.payload!==payload)batchRetry.current={payload,id:crypto.randomUUID()}
    show(await request('batch',undefined,undefined,batchRetry.current.id,people))
    batchRetry.current=undefined
  }
  function exportSelected(rows:Registration[]){
    if(!event.canExportTickets || !rows.length || rows.length>50 || new Set(rows.map(keyOf)).size!==rows.length)throw Error()
    return request('exportSelected',undefined,undefined,undefined,rows.map(({entryId,subjectId,revision})=>({entryId,subjectId,revision})))
  }
  return {data,error,reload,save,registerBatch,exportSelected}
}
