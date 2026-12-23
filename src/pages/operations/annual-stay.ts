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

export type RoomIntent = {invitationExpired?:boolean; create?:boolean; invitationInvalid?:boolean; awaitingHost?:boolean}
export function roomDecision(intent:RoomIntent & Pick<Stay,'choice'|'groupId'>) {
  if (intent.invitationInvalid) return {blocked:true,label:'邀請碼已失效，請拒絕此申請'}
  if (intent.awaitingHost) return {blocked:true,label:'等待邀請人核准，請稍後重新查詢'}
  if (intent.create) return {blocked:false,label:'建立新同房組'}
  if (intent.choice==='friends') return {blocked:false,label:intent.groupId?'加入同房組':'稍後決定同住人'}
  return {blocked:false,label:''}
}
