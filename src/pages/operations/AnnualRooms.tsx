import { useStaffCopy } from '../../preferences/staff-copy'
import { useState,useEffect,useRef } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { WindowProps } from './RegistrationWindows'
import type { AnnualEvent } from './EditDeadline'
import { registrationId } from './registration-receipts'
import type { OfficeTable } from './office-rows'

type Room={name:string;capacity:number;accessible:boolean;lowFloor:boolean;nearElevator:boolean}
type Plan={night:string;revision:string;locked:boolean;rooms:Room[];people:{
  code:string;groupId:string;eligible:boolean;vacancy:boolean;room?:string;draftRoom?:string
}[]}
type Command={action:'rooms'} | ({action:'roomAdd'} & Room) |
 {action:'roomPublish'|'roomDraft';codes:string[];name:string;requiresAccessible:boolean}

export function AnnualRooms({event,api,table,reload}:{event:AnnualEvent;api:WindowProps['api'];table:OfficeTable;reload:()=>void}) {
  const tr = useStaffCopy()

  const [night,date]=useState('')
  const [plan,load]=useState<Plan>()
  const [group,choose]=useState('')
  const [name,pick]=useState('')
  const [accessible,requireAccess]=useState(false)
  const [busy,working]=useState(false)
  const [error,fail]=useState('')
  const [confirm,ask]=useState(false)
  const [term,search]=useState('')
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  const byCode=new Map(table.rows.map(r=>[r[0],r[1]]))
  async function send(command:Command) {
    if(document.hidden||active.current||!event.roomsEnabled||!night||!event.authorityId)return
    const controller=new AbortController()
    active.current=controller
    working(true);fail('');ask(false)
    try {
      const body={eventId:event.eventId,eventVersion:event.eventVersion,authorityId:event.authorityId,assignmentId:event.assignmentId,
        night,...command,...(command.action!=='rooms'?{revision:plan?.revision}:{})}
      const request=api.agent as unknown as (body:object,signal:AbortSignal)=>Promise<Plan>
      const next=await request(body,controller.signal)
      if(controller.signal.aborted||document.hidden)return
      if(!registrationId(next.revision)||next.night!==night||typeof next.locked!=='boolean'||
        !Array.isArray(next.rooms)||!Array.isArray(next.people)||next.people.some(p=>!p.groupId||!byCode.has(p.code)&&!p.vacancy))throw Error()
      load(next);choose('');pick('');requireAccess(false)
      if(command.action==='roomPublish')reload()
    }catch{if(!controller.signal.aborted){load(undefined);fail(tr("無法確認最新房況，請重新查詢並核對名單。"))}}
    finally{active.current=null;if(!controller.signal.aborted)working(false)}
  }
  const selected=plan?.people.filter(p=>p.groupId===group&&!p.vacancy)??[]
  const blocked=selected.some(p=>!p.eligible)
  const codes=selected.map(p=>p.code)
  const rooms=plan?.rooms.map(r=>{
    const other=plan.people.filter(p=>!codes.includes(p.code)&&(p.room===r.name||p.draftRoom===r.name)).length
    const free=r.capacity-other
    return {...r,free,ok:free>=codes.length&&(!accessible||r.accessible)}
  }).sort((a,b)=>Number(b.ok)-Number(a.ok)||Number(b.lowFloor)+Number(b.nearElevator)-Number(a.lowFloor)-Number(a.nearElevator))??[]
  const canSave=!blocked&&codes.length>0&&rooms.some(r=>r.name===name&&r.ok)
  return <fieldset disabled={busy}>
    <label>{tr("住宿日期（每晚分開安排）")}<input type="date" value={night} onChange={e=>{date(e.target.value);load(undefined);ask(false)}}/></label>
    <Button isDisabled={!night||busy} onPress={()=>send({action:'rooms'})}>{tr("查詢房況")}</Button>
    {error&&<p role="alert">{tr(error)}</p>}
    {plan&&<>
      <p>{tr("{0} · {1} 間 · 保留空位 {2} 位", plan.locked ? tr("已鎖房") : tr("可調整"), plan.rooms.length, plan.people.filter(p=>p.vacancy).length)}</p>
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
      <label>{tr("查詢房號或姓名")}<input type="search" value={term} onChange={e=>search(e.target.value)}/></label>
      {plan.people.filter(p=>[byCode.get(p.code),p.room,p.draftRoom].some(v=>v?.includes(term))).map(p=><p key={p.code}>
        {p.vacancy?tr("保留空位"):byCode.get(p.code)} · {p.room||tr("待配房")} {p.draftRoom&&tr("（暫配") + ' '+p.draftRoom+'）'}
      </p>)}
      {!plan.locked&&<>
        <label>{tr("同住人員")}<select value={group} onChange={e=>{choose(e.target.value);ask(false);pick('');requireAccess(false)}}>
          <option value="">{tr("選擇同住組")}</option>
          {[...new Set(plan.people.filter(p=>!p.vacancy).map(p=>p.groupId))].map(id=>
            <option key={id} value={id}>{plan.people.filter(p=>p.groupId===id&&!p.vacancy).map(p=>byCode.get(p.code)).join('、')}</option>)}
        </select></label>
        {blocked&&<p role="status">{tr("組內有成員待審或無權安排，請先核對整組資格。")}</p>}
        {!blocked&&codes.length>0&&<>
          {codes.map(code=>table.needs?.[code]&&<p key={code}>{byCode.get(code)} · {table.needs[code]}</p>)}
          <label><input type="checkbox" checked={accessible} onChange={e=>{requireAccess(e.target.checked);pick('');ask(false)}}/> {tr("需要無障礙房")}</label>
          <label>{tr("房間（共")} {codes.length} {tr("人）")}<select value={name} onChange={e=>{pick(e.target.value);ask(false)}}>
            <option value="">{tr("選擇房間")}</option>{rooms.map(r=><option key={r.name} disabled={!r.ok} value={r.name}>{tr("{0} · 可用 {1} 床 {2} {3} {4}", r.name, r.free, r.accessible && tr("無障礙"), r.lowFloor && tr("低樓層"), r.nearElevator && tr("近電梯"))}</option>)}
          </select></label>
          {confirm&&canSave?<><p>{tr("{0} 將 {1} 安排至 {2}。後續相關異動可能需要人工審核。", night, codes.map(c=>byCode.get(c)).join('、'), name)}</p>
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
