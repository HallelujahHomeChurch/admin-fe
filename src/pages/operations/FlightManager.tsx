import { useState } from 'react'
import { Button, Checkbox, Input, Menu } from '@hallelujahhomechurch/ui'
import { Ellipsis, PlaneLanding, PlaneTakeoff, Plus } from 'lucide-react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { StatusBadge } from '../../components/StatusBadge'
import { Airline, FlightZones } from './TicketFlights'
import { carriers } from './flight-options'
import {flightDesignator} from './flight-designator'
import type { FlightChange, Segment, SegmentOption } from './ticket-flight'
import type { Passenger } from './ticket-tools'

type Props = {
  restore?: FlightChange
  segments: SegmentOption[]
  used: string[]
  rows: Passenger[]
  save: (change: FlightChange, codes?: string[]) => void
}

export function Summary({option}: {option: SegmentOption}) {
  return <div className="segment-summary">
    <div><Airline number={option.flight} name={option.airline}/> <strong>{option.flight}</strong>
      <small>{option.route.replace(/^([A-Z]{3})-([A-Z]{3})$/, '$1 → $2')}</small>
    </div>
    <div><strong>{option.time}</strong><small>{option.date}</small></div>
  </div>
}

type View = {action:'edit'; draft?:Segment; direction:Segment['direction']; option?:SegmentOption}
  | {action:'remove'|'usage'; option:SegmentOption}

export function FlightManager({segments,used,rows,save,restore}:Props) {
  const tr=useStaffCopy()
  const [view,open]=useState<View|undefined>(()=>{
    if(restore?.kind!=='saveSegment'||!restore.segment)return
    const {id,segment}=restore
    const option=segments.find(s=>s.id===id&&s.direction===segment.direction)
    if(id&&(!option||used.includes(id)))return
    return {action:'edit',direction:segment.direction,option,draft:segment}
  })
  const [selected,select]=useState<string[]>([])
  const close=()=>{open(undefined);select([])}
  if(view?.action==='edit')return <SegmentEditor initial={view.draft} direction={view.direction} option={view.option}
    segments={segments} cancel={close} save={save}/>
  if(view){
    const {option,action}=view
    const d=option.direction
    const assigned=(r:Passenger)=>{
      const f=r.flightGroup?.flight
      return f&&f[d+'Date']===option.date&&f[d+'Flight']?.replace(/\s/g,'').toUpperCase()===option.flight.replace(/\s/g,'').toUpperCase()
    }
    const matches=rows.filter(r=>assigned(r)||r.segmentRefs?.includes(option.id))
    return <div className="flight-review">
      <h3 tabIndex={-1} ref={focusHeading}>{tr(action==='remove'?'刪除航班':'使用名單')}</h3>
      <Summary option={option}/>
      {action==='usage'&&<>
        <p>{tr('請先解除原來回安排。已交辦、草稿或已登記的機票，請從機票名單核對。')}</p>
        {matches.map(row=><label key={row.code}>
          <Checkbox disabled={!assigned(row)||row.flightLocked||!row.canClearPlan||(!selected.includes(row.code)&&selected.length>=100)} checked={selected.includes(row.code)}
            onChange={e=>select(e.target.checked?[...selected,row.code]:selected.filter(code=>code!==row.code))}/>
          {row.name} · {row.code}
        </label>)}
      </>}
      <footer><Button variant="ghost" onPress={close}>{tr('取消')}</Button>
        {action==='remove'?<Button variant="danger" onPress={()=>save({kind:'removeSegment',id:option.id})}>{tr('刪除航班')}</Button>:
          !!matches.length&&<Button isDisabled={!selected.length||selected.length>100} onPress={()=>save({kind:'clearPlan'},selected)}>{tr('解除原來回安排')}</Button>}
      </footer>
    </div>
  }
  return <div className="segment-manager">
    {(['out','back'] as const).map(direction=>{
      const outbound=direction==='out'
      const Icon=outbound?PlaneTakeoff:PlaneLanding
      const options=segments.filter(s=>s.direction===direction).sort((a,b)=>
        Number(b.default)-Number(a.default)||(a.date+a.time).localeCompare(b.date+b.time))
      return <section key={direction}>
        <div className="segment-heading">
          <h3><Icon size={18} aria-hidden/>{tr(outbound?'去程':'回程')}</h3>
          <Button variant="ghost" aria-label={tr(outbound?'新增去程':'新增回程')} onPress={()=>open({action:'edit',direction})}>
            <Plus size={16} aria-hidden/>{tr('新增航班')}
          </Button>
        </div>
        {!options.length&&<p>{tr('尚未新增航班')}</p>}
        {options.map(option=>{
          const inUse=used.includes(option.id)
          const label=tr('管理 {0}',option.flight)
          const items=[
            ...(!inUse?[{id:'edit',label:tr('編輯')}]:[]),
            ...(!option.default?[{id:'default',label:tr('設為預設')}]:[]),
            inUse?{id:'usage',label:tr('使用名單')}:{id:'remove',label:tr('刪除航班'),variant:'danger' as const},
          ]
          return <div className="segment-row" key={option.id}>
            <div>{option.default&&<StatusBadge>{tr('預設')}</StatusBadge>}<Summary option={option}/></div>
            <Menu label={label} items={items} onAction={key=>{
              if(key==='default')save({kind:'defaultSegment',id:option.id})
              if(key==='edit'&&!inUse)open({action:'edit',direction,option})
              if(key==='usage'||key==='remove')open({action:key,option})
            }} trigger={<Button variant="ghost" aria-label={label}><Ellipsis size={18} aria-hidden/></Button>}/>
          </div>
        })}
      </section>
    })}
  </div>
}

