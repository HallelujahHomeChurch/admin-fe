import type { components } from '@hallelujahhomechurch/operations-client'
import { registrationId } from './registration-receipts'

export type Stay = { choice:'office'|'family'|'friends'; groupId?:string; room?:string; pending?:{choice:Stay['choice'];groupId?:string} }
export type FollowUp={bookingId:string;trackingVersion:string;revision:string;recipient:string;outcome?:'office'|'member'|'resolved';followAt?:string}
export type OfficeTable = components['schemas']['RegistrationWindowOfficeTable'] & {
  stayCases?:Record<string,number>
  tracking?:Record<string,FollowUp>
  flightRequests?:Record<string,string>
  batchId?:string
  stays?:Record<string,Stay & {entryId:string}>
  emergencyContacts?:Record<string,{name:string;phone:string}>
  needs?:Record<string,string>
  deliveryChanged?:string[]
}
export const filters = ['全部','待審','待補件','待核對','可訂票','住宿待定'] as const
export type Filter = typeof filters[number]
export function roomLabel(stay:Stay, tr: (source: string) => string = text => text): string {
  return tr(({office:'由辦公室安排',family:'與家人同住',friends:'自行找同住人'})[stay.choice]) +
    (stay.room?' '+tr('· 已配房')+' '+stay.room:'') + (stay.groupId ? ' '+tr('· 同房組')+' '+stay.groupId.slice(0,8).toUpperCase() : stay.choice==='office'?'':' '+tr('· 待定')) +
    (stay.pending?' '+tr('· 同房調整待審，申請改為')+roomLabel(stay.pending,tr):'')
}
export function validRoom(stay:Stay) {
  return (stay.room===undefined || typeof stay.room==='string') && ['office','family','friends'].includes(stay.choice) &&
    (stay.groupId===undefined || (stay.choice!=='office' && registrationId(stay.groupId)))
}
export function validExtras(table:OfficeTable) {
  const codes=new Set(table.rows.map(row=>row[0]))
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
      code.startsWith(stay.entryId.slice(0,8).toUpperCase()+'-') && validRoom(stay) && (!stay.pending || (validRoom(stay.pending) && !('pending' in stay.pending)))) &&
    Object.entries(table.needs??{}).every(([code,text])=>codes.has(code) && typeof text==='string') &&
    (!table.deliveryChanged || table.deliveryChanged.every(code=>codes.has(code))) &&
    Object.entries(table.targets??{}).every(([code,target])=>codes.has(code) &&
      [target.entryId,target.subjectId,target.snapshotId].every(registrationId))
}
export function matchesFilter(table:OfficeTable, row:string[], task:Filter) {
  const stay=table.stays?.[row[0]]
  switch(task) {
    case '待審': return !!table.flightRequests?.[row[0]] || !!stay?.pending || row[4]?.includes('改自購待審') || ['待審查','取消待審','重新報名待審'].includes(row[2])
    case '待補件': return table.view==='missing'?row[5]==='待補件':row[4]==='待補件'
    case '待核對': return table.view==='missing'?row[6]==='待同工核對':row[4].includes('待同工核對')
    case '可訂票': return row[4]==='已核對'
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
