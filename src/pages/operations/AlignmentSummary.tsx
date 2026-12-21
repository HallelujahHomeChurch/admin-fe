import { useStaffCopy } from '../../preferences/staff-copy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useAuth } from '../../auth/auth-context'
import { AlignmentCounts, AlignmentPreview, useAlignmentRequest, validTotals, type Totals } from './AlignmentPreview'
import { useOfficeCooldown } from './useOfficeCooldown'
import { registrationId } from './registration-receipts'
import type { AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'

type Props = {api:WindowProps['api'];event:AnnualEvent}
type Target = {entryId:string;subjectId:string;snapshotId:string;expires:number;seal:string}
type Plan = {view:'alignmentReview';eventId:string;eventVersion:string;referenceTime:string;until:string;targets:Target[];totals:Totals}
type Result = {Event:string;Version:string;Entry:string;Subject:string;Snapshot:string;Proof:string;Checked:boolean;Document:null;Until:string}

export function AlignmentSummary({api,event}:Props){
  const tr = useStaffCopy()

  const inspect=useAlignmentRequest(api,event)
  const cooldown=useOfficeCooldown()
  const [revision,refresh]=useState(0)
  return <section className="registration-office sentry-block" data-sentry-block="">
    <h2>{event.title}</h2>
    {inspect?<AlignmentPreview key={revision} table={event} inspect={inspect} cooldown={cooldown}/>:<p>{tr("本場目前無法預覽。")}</p>}
    {inspect&&typeof api.officeCheck==='function'&&<LegacyReview api={api} event={event} cooldown={cooldown} reset={()=>refresh(x=>x+1)}/>}
  </section>
}

export function matchesReview(plan:Plan,event:AnnualEvent,at:number){
  const expiry=Date.parse(plan.until)
  const ids=new Set<string>()
  return plan.view==='alignmentReview' && plan.eventId===event.eventId && plan.eventVersion===event.eventVersion &&
    Math.abs(Date.parse(plan.referenceTime)-at)<=15000 && expiry>Date.now() && expiry<=Date.now()+120000 &&
    validTotals(plan.totals) && Array.isArray(plan.targets) && plan.targets.length===plan.totals.eligible &&
    plan.targets.every(t=>{
      if(ids.has(t.subjectId))return false
      ids.add(t.subjectId)
      return [t.entryId,t.subjectId,t.snapshotId].every(registrationId) && t.expires===Math.floor(expiry/1000) &&
        typeof t.seal==='string' && /^[a-f0-9]{64}$/.test(t.seal)
    })
}

function LegacyReview({api,event,reset,cooldown}:Props&{reset:()=>void;cooldown:ReturnType<typeof useOfficeCooldown>}){
  const tr = useStaffCopy()
  const {waiting,stop}=cooldown
  const rosterDelay=waiting('roster')
  const reviewDelay=Math.max(waiting('inspect'), waiting('confirm'))
  const {api:account}=useAuth()
  const issuer=account&&'registrationOffice' in account?account.registrationOffice:undefined
  const [input,edit]=useState('')
  const [plan,show]=useState<Plan>()
  const [message,tell]=useState('')
  const [busy,working]=useState(false)
  const active=useRef<AbortController|null>(null)
  const at=Date.parse(input.trim().replace(' ','T')+'+08:00')
  const valid=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(input.trim())&&at<Date.now()
  useEffect(()=>{
    const leave=()=>{active.current?.abort();show(undefined)}
    const clear=()=>{if(document.hidden) leave()}
    document.addEventListener('visibilitychange',clear)
    window.addEventListener('pagehide',leave)
    return ()=>{
      document.removeEventListener('visibilitychange',clear)
      window.removeEventListener('pagehide',leave)
      active.current?.abort()
    }
  },[])
  useEffect(()=>{
    if(!plan)return
    const timer=setTimeout(()=>{show(undefined);tell("核對時間已到，請重新比對。")},Date.parse(plan.until)-Date.now())
    return ()=>clearTimeout(timer)
  },[plan])
  const {eventId,eventVersion,authorityId}=event
  if(!issuer||!registrationId(authorityId)||!event.globalAdmin||event.assignmentId||!event.canPreviewAlignment)return null
  const scope={eventId,eventVersion,authorityId}
  const challenge=issuer.challenge.bind(issuer)
  // The pinned clients forward these commands on their existing guarded routes.
  const read=api.officeView as unknown as (body:typeof scope&{view:'alignmentReview';proofId:string;referenceTime:string},s:AbortSignal)=>Promise<Plan>
  const decide=api.officeCheck as unknown as (body:typeof scope&Target&{action:'inspectLegacy'|'confirmLegacy';inspectionId?:string;proofId:string},s:AbortSignal)=>Promise<Result>
  async function run(batch?:Plan){
    if(!valid||document.hidden||active.current||(batch?reviewDelay:rosterDelay))return
    let purpose:'roster'|'inspect'|'confirm'='roster'
    const controller=new AbortController()
    const signal=controller.signal
    let completed=0
    active.current=controller
    working(true);show(undefined);reset()
    try{
      if(!batch){
        tell(tr("比對原查詢中…"))
        const proofId=await challenge({...scope,action:'roster'},signal)
        signal.throwIfAborted()
        if(!registrationId(proofId)||document.hidden)throw Error()
        const result=await read({...scope,view:'alignmentReview',proofId,referenceTime:new Date(at).toISOString()},signal)
        signal.throwIfAborted()
        if(document.hidden||!matchesReview(result,event,at))throw Error()
        show(result);tell('')
        return
      }
      if(!matchesReview(batch,event,at))throw Error()
      const targets=batch.targets.slice(0,10)
      for(const target of targets){
        tell(tr("正在核對第") + ' '+(completed+1)+' ' + tr("人，共") + ' '+targets.length+' ' + tr("人。請保持此頁開啟。"))
        const {entryId,subjectId,snapshotId,expires,seal}=target
        const person={...scope,entryId,subjectId,snapshotId}
        let inspectionId=''
        let deadline=expires*1000
        for(const action of ['inspect','confirm'] as const){
          purpose=action
          const check=()=>{signal.throwIfAborted();if(document.hidden||Date.now()>=deadline)throw Error()}
          check()
          const proofId=await challenge(action==='inspect'?{...person,action}:{...person,action,inspectionId},signal)
          check()
          if(!registrationId(proofId))throw Error()
          const step=action==='inspect'?{action:'inspectLegacy' as const}:{action:'confirmLegacy' as const,inspectionId}
          const r=await decide({...person,...step,proofId,expires,seal},signal)
          check()
          if(r.Event!==eventId||r.Version!==eventVersion||r.Entry!==entryId||r.Subject!==subjectId||r.Snapshot!==snapshotId||
            r.Document!==null||r.Checked!==(action==='confirm')||r.Proof!==proofId||!(Date.parse(r.Until)>Date.now()))throw Error()
          if(action==='inspect') deadline=Math.min(deadline,Date.parse(r.Until))
          inspectionId=proofId
        }
        completed++
      }
      tell(tr("已完成") + ' '+completed+' ' + tr("人的同工核對。請再查詢統計。"))
    }catch(error){
      // A failed proof or decision ends this run. Only a new comparison
      // followed by explicit confirmation can start another batch.
      if(!signal.aborted) stop(purpose,error)
      tell(batch?tr("核對已停止。收到") + ' '+completed+' ' + tr("人完成回覆，請重新查詢結果，避免重複處理。"):tr("無法核實原名冊。請確認查詢時間、權限或報名異動，未執行核對。"))
    }finally{
      active.current=null;working(false)
    }
  }
  return <details className="annual-settings">
    <summary>{tr("依原查詢協助核對")}</summary>
    <label className="operations-field">{tr("原查詢時間（台灣時間）")}
      <input placeholder="YYYY-MM-DD HH:mm:ss" value={input} disabled={busy}
        onChange={e=>{edit(e.target.value);show(undefined);tell('')}}/>
    </label>
    {!plan&&!busy&&<Button variant="secondary" isDisabled={!valid||!!rosterDelay} onPress={()=>run()}>{tr("比對原名冊")}</Button>}
    {plan&&<>
      <p>{tr("已比對原名冊，共 {0} 單、{1} 人。以下為目前狀態。", plan.totals.orders, plan.totals.people)}</p>
      <AlignmentCounts totals={plan.totals}/>
      {plan.targets.length>0&&<>
        <p>{tr("請先比對核准人數及各項統計。只處理符合條件的原單，逐人記錄同工核對。保留本人原始聲明，不會訂票。")}</p>
        <Button isDisabled={!!reviewDelay} onPress={()=>run(plan)}>{tr("確認協助核對 {0} 人", Math.min(plan.targets.length,10))}</Button>
      </>}
      <Button variant="secondary" onPress={()=>show(undefined)}>{tr("取消")}</Button>
    </>}
    {message&&<p role="status">{tr(message)}</p>}
    {reviewDelay>0&&<p role="status">{tr("核對護照")} · {tr('查詢次數較多，請{0} 秒後再試。',String(reviewDelay))}</p>}
    {busy&&<Button variant="secondary" onPress={()=>active.current?.abort()}>{tr("停止後續核對")}</Button>}
  </details>
}
