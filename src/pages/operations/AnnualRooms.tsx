import {uniqueAnnualNames} from './annual-names'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useState,useEffect,useRef } from 'react'
import { SearchInput, Button } from '@hallelujahhomechurch/ui'
import type { WindowProps } from './RegistrationWindows'
import type { AnnualEvent } from './EditDeadline'
import { registrationId } from './registration-receipts'
import type { OfficeTable } from './office-rows'
import type { AnnualRoom as Room, AnnualRoomPlan as Plan } from '@hallelujahhomechurch/operations-client'
import { groupLabels } from './annual-stay'
import './annual-rooms.css'

type Occupant=Plan['people'][number]
const reasons:Record<string,string>={
  care:'照顧安排待確認',change:'調整待審',cancellation:'取消待審',group:'同組有人待確認',
  locked:'已鎖房',ineligible:'請其他同工確認資格',capacity:'床位不足',unconfigured:'當晚尚無房間。',vacancy:'保留空位',
}
const roles:Record<string,string>={self:'等本人處理',host:'等邀請人完成報名',system:'已收到，系統核對中',office:'等辦公室確認'}
function carePending(p:Occupant){return p.careReview===true||p.reason==='care'}
function validSource(p:Occupant,known:boolean){
  if(typeof p.code!=='string'||!p.code.trim()||p.code.trim()!==p.code||
    !('source' in p)||p.careReview!==undefined&&typeof p.careReview!=='boolean'||
    p.reason!==undefined&&(typeof p.reason!=='string'||!Object.hasOwn(reasons,p.reason))||
    p.actor!==undefined&&(typeof p.actor!=='string'||!Object.hasOwn(roles,p.actor))||
    p.blocksLock!==undefined&&typeof p.blocksLock!=='boolean')return false
  if(p.vacancy)return p.source==='vacancy'&&!p.eligible&&!p.draftRoom
  return p.source===(known?'member':'overseas')
}
type Command={action:'rooms'} | ({action:'roomAdd'} & Room) |
 {action:'roomPublish'|'roomDraft';codes:string[];name:string;requiresAccessible:boolean}

