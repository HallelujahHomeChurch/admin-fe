import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import type { AnnualEvent } from './annual-deadlines'
import { lastSecond } from './registration-time'
import { registrationFailureStatus, registrationId } from './registration-receipts'
import type { WindowProps } from './RegistrationWindows'
import { useSettingsRequest } from './settings-busy'
import { useDeskAccess } from './useOfficeAccess'

type Filter = 'active'|'used'|'inactive'
type Candidate = {
  accountId:string; name:string; revision?:string; until?:string
  state:'active'|'eligible'|'expired'|'revoked'|'used'|'registered'
  entryId?:string; registrationState?:string
}
type Action = {action:'lateList';filter:Filter;page:number} | {action:'lateSearch';email:string}
  | {action:'lateOpen';accountId:string;revision?:string;email:string;until:string}
  | {action:'lateExtend';accountId:string;revision:string;until:string}
  | {action:'lateRevoke';accountId:string;revision:string}
type Scope = {eventId:string;eventVersion:string;authorityId:string;assignmentId?:string}
// 1.1.101 forwards agent bodies unchanged to the same staff endpoint.
// Remove the compatibility call once the minimum SDK includes lateRegistration.
type Api = WindowProps['api'] & {
  lateRegistration?(body:Scope & Action,signal:AbortSignal):Promise<{lateRows:Candidate[];more?:boolean}>
}
type Props = {jump?:(code:string)=>void;api:Api;event:AnnualEvent & {canManageLateRegistration?:unknown};discard:(hidden:boolean)=>void}

