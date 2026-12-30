import { WindowStayDesk } from './WindowStayDesk'
import {annualNameKey} from './annual-names'
import { annualRoomManagement } from './annual-room-feature'
import { useStaffCopy } from '../../preferences/staff-copy'
import { StatusBadge } from '../../components/StatusBadge'
import { WindowAgent } from './WindowAgent'
import { Button } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RegistrationWindowDeskRow as Row } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { registrationId } from './registration-receipts'
import { groupLabels, roomDecision, canRejectStay } from './annual-stay'
import { annualFlightLabel } from './annual-flight-copy'
import { sameStayRequest, verifyingEntry, verifyingLabel, verifyingParticipant, entryRows, failure, currentRoomLabel, requestLabel, validRoom, type OfficeTable } from './office-rows'

const flightLabels:Record<string,string>={
  'b1d58d80-b1d7-4066-83e5-1f7d2d4d5500':'請辦公室協助訂票',
  'e6ff075c-7b52-45d3-a4fd-1459ff25c19b':'從海外飛行（請洽辦公室）',
  'b7cefa47-c9fd-4d30-85ca-60f2d6cc0c37':'特殊狀況者（請洽辦公室）',
}
function flightLabel(value:unknown) {
  return typeof value==='string' && Object.hasOwn(flightLabels,value) ? flightLabels[value] : undefined
}

