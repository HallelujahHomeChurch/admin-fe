import { useStaffCopy } from '../../preferences/staff-copy'
import { useState,useEffect,useRef } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { WindowProps } from './RegistrationWindows'
import type { AnnualEvent } from './EditDeadline'
import { registrationId } from './registration-receipts'
import type { OfficeTable } from './office-rows'
import type { AnnualRoom as Room, AnnualRoomPlan as Plan } from '@hallelujahhomechurch/operations-client'
import { groupLabels } from './annual-stay'

type Occupant=Plan['people'][number]
type Command={action:'rooms'} | ({action:'roomAdd'} & Room) |
 {action:'roomPublish'|'roomDraft';codes:string[];name:string;requiresAccessible:boolean}

export function AnnualRooms({event,api,table,reload,onBusy}:{event:AnnualEvent;api:WindowProps['api'];table:OfficeTable;reload:()=>void;onBusy?:(value:boolean)=>void}) {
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
  const byCode=new Map(table.rows.map(r=>[r[0],r[1]]))
  const states=new Map(table.rows.map(r=>[r[0],r[2]]))
  const labels=groupLabels(Object.values(table.stays??{}))
  const personLabel=(code:string)=>byCode.get(code)+' · '+code
  // The server's nightly group may be a party or a single participant.
  // Never merge missing roommate IDs, or display internal party references.
  const members=new Map<string,string[]>()
  const blockedGroups=new Set<string>()
  const placedGroups=new Set<string>()
  for(const p of plan?.people??[]) {
    if(p.vacancy)continue
    if(!members.has(p.groupId))members.set(p.groupId,[])
    members.get(p.groupId)!.push(p.code)
    if(!p.eligible)blockedGroups.add(p.groupId)
    if(p.room||p.draftRoom)placedGroups.add(p.groupId)
  }
  const placed = new Map<string,number>()
  for(const p of plan?.people??[])if(!p.vacancy&&p.room)placed.set(p.groupId,(placed.get(p.groupId)??0)+1)
  function reason(p:Occupant) {
    if (p.vacancy) return tr('保留空位')
    const stay=table.stays?.[p.code]
    if (!p.eligible) {
      if (states.get(p.code)==='取消待審') return tr('取消待審')
      if (stay?.pending) return tr('調整待審')
      if (stay && stay.choice!=='office'&&!stay.groupId) return tr('待成組')
      return tr('請其他同工確認資格')
    }
    if (blockedGroups.has(p.groupId)) return tr('同組有人待確認')
    return plan?.locked ? tr('已鎖房') : tr('可安排')
  }
  const visible=plan?.people.filter(p=>
    [p.vacancy?undefined:byCode.get(p.code),p.code,p.room,p.draftRoom,labels.get(p.groupId),registrationId(p.groupId)?p.groupId:undefined]
      .some(v=>v?.toLowerCase().includes(term.trim().toLowerCase())))??[]
  const matchesByGroup=new Map<string,number>()
  for(const p of visible)if(!p.vacancy) matchesByGroup.set(p.groupId,(matchesByGroup.get(p.groupId)??0)+1)
  function selectGroup(id:string) {
    choose(id);ask(false);pick('');requireAccess(false)
  }
  function validate(next:Plan) {
    if(!registrationId(next.revision)||next.night!==night||typeof next.locked!=='boolean'||
      !Array.isArray(next.rooms)||new Set(next.rooms.map(r=>r.name)).size!==next.rooms.length||
      next.rooms.some(r=>!r.name||!Number.isSafeInteger(r.capacity)||r.capacity<1||typeof r.accessible!=='boolean')||
      !Array.isArray(next.people)||new Set(next.people.map(p=>p.code)).size!==next.people.length||
      next.people.some(p=>!p.groupId||typeof p.eligible!=='boolean'||typeof p.vacancy!=='boolean'||!byCode.has(p.code)&&!p.vacancy))throw Error()
  }
  async function send(command:Command) {
    if(document.hidden||active.current||!event.roomsEnabled||!night||!event.authorityId)return
    const controller=new AbortController()
    active.current=controller
    working(true);onBusy?.(true);fail('');ask(false);receipt('')
    try {
      const scope={eventId:event.eventId,eventVersion:event.eventVersion,authorityId:event.authorityId,assignmentId:event.assignmentId,night}
      if(command.action!=='rooms'&&!plan)throw Error()
      let next=await api.rooms(command.action==='rooms'?{...scope,...command}:{...scope,...command,revision:plan!.revision},controller.signal)
      if(controller.signal.aborted||document.hidden)return
      validate(next)
      if(command.action!=='rooms'&&next.revision===plan?.revision)throw Error()
      if(command.action==='roomPublish'||command.action==='roomDraft'){
        const updated=new Map(next.people.map(p=>[p.code,p]))
        if(command.codes.some(code=>{
          const person=updated.get(code)
          return !person || (command.action==='roomPublish' ? person.room!==command.name || !!person.draftRoom : (person.draftRoom??'')!==command.name)
        }))throw Error()
      }
      if(command.action==='roomPublish'){
        // The command receipt is final. Refresh only the night here and
        // refresh the full roster once when the operator leaves the room desk.
        receipt([night,command.name,command.codes.map(personLabel).join('、')].join(' · '))
        search('')
        next=await api.rooms({...scope,action:'rooms'},controller.signal)
        if(controller.signal.aborted||document.hidden)return
        validate(next)
        const fresh=new Map(next.people.map(p=>[p.code,p]))
        if (next.revision===plan?.revision || command.codes.some(code=>{
          const occupant=fresh.get(code)
          return occupant?.room!==command.name || !!occupant?.draftRoom || occupant.vacancy
        })) throw Error()
      }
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
  const codes=selected.map(p=>p.code)
  const rooms=plan?.rooms.map(r=>{
    const other=plan.people.filter(p=>!codes.includes(p.code)&&(p.room===r.name||p.draftRoom===r.name)).length
    const free=r.capacity-other
    return {...r,free,ok:free>=codes.length&&(!accessible||r.accessible)}
  }).sort((a,b)=>Number(b.ok)-Number(a.ok)||Number(b.lowFloor)+Number(b.nearElevator)-Number(a.lowFloor)-Number(a.nearElevator))??[]
  const nextGroup=plan&&!plan.locked&&[...members.keys()].find(id=>
    !blockedGroups.has(id)&&!placedGroups.has(id))
  const canSave=!blocked&&codes.length>0&&rooms.some(r=>r.name===name&&r.ok)
  return <fieldset disabled={busy} className="annual-plan">
    <div className="room-lookup"><label>{tr("住宿日期（每晚分開安排）")}<input type="date" value={night} onChange={e=>{date(e.target.value);load(undefined);selectGroup('');search('');fail('');receipt('')}}/></label>
    <Button isDisabled={!night||busy} onPress={()=>send({action:'rooms'})}>{tr("查詢房況")}</Button></div>
    {saved&&<p ref={result} tabIndex={-1} role="status">{tr('已儲存')} · {tr('正式配房')} · {saved}</p>}
    {error&&<p role="alert">{tr(error)}</p>}
    {plan&&<>
      <div className="room-stats"><p>{tr("{0} · {1} 間 · 保留空位 {2} 位", plan.locked ? tr("已鎖房") : tr("可調整"), plan.rooms.length, plan.people.filter(p=>p.vacancy&&p.room).length)}</p>
      <p>{tr('當晚正式配房 {0} 人，暫配 {1} 人。',plan.people.filter(p=>!p.vacancy&&p.room).length,plan.people.filter(p=>!p.vacancy&&p.draftRoom).length)}</p></div>
      {plan.locked&&<p>{tr('如需調整，請全域管理員先核對保留床位再解除同房鎖定。')}</p>}
      {!plan.locked&&<details><summary>{tr("新增房間")}</summary>
        <form onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget)
          void send({action:'roomAdd',name:String(v.get('room')).trim(),capacity:Number(v.get('capacity')),accessible:v.has('access'),nearElevator:v.has('near'),lowFloor:v.has('low')})}}>
          <label>{tr("房號")}<input required maxLength={24} name="room"/></label>
          <label>{tr("床位")}<input type="number" min={1} max={200} required name="capacity"/></label>
          <label><input type="checkbox" name="access"/> {tr("無障礙")}</label>
          <label><input type="checkbox" name="near"/> {tr("近電梯")}</label>
          <label><input type="checkbox" name="low"/> {tr("低樓層")}</label>
          <button className="annual-action" type="submit">{tr("儲存房間")}</button>
        </form></details>}
      {saved&&!group&&!term&&nextGroup&&<Button variant="secondary" onPress={()=>selectGroup(nextGroup)}>
        {tr('待配房')} · {members.get(nextGroup)?.map(personLabel).join('、')}
      </Button>}
      <label>{tr("搜尋姓名、編號、房號或組別")}<input type="search" autoComplete="off" value={term} onChange={e=>{search(e.target.value);selectGroup('')}}/></label>
      <div className="annual-night-list">
        {!visible.length&&<p role="status">{tr('目前沒有符合的人員。')}</p>}
        {visible.map(p=><div key={p.code}>
          <strong>{p.vacancy?tr('保留空位'):personLabel(p.code)}</strong>
          {!p.vacancy&&labels.has(p.groupId)&&<span>{tr('同房組')} {labels.get(p.groupId)} · {tr('整組 {0} 人，當晚實配 {1} 人',members.get(p.groupId)?.length??0,placed.get(p.groupId)??0)} · {tr('符合 {0} 人',matchesByGroup.get(p.groupId)??0)}</span>}
          <p>{tr('正式')} {p.room||'—'} · {tr('暫配')} {p.draftRoom||'—'} · {reason(p)}</p>
        </div>)}
      </div>
      {!plan.locked&&<>
        <label>{tr("同住人員")}<select value={members.get(group)?.[0]??''} onChange={e=>selectGroup(plan.people.find(p=>p.code===e.target.value)?.groupId??'')}>
          <option value="">{tr("選擇同住組")}</option>
          {[...new Set(visible.filter(p=>!p.vacancy).map(p=>p.groupId))].map(id=>
            <option key={id} value={members.get(id)![0]}>{labels.has(id)?labels.get(id)+' · ':''}{members.get(id)!.map(personLabel).join('、')}</option>)}
        </select></label>
        {selected.map(p=><p key={p.code}>{personLabel(p.code)} · {reason(p)} {table.needs?.[p.code]}</p>)}
        {blocked&&<p role="status">{tr("組內有成員待審或無權安排，請先核對整組資格。")}</p>}
        {!blocked&&codes.length>0&&<>
          <label><input type="checkbox" checked={accessible} onChange={e=>{requireAccess(e.target.checked);pick('');ask(false)}}/> {tr("需要無障礙房")}</label>
          <label>{tr("房間（共")} {codes.length} {tr("人）")}<select value={name} onChange={e=>{pick(e.target.value);ask(false)}}>
            <option value="">{tr("選擇房間")}</option>{rooms.map(r=><option key={r.name} disabled={!r.ok} value={r.name}>{tr("{0} · 可用 {1} 床 {2} {3} {4}", r.name, r.free, r.accessible && tr("無障礙"), r.lowFloor && tr("低樓層"), r.nearElevator && tr("近電梯"))}</option>)}
          </select></label>
          {confirm&&canSave?<><p>{tr("{0} 將 {1} 安排至 {2}。後續相關異動可能需要人工審核。", night, codes.map(personLabel).join('、'), name)}</p>
            <Button onPress={()=>send({action:'roomPublish',codes,name,requiresAccessible:accessible})}>{tr("確認正式配房")}</Button>
            <Button variant="secondary" onPress={()=>ask(false)}>{tr("取消")}</Button></>:<>
            <Button variant="secondary" isDisabled={!canSave} onPress={()=>send({action:'roomDraft',codes,name,requiresAccessible:accessible})}>{tr("儲存暫配")}</Button>
            {selected.some(p=>p.draftRoom)&&<Button variant="ghost" onPress={()=>send({action:'roomDraft',codes,name:'',requiresAccessible:false})}>{tr("清除暫配")}</Button>}
            <Button isDisabled={!canSave} onPress={()=>ask(true)}>{tr("正式配房")}</Button></>}
        </>}
      </>}
    </>}
  </fieldset>
}
