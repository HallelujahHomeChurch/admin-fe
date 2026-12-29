import {roomDecision,type RoomIntent} from './annual-stay'
import type { components, RegistrationWindowDeskRow } from '@hallelujahhomechurch/operations-client'
import { registrationId } from './registration-receipts'
import type { PassportNameParts } from './passport-name'

export type Stay = RoomIntent & { choice:'office'|'family'|'friends'; groupId?:string; room?:string; pending?:RoomIntent & {choice:Stay['choice'];groupId?:string} }
export type FollowUp={bookingId:string;trackingVersion:string;revision:string;recipient:string;outcome?:'office'|'member'|'resolved';followAt?:string}
const documentReasons = ['review','missing','contact','returned'] as const
type DocumentReason = typeof documentReasons[number]
export type CaseOutcome = 'office'|'member'|'independent'|'paid'|'issued'
export const caseLabels: Record<'paid'|'issued',string> = {
  paid:'已付款待核實', issued:'平台已購票待核實',
}
export type OfficeCase = {
  version:string
  kind:'contact'|'order'
  outcome?:CaseOutcome
  followAt?:string
  recordedAt?:string
}
export type OrderDecision = 'verifiedIssued'|'voided'
export type CaseUpdate = {code:string; version:string} & (
  {outcome:'independent'} | {outcome:OrderDecision; confirmed:true}
)
export function needsOrderDecision(record?:OfficeCase) {
  return record?.kind==='order' && (record.outcome==='paid'||record.outcome==='issued')
}
function validCase(value:OfficeCase) {
  if (!registrationId(value?.version) || !['contact','order'].includes(value.kind)) return false
  if (value.outcome===undefined) return value.recordedAt===undefined && value.followAt===undefined
  if (!value.recordedAt || !Number.isFinite(Date.parse(value.recordedAt))) return false
  if (value.outcome==='independent') return value.kind==='contact' && value.followAt===undefined
  return (value.outcome==='office'||value.outcome==='member'||value.kind==='order'&&['paid','issued'].includes(value.outcome)) &&
    !!value.followAt && Number.isFinite(Date.parse(value.followAt))
}
export type OfficeTable = components['schemas']['RegistrationWindowOfficeTable'] & {
  passportNames?:Record<string,PassportNameParts>
  emergencyDeferred?:boolean
  participantRefs?:Record<string,{emergencyRevision?:string;entryId:string;subjectId:string;waitReason?:RegistrationWindowDeskRow['waitReason'];review?:'entry'|'cancel'|'append'|'reapply'|'flight';ticketProgress?:import('./ticket-progress').TicketProgress}>
  affiliations?: Record<string,import("./Affiliation").Group[]>
  ages?: Record<string,number>
  officeCases?:Record<string,OfficeCase>
  documentTasks?: Record<string, DocumentReason[]>
  stayCases?:Record<string,number>
  tracking?:Record<string,FollowUp>
  flightRequests?:Record<string,string>
  batchId?:string
  stays?:Record<string,Stay & {entryId:string}>
  emergencyContacts?:Record<string,{name:string;phone:string}>
  needs?:Record<string,string>
  deliveryChanged?:string[]
}
export const verifyingLabel='已收到，系統核對中'
export function verifyingParticipant(table:Pick<OfficeTable,'participantRefs'>,code:string,state:string) {
  const ref=table.participantRefs?.[code]
  return state==='待審查'&&ref?.waitReason==='verifying'
}
export function rosterStatus(table:OfficeTable,code:string,state:string) {
  return verifyingParticipant(table,code,state)?verifyingLabel:state
}
export function verifyingEntry(row:RegistrationWindowDeskRow) {
  return row.state==='pending'&&row.waitReason==='verifying'
}
export function sameStayRequest(a:Stay,b:Stay) {
  return a.choice===b.choice&&a.groupId===b.groupId&&a.create===b.create&&
    a.invitationInvalid===b.invitationInvalid&&a.awaitingHost===b.awaitingHost&&a.waitReason===b.waitReason
}
export function entryRows(table:Pick<OfficeTable,'rows'|'participantRefs'>,entryId:string) {
  return table.rows.filter(([code])=>table.participantRefs?.[code]?.entryId===entryId)
}
export function matchesCaseUpdate(table:OfficeTable, update:CaseUpdate) {
  const saved=table.officeCases?.[update.code]
  const rows=table.rows.filter(row=>row[0]===update.code)
  if(rows.length!==1)return false
  if('confirmed' in update){
    const ticket=rows[0][4]
    return !!ticket && saved?.kind!=='order' && (update.outcome==='verifiedIssued'
      ? ticket==='已出票'||ticket==='已出票，需追蹤'
      : !/^已(交辦|出票)/.test(ticket))
  }
  return !!saved && saved.version!==update.version && saved.kind==='contact' && saved.outcome===update.outcome
}
export const filters = ['全部','待審','待補件','待補照片','待核對','可訂票','住宿待定'] as const
export type Filter = typeof filters[number]
export function currentRoomLabel(stay:Stay,tr:(source:string)=>string,groups?:Map<string,string>){
  return roomLabel({...stay,pending:undefined},tr,groups)+
    (stay.invitationExpired?' · '+tr('已截止，未配對'):stay.invitationInvalid?' · '+tr('邀請碼已失效'):stay.awaitingHost?' · '+tr('等待配對'):'')
}
export function roomIntentLabel(stay:Stay,tr:(source:string)=>string){
  const intent=roomDecision(stay).label
  return intent?' · '+tr(intent):''
}
export function requestLabel(stay:Stay,tr:(source:string)=>string,groups?:Map<string,string>){
  return roomLabel(stay,tr,groups)+roomIntentLabel(stay,tr)
}
export function roomLabel(stay:Stay, tr: (source: string) => string = text => text, groups?:Map<string,string>): string {
  return tr(({office:'由辦公室安排',family:'與家人同住',friends:'自行找同住人'})[stay.choice]) +
    (stay.room?' '+tr('· 有配房紀錄')+' '+stay.room:'') + (stay.groupId ? ' '+tr('· 同房組')+' '+(groups?.get(stay.groupId)??stay.groupId.slice(0,8).toUpperCase()) : stay.choice==='office'?'':' '+tr('· 待定')) +
    (stay.pending?' '+tr('· 同房調整待審，申請改為')+roomLabel(stay.pending,tr,groups)+(roomDecision(stay.pending).label?' · '+tr(roomDecision(stay.pending).label):''):'')
}
export function validRoom(stay:Stay & RoomIntent, pending=false) {
  if(stay.invitationExpired!==undefined && (typeof stay.invitationExpired!=='boolean'||pending))return false
  const flags=[stay.create,stay.invitationInvalid,stay.awaitingHost]
  if(flags.some(f=>f!==undefined&&typeof f!=='boolean') ||
    ((pending || stay.create) && flags.filter(Boolean).length>1) ||
    ((stay.create || stay.invitationInvalid || (pending && stay.awaitingHost)) && stay.choice!=='friends') ||
    (stay.awaitingHost && stay.choice==='office'))return false
  return (stay.room===undefined || typeof stay.room==='string') && ['office','family','friends'].includes(stay.choice) &&
    (stay.groupId===undefined || (stay.choice!=='office' && registrationId(stay.groupId)))
}
export function validExtras(table:OfficeTable) {
  const codes=new Set(table.rows.map(row=>row[0]))
  if (table.view==='roster' && (codes.size!==table.rows.length ||
      table.rows.some(([code])=>!code || code.trim()!==code))) return false
  const refs=table.participantRefs
  if(table.emergencyDeferred && (table.view!=='roster'||table.emergencyContacts))return false
  if(refs!==undefined){
    if(table.view!=='roster'||!refs||typeof refs!=='object'||Array.isArray(refs))return false
    const seen=new Set<string>()
    for(const [code,ref] of Object.entries(refs)){
      if(!codes.has(code)||!registrationId(ref?.entryId)||!registrationId(ref.subjectId)||
        (ref.emergencyRevision!==undefined&&(!table.emergencyDeferred||!registrationId(ref.emergencyRevision)))||
        (table.stays?.[code]&&table.stays[code].entryId!==ref.entryId))return false
      const key=ref.entryId+ref.subjectId
      if(seen.has(key))return false
      seen.add(key)
    }
  }
  const cases = table.officeCases
  if (cases !== undefined && (table.view !== 'roster' || !cases || typeof cases !== 'object' || Array.isArray(cases) ||
    !Object.entries(cases).every(([code, value]) => codes.has(code) && validCase(value)))) return false
  const tasks = table.documentTasks
  if (tasks !== undefined && (table.view !== 'roster' || !tasks || typeof tasks !== 'object' || Array.isArray(tasks) ||
    !Object.entries(tasks).every(([code, reasons]) => codes.has(code) && Array.isArray(reasons) &&
      reasons.length === new Set(reasons).size && reasons.every(reason => documentReasons.includes(reason))))) return false
  if (table.view!=='roster' && (table.stays || table.needs || table.flightRequests)) return false
  const contacts = table.emergencyContacts
  if (contacts !== undefined && (table.view !== 'roster' || !contacts || typeof contacts !== 'object' ||
    Array.isArray(contacts) || !Object.entries(contacts).every(([code, contact]) =>
      codes.has(code) && typeof contact?.name === 'string' && contact.name.trim() &&
      typeof contact.phone === 'string' && contact.phone.trim()))) return false
  if (table.targets && table.view!=='missing') return false
  if(table.stayCases&&(table.view!=='roster'||!Object.entries(table.stayCases).every(([code,n])=>
    codes.has(code)&&table.stays?.[code]?.pending&&Number.isSafeInteger(n)&&n>0)))return false
  if(table.tracking&&(table.view!=='roster'||!Object.entries(table.tracking).every(([code,t])=>codes.has(code)&&
    registrationId(t.bookingId)&&registrationId(t.trackingVersion)&&registrationId(t.revision)&&typeof t.recipient==='string'&&(!t.outcome||['office','member','resolved'].includes(t.outcome))&&
    (!t.followAt||Number.isFinite(Date.parse(t.followAt))))))return false
  return Object.entries(table.flightRequests??{}).every(([code,text])=>codes.has(code) && typeof text==='string' && !!text.trim()) &&
    Object.entries(table.stays??{}).every(([code,stay])=>codes.has(code) && registrationId(stay.entryId) &&
      code.startsWith(stay.entryId.slice(0,8).toUpperCase()+'-') && validRoom(stay) && (!stay.pending || (validRoom(stay.pending,true) && !('pending' in stay.pending)))) &&
    Object.entries(table.needs??{}).every(([code,text])=>codes.has(code) && typeof text==='string') &&
    (!table.deliveryChanged || table.deliveryChanged.every(code=>codes.has(code))) &&
    Object.entries(table.targets??{}).every(([code,target])=>codes.has(code) &&
      [target.entryId,target.subjectId,target.snapshotId].every(registrationId))
}
export function documentReady(status?:string) {
  return status==='資料齊備'||status==='已核對'
}
export function matchesFilter(table:OfficeTable, row:string[], task:Filter) {
  const stay=table.stays?.[row[0]]
  switch(task) {
    case '待審': return !!table.flightRequests?.[row[0]] || !!stay?.pending || row[4]?.includes('改自購待審') || ['待審查','取消待審','重新報名待審'].includes(row[2])&&!verifyingParticipant(table,row[0],row[2])
    case '待補照片': return (table.view==='missing'?row[5]:row[4])==='待補照片'
    case '待補件': return table.view==='missing'?row[5]==='待補件':row[4]!=='待補照片' && (row[4]==='待補件'||!!table.documentTasks?.[row[0]]?.includes('missing'))
    case '待核對': return table.view==='missing'?row[6]==='待同工核對':row[4].includes('待同工核對')||!!table.documentTasks?.[row[0]]?.includes('review')
    case '可訂票': return documentReady(row[4])
    case '住宿待定': return row[2]==='已核准' && !!stay && !stay.room && (stay.choice==='office'||!stay.groupId)
    default: return true
  }
}
export function failure(error:unknown,fallback:string) {
  if (!error || typeof error!=='object' || !('status' in error) || error.status!==429) return fallback
  const delay='retryAfter' in error ? Number(error.retryAfter) : 0
  if(Number.isFinite(delay)&&delay>0) return '查詢次數較多，請'+Math.ceil(delay)+' 秒後再試。'
  const seconds='retryAfterSeconds' in error && typeof error.retryAfterSeconds==='number' && error.retryAfterSeconds>0
    ? Math.ceil(error.retryAfterSeconds)+' 秒後' : '稍後'
  return '查詢次數較多，請'+seconds+'再試。'
}
