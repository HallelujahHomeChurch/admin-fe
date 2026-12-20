import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { WindowProps } from './RegistrationWindows'
import { failure, roomLabel, validRoom, type Stay } from './office-rows'
import { registrationId } from './registration-receipts'
import { AdminSectionCard } from '../../components/patterns'

type Request = {choice:Stay['choice']; groupId?:string; familySubjects?:string[]}
function validRequest(room:Request) {
  const ids=room.familySubjects
  return validRoom(room) && (ids===undefined || (room.choice==='family' && Array.isArray(ids) &&
    ids.every(registrationId) && new Set(ids).size===ids.length))
}
function selectionChange(before:Request,after:Request) {
  if(!before.familySubjects&&!after.familySubjects)return ''
  const current=new Set(before.familySubjects)
  const next=new Set(after.familySubjects)
  const added=[...next].filter(id=>!current.has(id)).length
  const removed=[...current].filter(id=>!next.has(id)).length
  return '同住意願名單（不含發起人）由 '+current.size+' 人改為 '+next.size+' 人，新增 '+added+' 人、移出 '+removed+' 人。'
}
type RoomRow = Request & { entryId:string; entryVersion:string; revision:string; state:string; name:string; people:number; vacancies?:number; unplaced?:number; pending?:Request }
type RoomList = { rows:RoomRow[]; total:number; locked:boolean }
const size=20

export function WindowStayDesk({api,eventId,binding}:{binding:{authorityId?:string;assignmentId?:string};api:WindowProps['api'];eventId:string}) {
  const [rooms,load]=useState<RoomList>()
  const [page,go]=useState(1)
  const [selection,choose]=useState<{room:RoomRow;decision:'approve'|'reject'}>()
  const [busy,working]=useState(false)
  const [notice,tell]=useState('')
  const [decisionResult,setDecisionResult]=useState('')
  const [refresh,update]=useState(0)
  const active=useRef<AbortController|null>(null)
  useEffect(()=>{
    const controller=new AbortController()
    active.current=controller
    const hide=()=>{controller.abort();load(undefined);choose(undefined);working(false);setDecisionResult('');tell('已隱藏同房需求。')}
    const visibility=()=>{if(document.hidden)hide()}
    const {signal}=controller
    api.stayDesk({authorityId:binding.authorityId,assignmentId:binding.assignmentId,mode:'live',eventId,stay:true,page,size},signal).then(result=>{
      if(signal.aborted)return
      if(typeof result.locked!=='boolean'||!Number.isSafeInteger(result.total)||result.total<0||
        !result.rows.every(r=>[r.entryId,r.entryVersion,r.revision].every(registrationId) && validRequest(r) && (!r.pending||(validRequest(r.pending) && !('pending' in r.pending))) && Number.isSafeInteger(r.people) && [r.vacancies,r.unplaced].every(n=>n===undefined||Number.isSafeInteger(n)&&n>=0)))throw Error()
      if(page>1&&!result.rows.length)go(1)
      else load(result)
    }).catch(error=>{if(!signal.aborted)tell(failure(error,'無法讀取同房需求。'))})
    window.addEventListener('pagehide',hide)
    document.addEventListener('visibilitychange',visibility)
    const timer=setTimeout(hide,300000)
    return ()=>{controller.abort();window.removeEventListener('pagehide',hide);document.removeEventListener('visibilitychange',visibility);clearTimeout(timer)}
  },[api,page,eventId,refresh,binding.authorityId,binding.assignmentId])
  async function decide(){
    const signal=active.current?.signal
    if(busy||!selection||!signal||signal.aborted||document.hidden||rooms?.locked)return
    const {room:{entryId,entryVersion,revision},decision}=selection
    setDecisionResult('')
    working(true)
    try {
      const request={...binding,mode:'live' as const,eventId,entryId,entryVersion,stayRevision:revision,decision}
      const receipt=await api.decide(request,signal)
      signal.throwIfAborted()
      if(receipt.entryId!==entryId||receipt.mode!=='live')throw Error()
      setDecisionResult(decision==='approve'?'已核准同房調整。':'已拒絕調整，保留原同房安排。')
      update(n=>n+1)
    } catch(error){if(!signal.aborted)tell(failure(error,'無法確認調整結果，請重查同房需求。'))}
    finally{if(!signal.aborted){working(false);load(undefined);choose(undefined)}}
  }
  return <AdminSectionCard title="同房需求">
    {decisionResult && <p role="status">{decisionResult}</p>}
    {notice && <p role="alert">{notice}</p>}
    {!rooms ? notice?<Button onPress={()=>{tell('');update(n=>n+1)}}>重新查詢</Button>:<p role="status">讀取中…</p>:<div className="registration-office sentry-block" data-sentry-block="">
      <p>{rooms.locked?'同房已鎖定':'可調整同房'} · 共 {rooms.total} 筆</p>
      {rooms.rows.map(room=><section key={room.entryId} className="office-room">
        <div><strong>{room.name}</strong> · {room.entryId.slice(0,8).toUpperCase()} · {room.people} 人
          <p>{roomLabel({choice:room.choice,groupId:room.groupId})}</p>
          {!!room.vacancies && <p>鎖房後保留空位 {room.vacancies} 位，請人工確認。</p>}
          {!!room.unplaced && <p>尚有 {room.unplaced} 人待安排。</p>}
          {room.pending && <><p>申請改為 {roomLabel(room.pending)}</p>
            {selectionChange(room,room.pending) && <p>{selectionChange(room,room.pending)}</p>}</>}
        </div>
        {room.pending&&!rooms.locked&&(selection?.room===room?<div className="toolbar-actions">
          <Button isDisabled={busy} onPress={decide}>{selection.decision==='approve'?'確認核准調整':'確認拒絕調整'}</Button>
          <Button isDisabled={busy} onPress={()=>choose(undefined)}>取消</Button>
        </div>:<div className="toolbar-actions">
          <Button isDisabled={busy} onPress={()=>choose({room,decision:'approve'})}>核准調整</Button>
          <Button isDisabled={busy} variant="danger" onPress={()=>choose({room,decision:'reject'})}>拒絕調整</Button>
        </div>)}
      </section>)}
      {rooms.total>size&&<PaginationBar page={page} totalPages={Math.ceil(rooms.total/size)} countLabel={rooms.total+' 筆'}
        labels={{previous:'上一頁',next:'下一頁'}} onPageChange={p=>{if(!busy){setDecisionResult('');load(undefined);choose(undefined);go(p)}}}/>}
    </div>}
  </AdminSectionCard>
}