export function LateRegistration({api,event,discard,jump}:Props) {
  const tr=useStaffCopy()
  const {eventId,eventVersion,assignmentId,authorityId}=event
  const [open,setOpen]=useState(false)
  const [filter,setFilter]=useState<Filter>('active')
  const [page,setPage]=useState(1)
  const [more,setMore]=useState(false)
  const [rows,setRows]=useState<Candidate[]>([])
  const [mode,setMode]=useState<'list'|'search'|'extend'|'revoke'>('list')
  const [member,select]=useState<Candidate>()
  const [email,setEmail]=useState('')
  const [date,setDate]=useState('')
  const [time,setTime]=useState('')
  const [message,notify]=useState('')
  const [error,fail]=useState('')
  const [busy,working]=useState(false)
  const pending=useRef<AbortController|null>(null)
  const heading=useRef<HTMLHeadingElement>(null)
  useSettingsRequest(busy)
  useEffect(()=>{
    if(!open||busy)return
    // The drawer releases its inert state after the request finishes.
    const frame=requestAnimationFrame(()=>{
      if(document.activeElement===document.body&&!document.hidden)heading.current?.focus()
    })
    return ()=>cancelAnimationFrame(frame)
  },[open,busy,mode,rows,member,error])
  useEffect(()=>()=>pending.current?.abort(),[])
  function edit(next:typeof mode,target?:Candidate) {
    setMode(next);select(target);setEmail('');setDate('');setTime('');fail('');notify('')
  }
  function close(){
    pending.current?.abort();pending.current=null;working(false);setOpen(false);setRows([]);edit('list')
  }
  useDeskAccess(api,open?event:undefined,hidden=>{close();discard(hidden)},true)
  const send=api.lateRegistration ?? (api.agent as unknown as (body:Scope & Action,signal:AbortSignal)=>Promise<unknown>)
  if (event.canManageLateRegistration!==true || !event.boundAnnualOffice || !authorityId ||
      !(event.globalAdmin || event.eventAdmin && assignmentId) || typeof send!=='function') return null
  const scope={eventId,eventVersion,authorityId,...(assignmentId?{assignmentId}:{})}
  const filters={active:tr('開放中'),used:tr('已使用'),inactive:tr('已到期或已撤回')}
  const labels={active:filters.active,used:filters.used,expired:tr('已到期'),revoked:tr('已撤回'),registered:tr('已有報名紀錄'),eligible:tr('尚未報名')}
  function list(next:Filter='active',number=1):Action{return {action:'lateList',filter:next,page:number}}
  async function run(command:Action){
    if(pending.current||document.hidden)return
    const controller=new AbortController()
    pending.current=controller
    const signal=controller.signal
    working(true);setOpen(true);fail('');notify('')
    const write=command.action!=='lateList'&&command.action!=='lateSearch'
    try{
      const call=async(action:Action)=>{
        const result=await send({...scope,...action},signal)
        signal.throwIfAborted()
        if(!result||typeof result!=='object'||!('lateRows' in result)||!Array.isArray(result.lateRows)||
          ('more' in result&&typeof result.more!=='boolean')||
          !result.lateRows.every((x:Candidate)=>x&&registrationId(x.accountId)&&typeof x.name==='string'&&Object.hasOwn(labels,x.state)&&
          (x.state==='eligible'||x.state==='registered'||registrationId(x.revision)&&Number.isFinite(Date.parse(x.until??'')))))throw Error()
        return {lateRows:result.lateRows as Candidate[],more:'more' in result&&result.more===true}
      }
      let data=await call(command)
      const item=data.lateRows[0]
      if(command.action==='lateSearch'){
        if(data.lateRows.length!==1)throw Error()
        select(item)
        return
      }
      if(command.action!=='lateList'){
        if(data.lateRows.length!==1||item.accountId!==command.accountId||item.state!==(command.action==='lateRevoke'?'revoked':'active')||
          item.revision===command.revision||('until' in command&&Date.parse(item.until!)!==Date.parse(command.until)))throw Error()
        data=await call(list())
      }
      edit('list');setRows(data.lateRows);setMore(data.more===true)
      setFilter(command.action==='lateList'?command.filter:'active');setPage(command.action==='lateList'?command.page:1)
      if(write)notify(identify(item)+' · '+(command.action==='lateRevoke'?tr('已撤回補報名。'):command.action==='lateExtend'?tr('已延長補報名期限。'):tr('已開放，請通知會員登入原報名頁。')))
    }catch(reason){
      if(signal.aborted)return
      const status=registrationFailureStatus(reason)
      setRows([]);select(undefined);setMore(false)
      if(command.action==='lateSearch'&&status===403){fail(tr('找不到可補報名的會員，請核對帳號與權限。'));return}
      edit('list')
      fail(status===409?tr('資料已更新，請重新查詢後再操作。'):write?tr('無法確認結果，請先重新查詢清單。'):tr('無法讀取補報名清單，請重新查詢。'))
    }finally{if(!signal.aborted){pending.current=null;working(false)}}
  }
  const boundary=date?Date.parse(date+'T'+(time||'00:00')+':00+08:00')+(time?0:86400000):NaN
  const valid=boundary>Date.now()&&boundary<=Date.parse(event.endsAt)&&(mode!=='extend'||boundary>Date.parse(member?.until??''))
  const identify=(x:Candidate)=>x.name||tr('會員編號末六碼 {0}',x.accountId.slice(-6))
  function save(){
    if(!member)return
    const {accountId,revision}=member
    if(mode==='revoke'&&revision)return run({action:'lateRevoke',accountId,revision})
    if(!valid)return
    const until=new Date(boundary).toISOString()
    if(mode==='extend'&&revision)return run({action:'lateExtend',accountId,revision,until})
    if(mode==='search')return run({action:'lateOpen',accountId,email:email.trim(),until,...(revision?{revision}:{})})
  }
  const original=(x:Candidate)=>jump&&x.entryId&&registrationId(x.entryId)&&
    <Button variant="secondary" isDisabled={busy} onPress={()=>jump(x.entryId!.slice(0,8).toUpperCase()+'-01')}>{tr('在名單查看主報名人')}</Button>
  const actions=(x:Candidate)=><div className="toolbar-actions">
    <Button variant="secondary" isDisabled={busy} onPress={()=>edit('extend',x)}>{tr('延長')}</Button>
    <Button variant="secondary" isDisabled={busy} onPress={()=>edit('revoke',x)}>{tr('撤回')}</Button>
  </div>
  return <div className="sentry-block annual-late-registration" data-sentry-block="">
    <Button variant="secondary" isDisabled={busy} onPress={()=>open?close():run(list())}>{open?tr('收起補報名'):tr('指定會員補報名')}</Button>
    {open&&<section className="annual-edit-deadline" aria-busy={busy} aria-label={tr('指定會員補報名')}>
      <h4 ref={heading} tabIndex={-1}>{event.title} · {tr('指定會員補報名')}</h4>
      <p>{tr('可依一般規則攜帶家屬。其他期限不變，不保留名額。')}</p>
      {error&&<p role="alert">{error}</p>}
      {message&&<p role="status">{message}</p>}
      {mode==='list'?<>
        <div className="toolbar-actions">
          <Button isDisabled={busy} onPress={()=>edit('search')}>{tr('開放補報名')}</Button>
          {(Object.keys(filters) as Filter[]).map(key=><Button key={key} variant="secondary" aria-pressed={key===filter}
            isDisabled={busy} onPress={()=>run(list(key))}>{filters[key]}</Button>)}
        </div>
        {error&&<Button isDisabled={busy} onPress={()=>run(list(filter))}>{tr('重新查詢')}</Button>}
        {!error&&!busy&&!rows.length&&<p>{tr('此狀態目前沒有紀錄。')}</p>}
        {rows.map(x=><div className="deadline-review" key={x.accountId}>
          <strong>{identify(x)}</strong>
          <span>{labels[x.state]} · {lastSecond(x.until!,tr.locale)}</span>
          {x.state==='used'&&<span>{x.registrationState==='pending'?tr('待審核'):x.registrationState==='confirmed'?tr('已報名'):tr('請查閱原報名紀錄')}</span>}
          {x.state==='used'&&original(x)}
          {x.state==='active'&&actions(x)}
          {(x.state==='revoked'||x.state==='expired')&&<Button isDisabled={busy} onPress={()=>edit('search')}>{tr('重新查找會員')}</Button>}
        </div>)}
        {(page>1||more)&&<div className="toolbar-actions">
          <Button isDisabled={busy||page===1} onPress={()=>run(list(filter,page-1))}>{tr('上一頁')}</Button>
          <Button isDisabled={busy||!more} onPress={()=>run(list(filter,page+1))}>{tr('下一頁')}</Button>
        </div>}
      </>:<>
        {mode==='search'&&!member&&<div className="toolbar-actions">
          <label className="operations-field">{tr('會員電子郵件')}<input type="email" autoComplete="off" disabled={busy} value={email}
            onChange={e=>{setEmail(e.target.value);select(undefined);setDate('');setTime('');fail('')}}/></label>
          <Button isDisabled={busy||!email.trim().includes('@')} onPress={()=>run({action:'lateSearch',email:email.trim()})}>{tr('查找會員')}</Button>
        </div>}
        {member&&<>
          <strong>{identify(member)}</strong>
          {mode==='search'&&<p>{email.trim().slice(0,1)}***@{email.trim().split('@').pop()}</p>}
          <p>{labels[member.state]} {member.until&&lastSecond(member.until,tr.locale)}</p>
          {(member.state==='registered'||member.state==='used')&&original(member)}
          {mode==='search'&&member.state==='active'?actions(member):member.state!=='registered'&&member.state!=='used'&&<>
            {mode==='revoke'?<p>{tr('尚未送出的報名將無法送出，已成立的報名不受影響。')}</p>:<>
              {Date.parse(event.supplementUntil??event.closesAt)<=Date.now()&&<p>{tr('代訂護照補件已截止，報名時須備齊。')}</p>}
              {event.passportUntil&&Date.parse(event.passportUntil)<=Date.now()&&<p>{tr('海外及特殊狀況護照補件已截止，報名時須備齊。')}</p>}
              {(event.stayLocked||Date.parse(event.stayChangeUntil??'')<=Date.now())&&<p>{tr('已停止選擇同房，由辦公室安排。')}</p>}
              <label className="operations-field">{tr('最後可報名日')}<input type="date" disabled={busy} value={date} onChange={e=>setDate(e.target.value)}/></label>
              <label className="operations-field">{tr('指定停止時間（台灣時間，留空可報名至當日結束）')}<input type="time" disabled={busy} value={time} onChange={e=>setTime(e.target.value)}/></label>
              {date&&<p role="status">{valid?tr('可報名至 {0}',lastSecond(new Date(boundary).toISOString(),tr.locale)):tr('請選擇比目前期限及現在更晚，且不超過場次結束的時間。')}</p>}
              {mode==='extend'&&<p>{tr('會員需重新確認表單與同意。')}</p>}
            </>}
            <Button isDisabled={busy||mode!=='revoke'&&!valid} onPress={save}>{mode==='revoke'?tr('確認撤回'):mode==='extend'?tr('確認延長'):tr('確認開放')}</Button>
          </>}
        </>}
        <Button variant="secondary" isDisabled={busy} onPress={()=>run(list(filter))}>{tr('返回清單')}</Button>
      </>}
    </section>}
  </div>
}
