import { useStaffCopy } from '../../preferences/staff-copy'
import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { WindowProps } from './RegistrationWindows'
import { sameStayRequest, failure, roomLabel, currentRoomLabel, validRoom, type Stay } from './office-rows'
import { registrationId } from './registration-receipts'
import { groupLabels,roomDecision,officeReview,canRejectStay,stayWait,type RoomIntent } from './annual-stay'
import { AdminSectionCard } from '../../components/patterns'

type Request = RoomIntent & {choice:Stay['choice']; groupId?:string; familySubjects?:string[]}
function validRequest(room:Request,pending=false) {
  const ids=room.familySubjects
  return validRoom(room,pending) && (ids===undefined || (room.choice==='family' && Array.isArray(ids) &&
    ids.every(registrationId) && new Set(ids).size===ids.length))
}
function selectionChange(before:Request,after:Request,tr:ReturnType<typeof useStaffCopy>) {
  if(!before.familySubjects&&!after.familySubjects)return ''
  const current=new Set(before.familySubjects)
  const next=new Set(after.familySubjects)
  const added=[...next].filter(id=>!current.has(id)).length
  const removed=[...current].filter(id=>!next.has(id)).length
  return tr('同住意願名單（不含發起人）由 {0} 人改為 {1} 人，新增 {2} 人、移出 {3} 人。',current.size,next.size,added,removed)
}
type RoomRow = Request & { groups?:{groupId:string;people:number}[]; entryId:string; entryVersion:string; revision:string; state:string; name:string; people:number; vacancies?:number; unplaced?:number; pending?:Request }
type RoomList = { rows:RoomRow[]; total:number; locked:boolean }
const size=20

