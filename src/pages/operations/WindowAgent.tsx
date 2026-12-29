import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import type { AgentCommand, OfficeAuthority, RegistrationPerson } from '@hallelujahhomechurch/operations-client'
import { registrationId } from './registration-receipts'
import type { WindowProps } from './RegistrationWindows'

export function WindowAgent({api,scope,person,canReturn,name,done,failed,signal,until,onBusy}:{
  onBusy?:(busy:boolean)=>void
  api:WindowProps['api'];scope:OfficeAuthority & {eventId:string;eventVersion:string;entryId:string}
  person:RegistrationPerson;canReturn:boolean;name:string;done:()=>void;failed:(s:string)=>void;signal:AbortSignal;until:string
}) {
  const tr = useStaffCopy()

  const [action,choose]=useState<AgentCommand['action']>()
  const [keyword,search]=useState('')
  const [results,show]=useState<{name:string;accountId:string}[]>()
  const [accountId,select]=useState('')
  const [consent,approve]=useState(false)
  const [reason,describe]=useState('')
  const [deadline,setDeadline]=useState('')
  const [busy,working]=useState(false)
  const labels=onBusy?{transfer:'變更代填人',revoke:'取消代填權限',return:'退回資料請本人修改',reopen:'重開補件期限'}:
    {transfer:'移交代辦',revoke:'撤回代辦權',return:'退回補正',reopen:'重開補件'}
  const {revision,subjectId}=person
  const {eventId,eventVersion,entryId:_entryId,...binding}=scope
  if(!registrationId(revision)||!registrationId(subjectId)||!binding.authorityId)return null
  async function submit(find=false){
    if(!action||!revision||busy||signal.aborted)return
    working(true);onBusy?.(true)
    try {
      if(document.hidden||Date.parse(until)<=Date.now())throw Error()
      if(find){
        const result=await api.searchAgents({eventId,eventVersion,...binding,action:'search',keyword:keyword.trim()},signal)
        signal.throwIfAborted()
        if(!result.rows.every(p=>registrationId(p.accountId)&&!!p.name))throw Error()
        show(result.rows);return
      }
      const command:AgentCommand={...scope,revision,subjectId,...(action==='transfer'
        ?{action,accountId,consent:true as const}
        :action==='reopen'?{action,reason:reason.trim(),supplementUntil:new Date(deadline+':00+08:00').toISOString()}:{action})}
      if(action==='transfer'&&(!consent||!registrationId(accountId)))return
      const result=await api.agent(command,signal)
      signal.throwIfAborted()
      if(!registrationId(result.revision))throw Error()
      done()
    }catch{if(!signal.aborted)failed('未能確認操作結果。請重新查詢這位參加者，核對最新狀態。')}
    finally{if(!signal.aborted){working(false);onBusy?.(false)}}
  }
  return <>
    {person.contactPending&&<p>{tr("待確認聯絡方式，請接手人確認。原聯絡資料已停用。")}</p>}
    {person.returned&&<p>{tr("已退件待補正 {0}", person.supplementUntil && '· ' + new Date(person.supplementUntil).toLocaleString(tr.locale,{timeZone:'Asia/Taipei'}))}</p>}
    {!action?<div className="toolbar-actions">
      {(person.position??1)>1 && <>
        <Button variant="secondary" onPress={()=>choose('transfer')}>{tr(labels.transfer)}</Button>
        <Button variant="secondary" onPress={()=>choose('revoke')}>{tr(labels.revoke)}</Button></>}
      {canReturn && (person.returned?<Button onPress={()=>choose('reopen')}>{tr(labels.reopen)}</Button>:<Button variant="secondary" onPress={()=>choose('return')}>{tr(labels.return)}</Button>)}
    </div>:<fieldset className="annual-agent-panel" disabled={busy}>
      <legend>{name} · {tr(labels[action])}</legend>
      {action==='transfer'&&<>
        <div className="annual-agent-search"><label>{tr("接手會員姓名")}<input autoComplete="off" value={keyword} onChange={e=>{search(e.target.value);show(undefined);select('');approve(false)}}/></label>
        <Button isDisabled={busy||keyword.trim().length<2} onPress={()=>submit(true)}>{tr("搜尋接手人")}</Button></div>
        {results?.length===0&&<p>{tr("找不到符合的會員。")}</p>}
        {results?.map(row=><label className="annual-check-label" key={row.accountId}><input type="radio" checked={row.accountId===accountId} onChange={()=>{select(row.accountId);approve(false)}}/>{row.name} · {row.accountId.slice(-8)}</label>)}
        <label className="annual-check-label"><input type="checkbox" checked={consent} disabled={!accountId} onChange={e=>approve(e.target.checked)}/>{tr("已核實本人或監護人同意，並確認接手帳號")}</label>
        <p>{tr("僅移交這位家屬的本場代辦權，不變更照顧者、訂票委託或會員家庭。")}</p>
      </>}
      {action==='reopen'&&<>
        <label>{tr("重開原因")}<input maxLength={240} value={reason} onChange={e=>describe(e.target.value)}/></label>
        <label>{tr("新期限（台灣時間）")}<input type="datetime-local" value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
      </>}
      {action==='revoke'&&<p>{tr("原代辦人將立即失去這位家屬的本場代辦權。")}</p>}
      <div className="annual-member-actions">
      <Button variant="secondary" onPress={()=>{choose(undefined);approve(false);select('');show(undefined);search('')}}>{tr("取消")}</Button>
      <Button isDisabled={busy||(action==='transfer'&&!consent)||(action==='reopen'&&(!reason.trim()||!deadline))} onPress={()=>submit()}>{tr("確認{0}", tr(labels[action]))}</Button>
      </div>
    </fieldset>}
  </>
}