function focusHeading(node:HTMLElement|null){node?.focus()}

function SegmentEditor({direction,option,segments,cancel,save,initial}:{
  initial?:Segment
  direction:Segment['direction'];option?:SegmentOption;segments:SegmentOption[];cancel:()=>void;save:Props['save']
}){
  const tr=useStaffCopy()
  const outbound=direction==='out'
  const route=outbound?'TPE-KUL':'KUL-TPE'
  const [draft,set]=useState<Segment>(()=>{
    const {flight='',airline='',date='',time='',route:existing='',zone=''}=initial??option??{}
    return {direction,flight,airline,date,time,route:existing,zone}
  })
  const [error,fail]=useState('')
  function update(key:keyof Omit<Segment,'direction'>,value:string){
    fail('')
    const next={...draft,[key]:value}
    if(key==='flight'){
      const designator=flightDesignator(value)
      const carrier=carriers.find(c=>c.code===designator?.slice(0,2))
      const prior=carriers.find(c=>c.code===flightDesignator(draft.flight)?.slice(0,2))
      if(!draft.airline||draft.airline===prior?.name)next.airline=carrier?.name??''
      if(designator&&carrier?.[direction].includes(designator)){
        next.route ||= route
        if(next.route===route)next.zone ||= outbound?'Asia/Taipei':'Asia/Kuala_Lumpur'
      }
    }
    set(next)
  }
  return <div className="annual-flight-manager">
    <form className="flight-editor" autoComplete="off" onSubmit={e=>{
      e.preventDefault()
      const segment={...draft,airline:draft.airline.trim(),flight:draft.flight.trim(),route:draft.route.trim(),zone:draft.zone.trim()}
      if(!segment.airline||!segment.flight||!segment.route||!segment.zone){fail('請填寫完整的航班資料。');return}
      if(segments.some(s=>s.id!==option?.id&&s.direction===direction&&s.date===segment.date&&
        s.flight.replace(/\s/g,'').toUpperCase()===segment.flight.replace(/\s/g,'').toUpperCase())){fail('同日已有此航班。');return}
      try{new Intl.DateTimeFormat('en',{timeZone:segment.zone})}catch{fail('請確認時區。');return}
      save({kind:'saveSegment',id:option?.id,segment})
    }}>
      <h3 tabIndex={-1} ref={focusHeading}>{tr(option?'編輯航班':outbound?'新增去程':'新增回程')}</h3>
      <label>{tr('航班號碼')}<Input list="segment-flights" required maxLength={80} value={draft.flight} onChange={e=>update('flight',e.target.value)}/></label>
      <datalist id="segment-flights">{carriers.flatMap(c=>c[direction].map(number=>
        <option key={number} value={number}>{tr(c.name)} · {route}</option>))}</datalist>
      <label>{tr('航空公司')}<Input required list="segment-airlines" maxLength={80} value={draft.airline} onChange={e=>update('airline',e.target.value)}/></label>
      <datalist id="segment-airlines">{carriers.map(c=><option key={c.code} value={c.name}>{c.code}</option>)}</datalist>
      <label>{tr('航線')}<Input required maxLength={80} placeholder={route} value={draft.route} onChange={e=>update('route',e.target.value)}/></label>
      <div className="segment-date">
        <label>{tr(outbound?'去程日期':'回程日期')}<Input type="date" required value={draft.date} onChange={e=>update('date',e.target.value)}/></label>
        <label>{tr(outbound?'去程時間':'回程時間')}<Input type="time" required value={draft.time} onChange={e=>update('time',e.target.value)}/></label>
      </div>
      <label>{tr('時區')}<Input required list="flight-zones" maxLength={80} value={draft.zone} onChange={e=>update('zone',e.target.value)}/></label>
      <FlightZones/>
      {draft.flight&&<Summary option={{...draft,id:'',default:false}}/>}
      {error&&<p role="alert">{tr(error)}</p>}
      <footer><Button type="button" variant="ghost" onPress={cancel}>{tr('取消')}</Button>
        <Button type="submit">{tr(option?'儲存航班':'新增航班')}</Button>
      </footer>
    </form>
  </div>
}
