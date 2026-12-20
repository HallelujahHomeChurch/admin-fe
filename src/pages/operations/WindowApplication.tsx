import { WindowAgent } from './WindowAgent'
import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RegistrationWindowDeskRow as Row } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { registrationId } from './registration-receipts'
import { failure, roomLabel, validRoom, type OfficeTable } from './office-rows'

const flightLabels:Record<string,string>={
  'b1d58d80-b1d7-4066-83e5-1f7d2d4d5500':'請辦公室協助訂票',
  'e6ff075c-7b52-45d3-a4fd-1459ff25c19b':'從海外飛行（請洽辦公室）',
  'b7cefa47-c9fd-4d30-85ca-60f2d6cc0c37':'特殊狀況者（請洽辦公室）',
}
function flightLabel(value:unknown) {
  return typeof value==='string' && Object.hasOwn(flightLabels,value) ? flightLabels[value] : undefined
}

export function WindowApplication({api,table,entryId,close,done,failed,binding}:{
  binding:{authorityId?:string;assignmentId?:string}
  api:WindowProps['api']; table:OfficeTable; entryId:string
  close:()=>void; done:()=>void; failed:(message:string)=>void
}) {
  const region=useRef<HTMLElement>(null)
  useEffect(()=>{ if (!document.hidden) region.current?.focus() },[])
  const [entry,show]=useState<Row>()
  const [decision,choose]=useState<'approve'|'reject'>()
  const [individual,pick]=useState<{subjectId:string;personRevision:string;label:string;room?:boolean}>()
  const [busy,working]=useState(false)
  const active=useRef<AbortController|null>(null)
  const {eventId}=table
  const people=useMemo(()=>table.rows.filter(row=>table.stays?.[row[0]]?.entryId===entryId),[table,entryId])
  const onError=useRef(failed)
  useEffect(()=>{onError.current=failed},[failed])
  useEffect(()=>{
    const controller=new AbortController()
    active.current=controller
    const body={authorityId:binding.authorityId,assignmentId:binding.assignmentId,eventId,mode:'live' as const,entryId,page:1,size:1}
    api.desk(body,controller.signal).then(({rows,total})=>{
      if (controller.signal.aborted) return
      const row=rows[0]
      if (row.participants && (row.participants.length!==people.length ||
        new Set(row.participants.map(p=>p.position)).size!==people.length ||
        row.participants.some(p=>('pendingFlightOptionId' in p && !flightLabel(p.pendingFlightOptionId)) ||
          !!p.pendingStay && (!validRoom(p.pendingStay) ||
          (p.pendingStay.affectedPositions?.some(position=>!people.some(r=>Number(r[0].split('-')[1])===position))) || p.ticketChange==='pending'||p.state!=='active') || !p.position || !people.some(r=>Number(r[0].split('-')[1])===p.position)))) throw Error()
      if(total!==1 || rows.length!==1 || row.entryId!==entryId || row.mode!=='live' || !registrationId(row.entryVersion)) throw Error()
      show(row)
    }).catch(error=>{if(!controller.signal.aborted) onError.current(failure(error,'無法核對原單，請重新查詢名冊。'))})
    return ()=>controller.abort()
  },[api,eventId,entryId,people,binding.authorityId,binding.assignmentId])
  const cancel=entry?.state==='cancel_pending'
  const operationLabel=cancel?'整單取消':'整單'
  async function submit() {
    const signal=active.current?.signal
    if (busy || !entry || !signal || signal.aborted || !decision || (individual ? entry.state!=='confirmed' && entry.state!=='canceled':!cancel && entry.state!=='pending')) return
    working(true)
    try {
      if (document.hidden || Date.parse(table.until)<=Date.now()) throw Error()
      const command={...binding,eventId,entryId,mode:'live' as const,entryVersion:entry.entryVersion,decision,
        ...(individual?{subjectId:individual.subjectId,personRevision:individual.personRevision}:{})}
      const receipt=await api.decide(command,signal)
      signal.throwIfAborted()
      if (receipt.mode!=='live' || receipt.entryId!==entryId || (!individual && receipt.state!==(cancel?(decision==='approve'?'canceled':'confirmed'):decision==='approve'?'confirmed':'rejected'))) throw Error()
      done()
    } catch(error) {
      if(!signal.aborted)failed(failure(error,'無法確認結果，請重查原單後再操作。'))
    }
  }
  const initial=cancel ? people.filter(row=>row[2]==='取消待審') : people.filter(([code])=>!entry?.participants?.some(p=>p.position===Number(code.split('-')[1])&&p.state==='append_pending'))
  const label=decision==='approve'?'核准':'拒絕'
  return <section ref={region} tabIndex={-1} className="registration-office" aria-label="報名原單">
    <h3>{entry?.name} · 報名原單 · 共 {people.length} 人</h3>
    {people.map(([code,name,state,flight,status])=>{
      const person=entry?.participants?.find(p=>p.position===Number(code.split('-')[1]))
      const {subjectId,revision}=person??{}
      const target=person && 'pendingFlightOptionId' in person ? flightLabel(person.pendingFlightOptionId) : undefined
      const current=person && 'flightOptionId' in person ? flightLabel(person.flightOptionId) : undefined
      const operation=person?.state==='append_pending'?'追加家屬':person?.state==='cancel_pending' && state==='取消待審'?'取消報名':
        person?.state==='reapply_pending' && state==='重新報名待審'?'重新報名':person?.state==='active' && person.ticketChange==='pending'?target?'更改機票安排為'+target:'改為自行購票':
        person?.pendingStay?'同房調整':undefined
      const affected=people.filter(([other])=>other!==code &&
        person?.pendingStay?.affectedPositions?.includes(Number(other.split('-')[1])))
      return <div key={code}>
      <strong>{name}</strong>　{code} · {state}
      <p>{current ?? flight} · {status} · {roomLabel(table.stays![code])}</p>
      {table.needs?.[code] && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>特殊需求　{table.needs[code]}</p>}
      {!cancel && person && active.current && !decision && !operation && !table.stays?.[code]?.pending && !['已取消','已退回'].includes(state) && <WindowAgent canReturn={'choice' in person ? person.choice==='office'||person.choice==='pending' : flight==='辦公室代訂'||flight==='請辦公室協助訂票'} api={api} scope={{eventId,eventVersion:table.eventVersion,entryId,...binding}} name={name} person={person} until={table.until} signal={active.current.signal} done={done} failed={failed}/>}
      {(entry?.state==='confirmed'||entry?.state==='canceled'&&person?.state==='reapply_pending') && operation && registrationId(subjectId) && registrationId(revision) && !decision &&
        <div className="toolbar-actions">{(['approve','reject'] as const).map(choice=><Button key={choice}
          onPress={()=>{pick({subjectId,personRevision:revision,room:!!person?.pendingStay,
            label:[name+'（'+code+'）',...affected.map(r=>r[1]+'（'+r[0]+'）')].join('、')+'的'+operation+(person?.pendingStay?'，目標為'+roomLabel(person.pendingStay):'')});choose(choice)}}>
          {choice==='approve'?'核准':'拒絕'}{operation}</Button>)}</div>}
    </div>})}
    {individual && decision ? <>
      <p>確定{label}{individual.label}？{individual.room?'同住意願不保證配房。':'其他家人維持原狀。'}</p>
      <div className="toolbar-actions">
        <Button isDisabled={busy} onPress={submit}>確認{label}{individual.room?'同房調整':'此人'}</Button>
        <Button isDisabled={busy} onPress={()=>{pick(undefined);choose(undefined)}}>取消</Button>
      </div>
    </> : !entry ? <p role="status">讀取原單中…</p> : initial.length>0 && (cancel || (entry.state==='pending' && initial.every(row=>row[2]==='待審查'))) ?
      decision ? <>
        <p>確定{label}{cancel?"整單取消申請":"整張申請"}？將影響{initial.map(row=>row[1]).join('、')}，共 {initial.length} 人。</p>
        <div className="toolbar-actions">
          <Button isDisabled={busy} variant={decision==='approve'?'primary':'danger'} onPress={submit}>確認{label}{operationLabel}</Button>
          <Button isDisabled={busy} onPress={()=>choose(undefined)}>取消</Button>
        </div>
      </> : <div className="toolbar-actions">
        <Button onPress={()=>choose('approve')}>核准{operationLabel}</Button>
        <Button variant="danger" onPress={()=>choose('reject')}>拒絕{operationLabel}</Button>
      </div> : people.some(row=>row[2]==='待審查') && <p role="alert">報名已更新，請重新查詢名冊。</p>}
    <Button isDisabled={busy} variant="secondary" onPress={close}>返回名冊</Button>
  </section>
}
