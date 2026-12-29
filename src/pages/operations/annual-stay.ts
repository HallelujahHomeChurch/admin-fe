import type { RegistrationStayResult } from '@hallelujahhomechurch/operations-client'
import type { Stay } from './office-rows'

// Keep short labels unambiguous across the whole result, including pending moves.
export function groupLabels(stays: Stay[]) {
  const ids = [...new Set(stays.flatMap(s=>[s.groupId, s.pending?.groupId]).filter((id):id is string=>!!id))].sort()
  const labels = new Map<string,string>()
  ids.forEach((id,index)=>{
    let n = 8
    while (n <= 13 && [ids[index-1],ids[index+1]].some(other=>other?.startsWith(id.slice(0,n)))) n++
    labels.set(id,n>13 ? id.slice(0,8).toUpperCase()+' #'+(index+1) : id.slice(0,n).toUpperCase())
  })
  return labels
}

export function roomProgress(state:string,stay:Stay) {
  if (state==='取消待審') return state
  if (stay.pending) return '調整待審'
  if (stay.choice!=='office'&&!stay.groupId) return '待成組'
  return stay.room?'有配房紀錄':'尚無配房紀錄'
}

export const stayChoices = { office:'由辦公室安排',family:'與家人同住',friends:'自行找同住人' } as const

export type RoomIntent = Pick<NonNullable<RegistrationStayResult['pending']>, 'waitReason'|'create'|'invitationInvalid'|'awaitingHost'> & {invitationExpired?:boolean}
export function stayWait(intent:RoomIntent) {
  if(intent.waitReason==='self')return '等本人處理'
  if(intent.waitReason==='host'||intent.waitReason===undefined&&intent.awaitingHost)return '等邀請人完成報名'
  if(intent.waitReason==='verifying')return '已收到，系統核對中'
  if(intent.waitReason==='office')return '等辦公室確認'
  return '已收到，待確認'
}
export function officeReview(intent:RoomIntent & Pick<Stay,'choice'>) {
  return intent.waitReason===undefined?!intent.awaitingHost:intent.waitReason==='office'
}
// A pending issuer blocks approval, but staff can still decline the request.
export function canRejectStay(intent:RoomIntent & Pick<Stay,'choice'>) {
  return intent.waitReason===undefined||intent.waitReason==='office'||intent.waitReason==='host'
}
export function roomDecision(intent:RoomIntent & Pick<Stay,'choice'|'groupId'>) {
  if (intent.invitationInvalid) return {blocked:true,label:'邀請碼已失效，請拒絕此申請'}
  if (!officeReview(intent)) return {blocked:true,label:stayWait(intent)}
  if (intent.awaitingHost) return {blocked:true,label:'等待邀請人核准，請稍後重新查詢'}
  if (intent.create) return {blocked:false,label:'建立新同房組'}
  if (intent.choice==='friends') return {blocked:false,label:intent.groupId?'加入同房組':'稍後決定同住人'}
  return {blocked:false,label:''}
}