type OriginalReview={
  entryId:string;expected:Stay;entryVersion:string;until:string
  busy:(value:boolean)=>void;done:()=>Promise<void>;failed:(message:string)=>void
}
export function WindowStayDesk({api,eventId,binding,annual=true,original}:{original?:OriginalReview;annual?:boolean;binding:{authorityId?:string;assignmentId?:string};api:WindowProps['api'];eventId:string}) {
  const tr = useStaffCopy()

  const [rooms,load]=useState<RoomList>()
  const [page,go]=useState(1)
  const [selection,choose]=useState<{room:RoomRow;decision:'approve'|'reject'}>()
  const [busy,working]=useState(false)
  const [notice,tell]=useState('')
  const [decisionResult,setDecisionResult]=useState('')
  const [refresh,update]=useState(0)
  const active=useRef<AbortController|null>(null)
  const entryId=original?.entryId,entryVersion=original?.entryVersion,expected=original?.expected
  useEffect(()=>{
    const controller=new AbortController()
    active.current=controller
    const hide=()=>{controller.abort();load(undefined);choose(undefined);working(false);setDecisionResult('');tell("已隱藏同房需求。")}
    const visibility=()=>{if(document.hidden)hide()}
    const {signal}=controller
    api.stayDesk({authorityId:binding.authorityId,assignmentId:binding.assignmentId,mode:'live',eventId,stay:true,page,...entryId?{entryId,size:1}:{size}},signal).then(result=>{
      if(signal.aborted)return
      if(typeof result.locked!=='boolean'||!Number.isSafeInteger(result.total)||result.total<0||
        !result.rows.every(r=>[r.entryId,r.entryVersion,r.revision].every(registrationId) && validRequest(r) &&
        (!('groups' in r) || (Array.isArray(r.groups) && r.groups.every(g=>g && registrationId(g.groupId) && Number.isSafeInteger(g.people) && g.people>0))) && (!r.pending||(validRequest(r.pending,true) && !('pending' in r.pending))) && Number.isSafeInteger(r.people) && [r.vacancies,r.unplaced].every(n=>n===undefined||Number.isSafeInteger(n)&&n>=0)))throw Error()
      if(entryId && (result.total!==1||result.rows.length!==1||result.rows[0].entryId!==entryId||
        result.rows[0].entryVersion!==entryVersion||result.rows[0].state!=='confirmed'||!result.rows[0].pending||
        !expected||!sameStayRequest(expected,result.rows[0].pending)))throw Error()
      if(page>1&&!result.rows.length)go(1)
      else load(result)
    }).catch(error=>{if(!signal.aborted)tell(failure(error,'無法讀取同房需求。'))})
    window.addEventListener('pagehide',hide)
    document.addEventListener('visibilitychange',visibility)
    const timer=setTimeout(hide,300000)
    return ()=>{controller.abort();window.removeEventListener('pagehide',hide);document.removeEventListener('visibilitychange',visibility);clearTimeout(timer)}
  },[api,page,eventId,entryId,entryVersion,expected,refresh,binding.authorityId,binding.assignmentId])
  async function decide(){
    const signal=active.current?.signal
    if(busy||!selection||!signal||signal.aborted||document.hidden||rooms?.locked)return
    const {room:{entryId,entryVersion,revision,pending},decision}=selection
    if(!pending||!canRejectStay(pending)||decision==='approve'&&roomDecision(pending).blocked)return
    setDecisionResult('')
    working(true);original?.busy(true)
    try {
      if(original&&!(Date.parse(original.until)>Date.now()))throw Error()
      const request={...binding,mode:'live' as const,eventId,entryId,entryVersion,stayRevision:revision,decision}
      const receipt=await api.decide(request,signal)
      signal.throwIfAborted()
      if(receipt.entryId!==entryId||receipt.mode!=='live')throw Error()
      if(original){
        const latest=await api.stayDesk({...binding,mode:'live',eventId,entryId,stay:true,page:1,size:1},signal)
        signal.throwIfAborted()
        const current=latest.rows[0]
        if(latest.total!==1||latest.rows.length!==1||current.entryId!==entryId||!registrationId(current.revision)||
           current.revision===revision||current.pending)throw Error()
        await original.done()
        return
      }
      setDecisionResult(decision==='approve'?'已核准同房調整。':'已拒絕調整，保留原同房安排。')
      update(n=>n+1)
    } catch(error){
      if(!signal.aborted)(original?.failed??tell)(failure(error,'無法確認調整結果，請重查同房需求。'))
    }
    finally{if(!signal.aborted){original?.busy(false);working(false);load(undefined);choose(undefined)}}
  }
  const groups=groupLabels(rooms?.rows.flatMap(r=>[r,...(r.groups??[]).map(g=>({choice:r.choice,groupId:g.groupId}))])??[])
  return <AdminSectionCard title={tr("同房需求")}>
    {decisionResult && <p role="status">{tr(decisionResult)}</p>}
    {notice && <p role="alert">{tr(notice)}</p>}
    {!rooms ? notice?<Button onPress={()=>{tell('');update(n=>n+1)}}>{tr("重新查詢")}</Button>:<p role="status">{tr("讀取中…")}</p>:<div className="registration-office sentry-block" data-sentry-block="">
      <p>{tr("{0} · 共 {1} 筆", rooms.locked ? tr("同房已鎖定") : tr("可調整同房"), rooms.total)}</p>
      {rooms.rows.map(room=><section key={room.entryId} className="office-room">
        <div>{annual ? tr("報名編號") : room.name} <strong>{room.entryId.slice(0,8).toUpperCase()}</strong> · {tr("原單 {0} 人",room.people)}
          {room.pending?<div className="stay-diff-box">
            <p>{tr('目前安排')} · {currentRoomLabel(room,tr,groups)}</p>
            <p>{tr("申請改為 {0}",roomLabel(room.pending,tr,groups))}</p>
          </div>:<p>{currentRoomLabel(room,tr,groups)}</p>}
          {room.groups?.map(g=><p key={g.groupId}>{tr("同房組 {0} 共 {1} 人",groups.get(g.groupId),g.people)}</p>)}
          {!!room.vacancies && <p>{tr("鎖房後保留空位 {0} 位，請人工確認。", room.vacancies)}</p>}
          {!!room.unplaced && <p>{tr("尚有 {0} 人待安排。", room.unplaced)}</p>}
          {room.pending && <>
            <p>{tr(stayWait(room.pending))} · {tr('原同房安排維持不變')}</p>
            {officeReview(room.pending)&&roomDecision(room.pending).label && <p>{tr(roomDecision(room.pending).label)}</p>}
            {selectionChange(room,room.pending,tr) && <p>{selectionChange(room,room.pending,tr)}</p>}</>}
        </div>
        {room.pending&&canRejectStay(room.pending)&&!rooms.locked&&(selection?.room===room?<div className="toolbar-actions">
          <Button variant="secondary" isDisabled={busy} onPress={()=>choose(undefined)}>{tr("取消")}</Button>
          <Button variant={selection.decision==='approve'?'primary':'danger'} isDisabled={busy} onPress={decide}>{selection.decision==='approve'?tr("確認核准調整"):tr("確認拒絕調整")}</Button>
        </div>:<div className="toolbar-actions">
          <Button isDisabled={busy||roomDecision(room.pending).blocked} onPress={()=>choose({room,decision:'approve'})}>{tr("核准調整")}</Button>
          <Button isDisabled={busy} variant="danger" onPress={()=>choose({room,decision:'reject'})}>{tr("拒絕調整")}</Button>
        </div>)}
      </section>)}
      {rooms.total>size&&<PaginationBar page={page} totalPages={Math.ceil(rooms.total/size)} countLabel={rooms.total+' ' + tr("筆")}
        labels={{previous:tr("上一頁"),next:tr("下一頁")}} onPageChange={p=>{if(!busy){setDecisionResult('');load(undefined);choose(undefined);go(p)}}}/>}
    </div>}
  </AdminSectionCard>
}