export function WindowApplication({canViewOverseas,api,table,review,entryId,selectedCode,expectedSubject,fullReview,close,done,failed,binding,toolsOnly,onBusy}:{
  canViewOverseas?:boolean
  toolsOnly?:boolean;onBusy?:(busy:boolean)=>void
  binding:{authorityId?:string;assignmentId?:string}
  review?:Row; fullReview?:boolean
  api:WindowProps['api']; table:Pick<OfficeTable,'until'|'eventId'|'eventVersion'|'rows'|'stays'|'participantRefs'|'needs'> & Partial<Pick<OfficeTable,'view'|'headers'>>; entryId:string; selectedCode?:string; expectedSubject?:string
  close:()=>void; done:(canceled?:string[])=>void; failed:(message:string)=>void
}) {
  const tr = useStaffCopy()
  const basic=!!review&&!fullReview

  const region=useRef<HTMLElement>(null)
  const selected=useRef<HTMLDivElement>(null)
  useEffect(()=>{ if (!document.hidden) region.current?.focus() },[])
  const [entry,show]=useState<Row & {hiddenCount?:number}>()
  useEffect(()=>{
    if(entry && selectedCode && !document.hidden)selected.current?.focus()
  },[entry,selectedCode])
  const [decision,choose]=useState<'approve'|'reject'>()
  const returnCode=useRef('')
  const returning=useRef('')
  useEffect(()=>{
    if(document.hidden)return
    if(decision){
      returning.current=decision
      region.current?.focus()
    }else if(returning.current){
      const anchor=region.current?.querySelector<HTMLElement>('[data-review-action="'+returning.current+'"][data-review-code="'+CSS.escape(returnCode.current)+'"]')??selected.current??region.current
      returning.current=''
      anchor?.focus()
    }
  },[decision])
  const [individual,pick]=useState<{code:string;subjectId:string;personRevision:string;label:string;reapply?:boolean;room?:boolean;cancelCode?:string}>()
  const [busy,working]=useState(false)
  function setBusy(value:boolean){working(value);onBusy?.(value)}
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>onBusy?.(false),[onBusy])
  const {eventId}=table
  const groups=groupLabels(Object.values(table.stays??{}))
  const people=useMemo(()=>{
    if(!review)return entryRows(table,entryId)
    return (review.participants??[]).map(p=>{
      const code=entryId.slice(0,8).toUpperCase()+'-'+String(p.position).padStart(2,'0')
      const state=p.state==='canceled'?'已取消':p.state==='rejected'?'已退回':p.state==='reapply_pending'?'重新報名待審':
        p.state==='cancel_pending'||review.state==='cancel_pending'?'取消待審':review.state==='pending'?'待審查':'已核准'
      return [code,code,state,'','']
    })
  },[table,entryId,review])
  const query=useMemo(()=>({authorityId:binding.authorityId,assignmentId:binding.assignmentId,eventId,mode:'live' as const,entryId,page:1,size:1}),[binding.authorityId,binding.assignmentId,eventId,entryId])
  const subjects=useMemo(()=>new Map(review
    ? (review.participants??[]).map((p,i)=>[p.subjectId,people[i][0]] as const)
    : people.map(([code])=>[table.participantRefs![code].subjectId,code] as const)),[people,table,review])
  const staySubject=onBusy&&!toolsOnly&&selectedCode&&table.stays?.[selectedCode]?.pending?table.participantRefs?.[selectedCode]?.subjectId:undefined
  // Desk includes restricted participants. Only a scoped personal stay can proceed without their refs.
  const visibleRow=useCallback((row:Row,hiddenCount=0)=>{
    const all=row.participants
    if(hiddenCount&&all?.length!==subjects.size+hiddenCount)throw Error()
    if(!all||all.length<=subjects.size)return row
    if(!registrationId(staySubject)||row.state!=='confirmed'||new Set(all.map(p=>p.subjectId)).size!==all.length||
      new Set(all.map(p=>p.position)).size!==all.length)throw Error()
    const participants=all.filter(p=>{
      if(subjects.has(p.subjectId))return true
      const code=entryId.slice(0,8).toUpperCase()+'-'+String(p.position).padStart(2,'0')
      if(!registrationId(p.subjectId)||!p.position||!Number.isSafeInteger(p.position)||p.position<1||p.position>100||
        table.participantRefs?.[code]||!table.rows.some(r=>r[0]===code))throw Error()
      return false
    })
    const target=participants.find(p=>p.subjectId===staySubject)
    if(!target?.position||!registrationId(target.revision)||!hiddenCount&&!target.pendingStay?.affectedPositions?.includes(target.position))throw Error()
    return {...row,participants,hiddenCount:all.length-participants.length}
  },[entryId,staySubject,subjects,table])
  const onError=useRef(failed)
  useEffect(()=>{onError.current=failed},[failed])
  useEffect(()=>{
    const controller=new AbortController()
    active.current=controller
    api.desk(query,controller.signal).then(({rows,total})=>{
      if (controller.signal.aborted) return
      const row=visibleRow(rows[0])
      if ((!review&&!people.length)||subjects.size!==people.length||selectedCode&&!people.some(([code])=>code===selectedCode))throw Error()
      if (row.participants && (row.participants.length!==people.length ||
        new Set(row.participants.map(p=>p.subjectId)).size!==people.length ||
        new Set(row.participants.map(p=>p.position)).size!==people.length ||
        row.participants.some(p=>('pendingFlightOptionId' in p && !flightLabel(p.pendingFlightOptionId)) ||
          !!p.pendingStay && (!validRoom(p.pendingStay,true) ||
          (p.pendingStay.affectedPositions?.some(position=>!people.some(r=>Number(r[0].split('-')[1])===position))) || p.ticketChange==='pending'||p.state!=='active') || !p.position || !subjects.has(p.subjectId)||Number(subjects.get(p.subjectId)?.split('-')[1])!==p.position))) throw Error()
      if(total!==1 || rows.length!==1 || row.entryId!==entryId || row.mode!=='live' || !registrationId(row.entryVersion)) throw Error()
      if(review&&(row.entryVersion!==review.entryVersion||row.state!==review.state||
        (row.participants?.length??0)!==people.length||row.participants?.some(p=>!registrationId(p.subjectId)||!registrationId(p.revision)||
          !Number.isSafeInteger(p.position)||(p.position??0)<1||!review.participants?.some(previous=>previous.position===p.position&&
            previous.subjectId===p.subjectId&&previous.revision===p.revision&&previous.state===p.state))))throw Error()
      if(expectedSubject&&table.participantRefs&&people.some(([code])=>{
        const ref=table.participantRefs?.[code]
        return !!ref&&!row.participants?.some(p=>p.subjectId===ref.subjectId&&code===entryId.slice(0,8).toUpperCase()+'-'+String(p.position).padStart(2,'0'))
      }))throw Error()
      if(expectedSubject){
        const matches=row.participants?.filter(p=>p.subjectId===expectedSubject)
        const target=matches?.[0]
        const stay=selectedCode&&table.stays?.[selectedCode]?.pending
        // A whole-entry request is returned by stayDesk, not by the participant read.
        if(stay&&row.participants?.some(p=>p.pendingStay)&&
          (!target?.pendingStay||!sameStayRequest(stay,target.pendingStay)))throw Error()
        if(!target?.position || matches?.length!==1 || !registrationId(target.revision) ||
          !Number.isSafeInteger(target.position) || target.position<1 ||
          selectedCode!==subjects.get(expectedSubject) ||
          people.filter(r=>r[0]===selectedCode).length!==1 || new Set(people.map(r=>r[0])).size!==people.length)throw Error()
      }
      if(row.state==='cancel_pending' && row.participants?.some(p=>{
        const line=people.find(r=>Number(r[0].split('-')[1])===p.position)
        return (line?.[2]==='取消待審') !== (p.state!=='canceled' && p.state!=='rejected')
      })) throw Error()
      show(row)
    }).catch(error=>{if(!controller.signal.aborted) onError.current(failure(error,'無法核對報名資料，請重新查詢名冊。'))})
    return ()=>controller.abort()
  },[api,query,entryId,selectedCode,expectedSubject,people,subjects,visibleRow,review,table.participantRefs,table.stays])
  const [duplicateChecked,verified]=useState(false)
  const needsReview=individual?.reapply && decision==='approve' && !duplicateChecked
  const cancel=entry?.state==='cancel_pending'
  const operationLabel=cancel?'整單取消':'整單'
  async function refreshStay(target?:{subjectId:string;personRevision:string}) {
    const signal=active.current!.signal
    const {rows,total}=await api.desk(query,signal)
    signal.throwIfAborted()
    const fresh=entry?.hiddenCount?visibleRow(rows[0],entry.hiddenCount):rows[0]
    if(document.hidden||!(Date.parse(table.until)>Date.now())||total!==1||rows.length!==1||fresh.mode!=='live'||
      fresh.entryId!==entryId||!registrationId(fresh.entryVersion)||fresh.participants?.length!==subjects.size||
      new Set(fresh.participants.map(p=>p.subjectId)).size!==subjects.size||
      fresh.participants.some(p=>!subjects.has(p.subjectId)||Number(subjects.get(p.subjectId)?.split('-')[1])!==p.position||
        target&&p.subjectId===target.subjectId&&(p.pendingStay||!registrationId(p.revision)||p.revision===target.personRevision)))throw Error()
    done()
  }
  async function submit() {
    const signal=active.current?.signal
    if (basic&&(individual||entry?.state!=='pending'))return
    if (needsReview || busy || !entry || !signal || signal.aborted || !decision || (individual ? entry.state!=='confirmed' && entry.state!=='canceled':!cancel && entry.state!=='pending')) return
    if(entry.hiddenCount&&(!individual?.room||individual.subjectId!==staySubject))return
    if(individual?.room){
      const request=entry.participants?.find(p=>p.subjectId===individual.subjectId)?.pendingStay
      if(!request||!canRejectStay(request)||decision==='approve'&&roomDecision(request).blocked)return
    }
    setBusy(true)
    try {
      if (document.hidden || !(Date.parse(table.until)>Date.now())) throw Error()
      const command={...binding,eventId,entryId,mode:'live' as const,entryVersion:entry.entryVersion,decision,
        ...(individual?{subjectId:individual.subjectId,personRevision:individual.personRevision}:{})}
      const receipt=await api.decide(command,signal)
      signal.throwIfAborted()
      if (receipt.mode!=='live' || receipt.entryId!==entryId || (!individual && receipt.state!==(cancel?(decision==='approve'?'canceled':'confirmed'):decision==='approve'?'confirmed':'rejected'))) throw Error()
      if(individual?.room)return await refreshStay(individual)
      const canceled = individual?.cancelCode ? [individual.cancelCode] : cancel ? initial.map(row=>row[0]) : undefined
      if(decision==='approve' && canceled) done(canceled)
      else done()
    } catch(error) {
      if(!signal.aborted)failed(failure(error,'無法確認結果，請重新查詢報名資料後再操作。'))
    }
  }
  if(entry&&entry.state==='pending'&&(verifyingEntry(entry)||people.some(([code,,state])=>verifyingParticipant(table,code,state)))){
    return <section ref={region} tabIndex={-1} className="registration-office" aria-label={tr('報名明細')}>
      <p role="status">{tr(verifyingLabel)}</p>
      <Button variant="secondary" onPress={close}>{tr(onBusy?'返回個人資料':'返回名冊')}</Button>
    </section>
  }
  if(toolsOnly){
    const member=people.find(([code])=>code===selectedCode)
    const person=entry?.participants?.find(p=>p.position===Number(selectedCode?.split('-')[1]))
    if(!entry)return <p role="status">{tr('讀取報名資料中…')}</p>
    const canReturn=person&&'choice' in person?person.choice==='office'||person.choice==='pending':member?.[3]==='請辦公室協助訂票'||member?.[3]==='辦公室代訂'
    return <section className="registration-office">
      {member&&person&&active.current&&entry.state==='confirmed'&&person.state==='active'&&!person.pendingStay&&person.ticketChange!=='pending'&&
        registrationId(person.revision)&&registrationId(person.subjectId)&&binding.authorityId&&(canReturn||(person.position??1)>1)?
        <WindowAgent api={api} scope={{eventId,eventVersion:table.eventVersion,entryId,...binding}} name={member[1]} person={person}
          canReturn={canReturn} until={table.until} signal={active.current.signal} done={done} failed={failed} onBusy={setBusy}/>:
        <p>{tr('沒有可用的操作')}</p>}
      <Button isDisabled={busy} variant="secondary" onPress={close}>{tr('返回個人資料')}</Button>
    </section>
  }
  if((expectedSubject||onBusy||review) && !entry)return <section ref={region} tabIndex={-1}><p role="status">{tr('讀取報名資料中…')}</p></section>
  const initial=cancel ? people.filter(row=>row[2]==='取消待審') : people.filter(([code])=>!entry?.participants?.some(p=>p.position===Number(code.split('-')[1])&&p.state==='append_pending'))
  const single=!!onBusy&&people.length===1
  const selectedMember=selectedCode&&people.some(([code])=>code===selectedCode)
  const receipt = entryId.slice(0,8).toUpperCase()
  const applicant = people.find(([code]) => code === receipt + '-01')?.[1]?.trim()
  const wholeStay=entry?.state==='confirmed'&&entry.participants?.length&&!entry.participants.some(p=>p.pendingStay)
    ? table.stays?.[selectedCode??people.find(([code])=>table.stays?.[code]?.pending)?.[0]??'']?.pending : undefined
  const label=decision==='approve'?'核准':'拒絕'
  const ref=individual&&table.participantRefs?.[individual.code]
  const target=individual&&table.view==='roster'&&ref?.entryId===entryId&&ref.subjectId===individual.subjectId
    ? table.rows.find(row=>row[0]===individual.code) : undefined
  const birthday=table.headers?.[10]==='生日'?target?.[10]:undefined

  const matches=individual?.reapply&&target&&target[1]?.trim()&&!['-','—','資料待確認'].includes(target[1])
    ? table.rows.filter(row=>row[0]!==target[0]&&!['已取消','已退回'].includes(row[2])&&annualNameKey(row[1])===annualNameKey(target[1])) : undefined
  const impact = (cancel || individual?.cancelCode) && decision && <p className="annual-callout">{decision==='approve' ?
    tr(annualRoomManagement?'核准只取消報名，不會自動退票或退款。請核對訂票與住宿安排。':'核准只會取消報名，不會自動退票或退款。請先核對訂票狀態。') :
    tr("拒絕後仍保留原報名及名額。")}</p>
  return <section ref={region} tabIndex={-1} className="registration-office" aria-label={tr("報名明細")}>
    {!decision&&<>
    {single&&entry?.state==='pending'&&<p>{tr('待審查')}</p>}
    {!!entry?.hiddenCount&&<p>{tr('可查看的同筆成員')}</p>}
    {review&&entry?.answers.map(({label,value},i)=><p key={i}><strong>{label}</strong> <span>{label.replace(/^\d+ · /,'')==='這次的機票如何安排？'?tr(annualFlightLabel(value)):value}</span></p>)}
    {!single&&!entry?.hiddenCount&&!!people.length&&<h3>{tr("{0} · 報名明細 · 共 {1} 人", applicant && applicant !== '-' && applicant !== '資料待確認' ? applicant : receipt, people.length)}</h3>}
    {selectedMember&&onBusy&&!single&&<small>{tr('報名表編號')} {receipt}</small>}
    {selectedMember&&!onBusy&&<p>{tr('報名表編號')} {receipt} · {tr('目前選取的成員')} {selectedCode}</p>}
    {selectedMember&&entry?.participants?.some(p=>p.pendingStay)&&people.length>1&&<p>{tr('同單不代表同房。正式房號請逐晚核對。')}</p>}
    {single&&selectedMember&&!decision&&people[0][2]==='取消待審'&&
      <div className="annual-cancel-summary"><small>{selectedCode}</small><h3>{tr('取消待審')}</h3></div>}
    {people.map(([code,name,state,flight,status])=>{
      const person=entry?.participants?.find(p=>p.position===Number(code.split('-')[1]))
      const {subjectId,revision}=person??{}
      const target=person && 'pendingFlightOptionId' in person ? flightLabel(person.pendingFlightOptionId) : undefined
      const current=person && 'flightOptionId' in person ? flightLabel(person.flightOptionId) : undefined
      const operation=entry?.hiddenCount?undefined:person?.state==='append_pending'?'追加家屬':person?.state==='cancel_pending' && state==='取消待審'?'取消報名':
        person?.state==='reapply_pending' && state==='重新報名待審'?'重新報名':person?.state==='active' && person.ticketChange==='pending'?target?tr('更改機票安排為{0}', tr(annualFlightLabel(target))):'改為自行購票':
        undefined
      const affected=people.filter(([other])=>other!==code &&
        person?.pendingStay?.affectedPositions?.includes(Number(other.split('-')[1])))
      const currentPerson=selectedCode===code,stay=table.stays?.[code]
      const pendingStay=person?.pendingStay
      return <div key={code} ref={currentPerson?selected:undefined} tabIndex={currentPerson?-1:undefined}
        className={currentPerson&&!single?"annual-member-card annual-current-person":"annual-member-card"} data-current={currentPerson&&!single||undefined}>
      {!single&&<><strong className="annual-member-card__head">{name}</strong>
        {!review&&<code className="annual-member-code">{code}</code>}
        <StatusBadge tone={operation?'warning':'neutral'}>{tr(onBusy&&state==='已核准'?'已報名':state)}</StatusBadge></>}
      {!review&&<dl className="annual-member-facts">
        <dt>{tr('機票安排')}</dt><dd>{tr(annualFlightLabel(current ?? flight))} · {tr(status)}</dd>
        {stay&&<><dt>{tr('同房意願')}</dt><dd>{currentRoomLabel({...stay,room:undefined},tr,groups)}</dd>
          {(annualRoomManagement||person?.pendingStay||stay.room)&&<><dt>{tr('逐晚配房紀錄')}</dt><dd>{stay.room||tr('尚無配房紀錄')}</dd></>}</>}
      </dl>}
      {table.needs?.[code]&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{tr("特殊需求　{0}",table.needs[code])}</p>}
      {pendingStay?<><dl className="annual-member-facts"><dt>{tr('申請變更')}</dt><dd>{tr("申請改為 {0}",requestLabel(pendingStay,tr,groups))}
        {affected.map(r=>' · '+r[1]+'（'+r[0]+'）')}</dd></dl>
        {!basic&&entry?.state==='confirmed'&&!decision&&canRejectStay(pendingStay)&&(!entry.hiddenCount||subjectId===staySubject)&&(!expectedSubject||expectedSubject===subjectId)&&
          registrationId(subjectId)&&registrationId(revision)&&<div className="toolbar-actions annual-member-actions">
            {(['reject','approve'] as const).map(choice=><Button key={choice} data-review-action={choice} data-review-code={code} variant={choice==='reject'?'secondary':'primary'}
              isDisabled={choice==='approve'&&roomDecision(pendingStay).blocked}
              onPress={()=>{returnCode.current=code;pick({code,subjectId,personRevision:revision,room:true,
                label:[name+'（'+code+'）',...affected.map(r=>r[1]+'（'+r[0]+'）')].join('、')+tr('的')+tr('同房調整')+tr('，目標為')+requestLabel(pendingStay,tr,groups)});choose(choice)}}>
              {tr('{0}{1}',tr(choice==='approve'?'核准':'拒絕'),tr('同房調整'))}</Button>)}
          </div>}
      </>:<>
      {!basic&&(!onBusy||review&&entry?.state==='confirmed'&&person?.state==='active') && !cancel && person && active.current && !decision && !operation && !table.stays?.[code]?.pending && !['已取消','已退回'].includes(state) && <WindowAgent canReturn={'choice' in person ? person.choice==='office'||person.choice==='pending' : flight==='辦公室代訂'||flight==='請辦公室協助訂票'} api={api} scope={{eventId,eventVersion:table.eventVersion,entryId,...binding}} name={name} person={person} until={table.until} onBusy={onBusy} signal={active.current.signal} done={done} failed={failed}/>}
      {!basic&&(!expectedSubject||!onBusy||currentPerson) && (entry?.state==='confirmed'||entry?.state==='canceled'&&person?.state==='reapply_pending') && operation && registrationId(subjectId) && registrationId(revision) && !decision &&
        <div className="toolbar-actions annual-member-actions">{(['reject','approve'] as const).map(choice=><Button key={choice} data-review-action={choice} data-review-code={code} variant={choice==='reject'?'secondary':'primary'}
          onPress={()=>{returnCode.current=code;verified(false);pick({code,subjectId,personRevision:revision,reapply:person?.state==='reapply_pending',cancelCode:operation==='取消報名'?code:undefined,
            label:[name+'（'+code+'）',...affected.map(r=>r[1]+'（'+r[0]+'）')].join('、')+tr("的")+tr(operation)});choose(choice)}}>
          {tr('{0}{1}', choice==='approve'?tr('核准'):tr('拒絕'),tr(operation))}</Button>)}</div>}
      </>}
    </div>})}
    {!!wholeStay&&!decision&&<WindowStayDesk api={api} eventId={eventId} binding={binding}
      original={{entryId,expected:wholeStay,entryVersion:entry!.entryVersion,until:table.until,busy:setBusy,done:refreshStay,failed}}/>}
    </>}
    {individual && decision ? <>
      <div className="annual-decision-card"><p className="annual-decision-summary">{tr("確定{0}{1}？{2}", tr(label), individual.label, individual.cancelCode ? "" : individual.room ? tr("同住意願不保證配房。") : tr("其他家人維持原狀。"))}</p>
      {target&&<dl className="annual-member-facts">
        <dt>{tr('對象編號')}</dt><dd>{individual.code}</dd>
        <dt>{tr('生日')}</dt><dd>{birthday&&birthday!=='-'?birthday:'—'}</dd>
      </dl>}
      {matches&&<div className={matches.length?'annual-callout annual-callout--warning':'annual-rule-hint'}>
        {matches.length?matches.map(row=><p key={row[0]}>{tr('同名提醒：名冊另有同名人員 {0}（{1}），請核對生日與本人意願',row[0],tr(row[2]))}</p>)
          :tr(canViewOverseas?'同名檢查僅涵蓋本次一般名冊，請另核對海外團體。':'同名檢查僅涵蓋本次一般名冊。')}
      </div>}
      {impact}</div>
      {individual.reapply && decision==='approve' && <div className="annual-check-card"><strong>{tr('重複報名確認')}</strong>
      <label className="annual-check-label">
        <input type="checkbox" checked={duplicateChecked} disabled={busy} onChange={e=>verified(e.target.checked)} />
        {tr("我已核對本場所有報名資料的姓名、生日與報名狀態，確認此人未重複報名。若疑似重複，請先聯絡報名人。")}
      </label></div>}
      <div className="annual-decision-actions">
        <Button variant="secondary" isDisabled={busy} onPress={()=>{pick(undefined);choose(undefined)}}>{tr("取消")}</Button>
        <Button variant={decision==='approve'?'primary':'danger'} isDisabled={busy||needsReview} onPress={submit}>{tr("確認{0}{1}", tr(label), individual.room?tr('同房調整'):individual.cancelCode?tr('取消報名'):individual.reapply?tr('重新報名'):tr('此人'))}</Button>
      </div>
    </> : !entry ? <p role="status">{tr("讀取報名資料中…")}</p> : (!!initial.length||!!review&&!people.length) && (!basic&&cancel || (entry.state==='pending' && initial.every(row=>row[2]==='待審查'))) ?
      decision ? <>
        <div className="annual-decision-card"><div className="annual-decision-summary">{!initial.length?<p>{tr('請核對報名編號及整單申請。')} {receipt}</p>:<p>{tr("確定{0}{1}？將影響{2}，共 {3} 人。", tr(label), cancel ? tr("整單取消申請") : tr("整張申請"), initial.map(row=>cancel ? row[1]+'（'+row[0]+'）' : row[1]).join('、'), initial.length)}</p>}
        </div>{impact}</div>
        <div className="annual-decision-actions">
          <Button variant="secondary" isDisabled={busy} onPress={()=>choose(undefined)}>{tr("取消")}</Button>
          <Button isDisabled={busy} variant={decision==='approve'?'primary':'danger'} onPress={submit}>{tr("確認{0}{1}", tr(label), tr(operationLabel))}</Button>
        </div>
      </> : <div className="toolbar-actions annual-member-actions">
        <Button variant="danger" data-review-action="reject" data-review-code="" onPress={()=>{returnCode.current='';choose('reject')}}>{tr("拒絕{0}", tr(operationLabel))}</Button>
        <Button data-review-action="approve" data-review-code="" onPress={()=>{returnCode.current='';choose('approve')}}>{tr("核准{0}", tr(operationLabel))}</Button>
      </div> : people.some(row=>row[2]==='待審查') && <p role="alert">{tr("報名已更新，請重新查詢名冊。")}</p>}
    {!decision&&<Button isDisabled={busy} variant="secondary" onPress={close}>{tr(onBusy&&!review?'返回個人資料':'返回名冊')}</Button>}
  </section>
}