type RoomProps={event:AnnualEvent;api:WindowProps['api'];table:OfficeTable;reload:()=>void;onBusy?:(value:boolean)=>void}
export function AnnualRooms(props:RoomProps){
  const {eventId,eventVersion,authorityId,assignmentId}=props.event
  return <NightlyRooms key={[eventId,eventVersion,authorityId,assignmentId,props.event.canViewOverseas===true].join('/')} {...props}/>
}
function NightlyRooms({event,api,table,reload,onBusy}:RoomProps) {
  const tr = useStaffCopy()

  const [night,date]=useState('')
  const [plan,load]=useState<Plan>()
  const [group,choose]=useState('')
  const [name,pick]=useState('')
  const [accessible,requireAccess]=useState(false)
  const [busy,working]=useState(false)
  const [error,fail]=useState('')
  const [saved,receipt]=useState('')
  const result=useRef<HTMLParagraphElement>(null)
  useEffect(()=>{if(saved&&!busy&&!document.hidden)result.current?.focus()},[saved,busy])
  const [confirm,ask]=useState(false)
  const [term,search]=useState('')
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  const enabled=!!event.roomsEnabled&&!!event.authorityId&&table.eventId===event.eventId&&table.eventVersion===event.eventVersion
  const byCode=new Map(table.rows.map(([code,name])=>[code,table.participantRefs?.[code]?name:'']))
  const labels=groupLabels(Object.values(table.stays??{}))
  const unique=uniqueAnnualNames(byCode.values())
  const personLabel=(code:string)=>[byCode.get(code)??tr('海外'),code].filter(Boolean).join(' · ')
  // The server's nightly group may be a party or a single participant.
  // Never merge missing roommate IDs, or display internal party references.
  const members=new Map<string,string[]>()
  const blockedGroups=new Set<string>()
  const careGroups=new Set<string>()
  const placedGroups=new Set<string>()
  for(const p of plan?.people??[]) {
    if(p.vacancy)continue
    if(!members.has(p.groupId))members.set(p.groupId,[])
    members.get(p.groupId)!.push(p.code)
    if(!p.eligible)blockedGroups.add(p.groupId)
    if(carePending(p))careGroups.add(p.groupId)
    if(p.room||p.draftRoom)placedGroups.add(p.groupId)
  }
  const placed = new Map<string,number>()
  for(const p of plan?.people??[])if(!p.vacancy&&p.room)placed.set(p.groupId,(placed.get(p.groupId)??0)+1)
  function reason(p:Occupant) {
    if (p.vacancy) return tr('保留空位')
    if (carePending(p)) return tr('照顧安排待確認')
    if (typeof p.reason==='string')return [tr(reasons[p.reason]),
      typeof p.actor==='string'&&tr(roles[p.actor])].filter(Boolean).join(' · ')
    if (!p.eligible) return tr('請其他同工確認資格')
    if (blockedGroups.has(p.groupId)||careGroups.has(p.groupId)) return tr('同組有人待確認')
    return plan?.locked ? tr('已鎖房') : tr('可安排')
  }
  const visible=plan?.people.filter(p=>
    [p.vacancy?undefined:byCode.get(p.code),p.code,p.room,p.draftRoom,labels.get(p.groupId),registrationId(p.groupId)?p.groupId:undefined]
      .some(v=>v?.toLowerCase().includes(term.trim().toLowerCase())))??[]
  const firstMatch=new Map<string,string>()
  const matchesByGroup=new Map<string,number>()
  for(const p of visible)if(!p.vacancy){
    if(!firstMatch.has(p.groupId))firstMatch.set(p.groupId,p.code)
    matchesByGroup.set(p.groupId,(matchesByGroup.get(p.groupId)??0)+1)
  }
  function selectGroup(id:string) {
    choose(id);ask(false);pick('');requireAccess(false)
  }
  function validate(next:Plan) {
    if(!registrationId(next.revision)||next.night!==night||typeof next.locked!=='boolean'||
      !Array.isArray(next.rooms)||new Set(next.rooms.map(r=>r.name)).size!==next.rooms.length||
      next.rooms.some(r=>typeof r.name!=='string'||!r.name.trim()||!Number.isSafeInteger(r.capacity)||r.capacity<1||typeof r.accessible!=='boolean')||
      !Array.isArray(next.people)||new Set(next.people.map(p=>p.code)).size!==next.people.length||
      next.people.some(p=>typeof p.groupId!=='string'||!p.groupId.trim()||typeof p.eligible!=='boolean'||typeof p.vacancy!=='boolean'||(p.source==='overseas'&&event.canViewOverseas!==true)||!validSource(p,byCode.has(p.code))))throw Error()
    const names=new Set(next.rooms.map(r=>r.name))
    for(const p of next.people)if((p.room&&!names.has(p.room))||(p.draftRoom&&!names.has(p.draftRoom)))throw Error()
  }
  async function send(command:Command) {
    if(document.hidden||active.current||busy||!enabled||!night||!event.authorityId||!(Date.parse(table.until)>Date.now()))return
    if(command.action!=='rooms'&&(!plan||plan.locked||plan.night!==night))return
    if(command.action==='roomAdd'&&(!command.name||plan?.rooms.some(r=>r.name===command.name))){
      fail(tr('請輸入當晚尚未使用的房號。'));return
    }
    if(command.action==='roomPublish'||command.action==='roomDraft'){
      if(blocked||!codes.length||!command.codes.length||command.codes.length!==codes.length||
        command.codes.some((code,i)=>code!==codes[i]))return
      if(command.action==='roomDraft'&&!command.name){if(!selected.some(p=>p.draftRoom))return}
      else if(!canSave||name!==command.name||command.action==='roomPublish'&&!confirm)return
    }
    const controller=new AbortController()
    active.current=controller
    working(true);onBusy?.(true);fail('');ask(false);receipt('')
    try {
      const scope={eventId:event.eventId,eventVersion:event.eventVersion,authorityId:event.authorityId,assignmentId:event.assignmentId,night}
      if(command.action!=='rooms'&&!plan)throw Error()
      let next=await api.rooms(command.action==='rooms'?{...scope,...command}:{...scope,...command,revision:plan!.revision},controller.signal)
      if(controller.signal.aborted||document.hidden)return
      if(!(Date.parse(table.until)>Date.now()))throw Error()
      validate(next)
      if(command.action==='roomAdd'&&!next.rooms.some(r=>r.name===command.name&&r.capacity===command.capacity&&r.accessible===command.accessible&&r.lowFloor===command.lowFloor&&r.nearElevator===command.nearElevator))throw Error()
      if(command.action!=='rooms'&&next.revision===plan?.revision)throw Error()
      if(command.action==='roomPublish'||command.action==='roomDraft'){
        const updated=new Map(next.people.map(p=>[p.code,p]))
        if(command.codes.some(code=>{
          const person=updated.get(code)
          return !person || person.vacancy || (command.action==='roomPublish' ? person.room!==command.name || !!person.draftRoom : (person.draftRoom??'')!==command.name)
        }))throw Error()
      }
      if(command.action==='roomPublish'){
        // The command receipt is final. Refresh only the night here and
        // refresh the full roster once when the operator leaves the room desk.
        receipt([tr('已儲存'),tr('正式配房'),night,command.name,command.codes.map(personLabel).join('、')].join(' · '))
        search('')
        next=await api.rooms({...scope,action:'rooms'},controller.signal)
        if(controller.signal.aborted||document.hidden)return
        if(!(Date.parse(table.until)>Date.now()))throw Error()
        validate(next)
        const fresh=new Map(next.people.map(p=>[p.code,p]))
        if (next.revision===plan?.revision || command.codes.some(code=>{
          const occupant=fresh.get(code)
          return occupant?.room!==command.name || !!occupant?.draftRoom || occupant.vacancy
        })) throw Error()
      }
      if(command.action==='roomDraft')receipt([night,tr(command.name?'已儲存暫配':'已清除暫配'),command.name,codes.map(personLabel).join('、')].filter(Boolean).join(' · '))
      if(command.action==='roomAdd')receipt([night,tr('已新增房間'),command.name].join(' · '))
      load(next);selectGroup('')
    }catch{
      if(!controller.signal.aborted){
        load(undefined);selectGroup('');fail(tr("無法確認最新房況，請重新查詢並核對名單。"))
      }
    }finally{
      active.current=null
      if(!controller.signal.aborted){
        if(command.action==='roomPublish')reload()
        working(false);onBusy?.(false)
      }
    }
  }
  const selected=plan?.people.filter(p=>p.groupId===group&&!p.vacancy)??[]
  const blocked=selected.some(p=>!p.eligible)
  const careBlocked=careGroups.has(group)
  const codes=selected.map(p=>p.code)
  // Count a person once per occupied room, even if the draft matches the final bed.
  const beds=new Map<string,Occupant[]>()
  for(const person of plan?.people??[]){
    for(const room of new Set([person.room,person.draftRoom])){
      if(!room)continue
      if(!beds.has(room))beds.set(room,[])
      beds.get(room)!.push(person)
    }
  }
  const rooms=plan?.rooms.map(r=>{
    const occupants=beds.get(r.name)??[]
    const free=Math.max(0,r.capacity-occupants.filter(p=>p.vacancy||p.groupId!==group).length)
    return {...r,occupants,free,ok:free>=codes.length&&(!accessible||r.accessible)}
  }).sort((a,b)=>Number(b.ok)-Number(a.ok)||Number(b.lowFloor)+Number(b.nearElevator)-Number(a.lowFloor)-Number(a.nearElevator))??[]
  const nextGroup=plan&&!plan.locked&&[...members.keys()].find(id=>
    !blockedGroups.has(id)&&!careGroups.has(id)&&!placedGroups.has(id))
  const canSave=!!plan&&!plan.locked&&!blocked&&!careBlocked&&codes.length>0&&rooms.some(r=>r.name===name&&r.ok)
  if(!enabled)return null
  return <fieldset disabled={busy} className="annual-plan">
    <div className="room-lookup"><label>{tr("住宿日期（每晚分開安排）")}<input type="date" value={night} onChange={e=>{date(e.target.value);load(undefined);selectGroup('');search('');fail('');receipt('')}}/></label>
    <Button isDisabled={!night||busy} onPress={()=>send({action:'rooms'})}>{tr("查詢房況")}</Button></div>

    {busy&&<p role="status">{tr('正在核對當晚房況…')}</p>}
    {saved&&<p ref={result} tabIndex={-1} role="status">{saved}</p>}
    {error&&<p role="alert">{error} {!plan&&tr('請使用「查詢房況」，確認前不要重送。')}</p>}
    {!plan&&!busy&&!error&&<p>{tr('同房意願不代表已配房。請選日期，逐晚查詢正式房號及暫配。')}</p>}
    {plan&&<>
      <div className="room-stats"><p>{tr("{0} · {1} 間 · 保留空位 {2} 位", plan.locked ? tr("已鎖房") : tr("可調整"), plan.rooms.length, plan.people.filter(p=>p.vacancy&&p.room).length)}</p>
      <p>{tr('當晚正式配房 {0} 人，暫配 {1} 人。',plan.people.filter(p=>!p.vacancy&&p.room).length,plan.people.filter(p=>!p.vacancy&&p.draftRoom).length)}</p></div>
      {plan.people.some(p=>p.blocksLock===true)&&<p role="status">{tr('鎖房前需處理 {0} 人',plan.people.filter(p=>p.blocksLock===true).length)}</p>}
      {plan.locked&&<p>{tr('如需調整，請全域管理員先核對保留床位再解除同房鎖定。')}</p>}
      {!plan.locked&&<details key={plan.revision}><summary>{tr("新增房間")}</summary>
        <form onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget)
          void send({action:'roomAdd',name:String(v.get('room')).trim(),capacity:Number(v.get('capacity')),accessible:v.has('access'),nearElevator:v.has('near'),lowFloor:v.has('low')})}}>
          <label>{tr("房號")}<input required maxLength={24} name="room"/></label>
          <label>{tr("床位")}<input type="number" min={1} max={200} required name="capacity"/></label>
          <label><input type="checkbox" name="access"/> {tr("無障礙")}</label>
          <label><input type="checkbox" name="near"/> {tr("近電梯")}</label>
          <label><input type="checkbox" name="low"/> {tr("低樓層")}</label>
          <button className="annual-action" type="submit">{tr("儲存房間")}</button>
        </form></details>}
      <div className="night-workspace"><div>
      {saved&&!group&&!term&&nextGroup&&<Button variant="secondary" onPress={()=>selectGroup(nextGroup)}>
        {tr('待配房')} · {members.get(nextGroup)?.map(personLabel).join('、')}
      </Button>}
      <SearchInput label={tr("搜尋姓名、編號、房號或組別")} clearLabel={tr("清除搜尋")} value={term}
        onChange={value=>{search(value);selectGroup('')}}/>
      <div className="annual-night-list">
        {!visible.length&&<p role="status">{tr('目前沒有符合的人員。')}</p>}
        {visible.map(p=><div key={p.code} data-selected={!p.vacancy&&p.groupId===group}>
          <strong>{p.vacancy?tr('保留空位'):unique(byCode.get(p.code)??'')?<>{byCode.get(p.code)}<span className="annual-secondary-code"> · {p.code}</span></>:personLabel(p.code)}</strong>
          {!p.vacancy&&labels.has(p.groupId)&&<span>{tr('同房組')} {labels.get(p.groupId)} · {tr('整組 {0} 人，當晚實配 {1} 人',members.get(p.groupId)?.length??0,placed.get(p.groupId)??0)} · {tr('符合 {0} 人',matchesByGroup.get(p.groupId)??0)}</span>}
          <p>{tr('正式')} {p.room||'—'} · {tr('暫配')} {p.draftRoom||'—'} · {reason(p)}</p>
          {!plan.locked&&!p.vacancy&&firstMatch.get(p.groupId)===p.code&&<button type="button" aria-pressed={p.groupId===group} aria-label={tr('選取同住組')+' · '+personLabel(p.code)} onClick={()=>selectGroup(p.groupId)}>{tr('選取整組')} · {members.get(p.groupId)?.length}</button>}
        </div>)}
      </div>
      {!plan.locked&&<>
        <label>{tr("同住人員")}<select value={members.get(group)?.[0]??''} onChange={e=>selectGroup(plan.people.find(p=>p.code===e.target.value)?.groupId??'')}>
          <option value="">{tr("選擇同住組")}</option>
          {[...new Set(visible.filter(p=>!p.vacancy).map(p=>p.groupId))].map(id=>
            <option key={id} value={members.get(id)![0]}>{labels.has(id)?labels.get(id)+' · ':''}{members.get(id)!.map(personLabel).join('、')}</option>)}
        </select></label>
        {selected.map(p=><p key={p.code}>{personLabel(p.code)} · {reason(p)} {byCode.get(p.code)&&table.needs?.[p.code]} · {tr('正式')} {p.room||'—'} · {tr('暫配')} {p.draftRoom||'—'}</p>)}
        {blocked&&<p role="status">{tr("組內有成員待審或無權安排，請先核對整組資格。")}</p>}
        {careBlocked&&<p role="status">{tr('請先確認照顧安排，再安排房間。')}</p>}
      </>}
      </div><div>
        <strong>{night} · {tr('當晚房間')}</strong>
        {!plan.locked&&!blocked&&!careBlocked&&codes.length>0&&<label><input type="checkbox" checked={accessible} onChange={e=>{requireAccess(e.target.checked);pick('');ask(false)}}/> {tr("需要無障礙房")}</label>}
        <p>{tr('正式、暫配及保留空位均占床。可用床位不扣除已選組員。')}</p>
        <div className="night-inventory">
          {!rooms.length&&<p>{tr('當晚尚無房間。')}</p>}
          {rooms.map(r=><div key={r.name} data-selected={name===r.name}>
            <strong>{r.name} · {tr('可用')} {r.free} {tr('床')} / {r.capacity}</strong>
            <span>{[r.accessible&&tr('無障礙'),r.lowFloor&&tr('低樓層'),r.nearElevator&&tr('近電梯')].filter(Boolean).join(' · ')}</span>
            <p>{r.occupants.map(p=>p.vacancy?tr('保留空位'):unique(byCode.get(p.code)??'')?<>{byCode.get(p.code)}<span className="annual-secondary-code"> · {p.code}</span></>:personLabel(p.code)+'（'+tr(p.room===r.name?'正式':'暫配')+'）').join('、')||tr('空房')}</p>
            {!plan.locked&&!blocked&&!careBlocked&&codes.length>0&&(r.ok?<button type="button" aria-pressed={name===r.name} onClick={()=>{pick(r.name);ask(false)}}>{tr('選擇房間')} {r.name}</button>:<span>{tr(accessible&&!r.accessible?'不符無障礙需求':'床位不足')}</span>)}
          </div>)}
        </div>
        {!plan.locked&&!blocked&&!careBlocked&&codes.length>0&&<>
          <label>{tr("房間（共")} {codes.length} {tr("人）")}<select value={name} onChange={e=>{pick(e.target.value);ask(false)}}>
            <option value="">{tr("選擇房間")}</option>{rooms.map(r=><option key={r.name} disabled={!r.ok} value={r.name}>{tr("{0} · 可用 {1} 床 {2} {3} {4}", r.name, r.free, r.accessible && tr("無障礙"), r.lowFloor && tr("低樓層"), r.nearElevator && tr("近電梯"))}</option>)}
          </select></label>
        </>}
      </div></div>
      {!plan.locked&&!blocked&&codes.length>0&&<footer className="night-actions">
          <strong>{night} · {tr('{0} 人',codes.length)} {name&&`→ ${name}`}</strong>
          {confirm&&canSave?<><p>{tr("{0} 將 {1} 安排至 {2}。後續相關異動可能需要人工審核。", night, codes.map(personLabel).join('、'), name)}</p>
            <Button variant="secondary" onPress={()=>ask(false)}>{tr("取消")}</Button>
            <Button onPress={()=>send({action:'roomPublish',codes,name,requiresAccessible:accessible})}>{tr("確認正式配房")}</Button></>:<>
            <Button variant="secondary" isDisabled={!canSave} onPress={()=>send({action:'roomDraft',codes,name,requiresAccessible:accessible})}>{tr("儲存暫配")}</Button>
            {selected.some(p=>p.draftRoom)&&<Button variant="ghost" onPress={()=>send({action:'roomDraft',codes,name:'',requiresAccessible:false})}>{tr("清除暫配")}</Button>}
            <Button isDisabled={!canSave} onPress={()=>ask(true)}>{tr("正式配房")}</Button></>}
      </footer>}
    </>}
  </fieldset>
}
