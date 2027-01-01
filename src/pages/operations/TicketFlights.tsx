import {carriers} from './flight-options'
import {flightDesignator} from './flight-designator'
import { StatusBadge } from '../../components/StatusBadge'
import { PlaneLanding, PlaneTakeoff, Plus, Plane, Ellipsis } from 'lucide-react'
import { itinerary,flightBasis,flightFields,changeLabels,type FlightChange,type GroupFlight } from './ticket-flight'
import { Button, Input, Menu } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useState } from 'react'
export function Airline({number,name}:{number?:string;name?:string}){
  const tr=useStaffCopy()
  const code=flightDesignator(number??'')?.slice(0,2)
  const carrier=carriers.find(item=>item.code===code)
  if(!carrier)return number?<span className="flight-airline"><Plane size={18} aria-hidden/>{name}</span>:null
  return <span className="flight-airline">
    <img width="24" height="24" src={new URL(`../../assets/airlines/${carrier.code}.png`, import.meta.url).href} alt=""/>
    {name&&name!==carrier.name?name:tr(carrier.name)}
  </span>
}

export function FlightLegs({flight}:{flight:Record<string,string>}){
  const tr=useStaffCopy()
  return <>{(['out','back'] as const).map(leg=>{
    const number=flight[leg+'Flight']
    const route=flight[leg+'Route']?.replace(/^([A-Z]{3})-([A-Z]{3})$/, '$1 → $2')
    return <div className="flight-leg" key={leg}>
      <span>{tr(leg==='out'?'去程':'回程')}</span>
      <div><Airline number={number}/> <strong>{number||'—'}</strong><small>{route}</small></div>
      <div><strong>{flight[leg+'Time']}</strong><small>{flight[leg+'Date']}</small></div>
    </div>
  })}</>
}

type FlightRows={flightGroup?:GroupFlight;flightLocked?:boolean}[]
export function TicketFlights({busy,groups,rows,preview,panel,draft,revision}:{busy?:boolean;revision?:string;panel?:boolean;draft?:FlightChange;groups:GroupFlight[];rows?:FlightRows;preview?:(change:FlightChange)=>void}){
  const tr=useStaffCopy()
  const [editing,edit]=useState<GroupFlight|null|undefined>(()=>{
    if(draft?.kind==='upsert'&&draft.flight&&draft.name){
      const target=groups.find(g=>g.id===draft.id)
      if(target||!draft.id)return {id:draft.id??'',version:target?.version??'',default:!!target?.default,name:draft.name,flight:draft.flight}
    }
    return panel&&!groups.length?null:undefined
  })
  const used=new Set(rows?.map(row=>row.flightGroup?.id))
  const counts=new Map<string,{group:GroupFlight;people:number;locked:number}>()
  const key=(g:GroupFlight)=>g.id+'/'+g.version
  for(const row of rows??[]){
    const group=row.flightGroup
    if(!group)continue
    const item=counts.get(key(group))??{group,people:0,locked:0}
    item.people++
    if(row.flightLocked)item.locked++
    counts.set(key(group),item)
  }
  const active=new Set(groups.map(key))
  const archived=Array.from(counts.values()).filter(({group})=>!active.has(key(group)))
  function count(group:GroupFlight){
    if(!rows)return tr('人數待載入')
    const item=counts.get(key(group))
    return tr('共 {0} 人，已鎖定 {1} 人',item?.people??0,item?.locked??0)
  }
  const form=editing!==undefined&&<FlightForm panel={panel} revision={revision} key={editing?.id??'new'} editing={editing} groups={groups} preview={preview} cancel={()=>edit(undefined)}/>
  if(panel&&form)return <div className="annual-flight-manager">{form}</div>
  const content=<>
    <div className="flight-list-heading">
      <strong>{tr('航班組別')} · {groups.length}</strong>
      {editing===undefined&&<Button onPress={()=>edit(null)}><Plus size={16} aria-hidden/>{tr('新增航班')}</Button>}
    </div>
    {groups.map((group,i)=>{
      const items = (['moveUp','default','disable'] as const)
        .filter(kind=>kind==='moveUp'?i>0:!group.default)
        .map(id=>({id,label:id==='disable'&&used.has(group.id)?tr('使用中，無法停用'):tr(changeLabels[id]),isDisabled:id==='disable'&&used.has(group.id)}))
      const menuLabel=tr('管理 {0}',group.name)
      return <section className="flight-plan" key={group.id}>
        <div className="flight-heading">
          <strong>{group.name}</strong>
          {group.default&&<StatusBadge>{tr('預設')}</StatusBadge>}
          <Button size="sm" variant="ghost" onPress={()=>edit(group)}>{tr('編輯')}</Button>
          {!!items.length&&<Menu label={menuLabel} items={items} onAction={key=>{
            const item=items.find(entry=>entry.id===key)
            if(item&&!item.isDisabled)preview?.({kind:item.id,id:group.id})
          }} trigger={<Button variant="ghost" isDisabled={busy||!preview} aria-label={menuLabel}><Ellipsis size={18} aria-hidden/></Button>}/>}
        </div>
        {panel&&<span>{count(group)}</span>}
        <FlightLegs flight={group.flight}/>
      </section>
    })}
    {archived.length>0&&<details>
      <summary>{tr('已封存的航班版本')} · {archived.length}</summary>
      {archived.map(({group})=><p key={key(group)}>{group.name} · v{group.version.slice(0,8)} · {itinerary(group.flight)} · {count(group)}</p>)}
    </details>}
    {form}
  </>
  if(panel)return <div className="annual-flight-manager">{content}</div>
  return <details className="ticket-setup" open={editing!==undefined||undefined}>
    <summary onClick={e=>{
      if(!groups.length&&editing===undefined&&!e.currentTarget.parentElement?.hasAttribute('open')){e.preventDefault();edit(null)}
    }}>{groups.length?tr('管理航班')+' · '+groups.length:tr('新增航班')}</summary>
    {content}
  </details>
}

function flightName(data:FormData){
  const read=(key:string)=>String(data.get(key)??'').trim()
  return read('flightGroupLabel')||(read('outFlight')&&read('backFlight')?read('outFlight')+' / '+read('backFlight'):'')
}

function focusTitle(node:HTMLElement|null){node?.focus()}

function FlightForm({editing,groups,preview,cancel,revision,panel}:{panel?:boolean;revision?:string;editing:GroupFlight|null;groups:GroupFlight[];preview?:(change:FlightChange)=>void;cancel:()=>void}){
  const tr=useStaffCopy()
  const [basis,review]=useState(()=>flightBasis(groups))
  const [seen,accept]=useState(revision)
  if(revision&&!seen)accept(revision)
  const changed=basis!==flightBasis(groups)||!!seen&&seen!==revision
  const removed=!!editing?.id&&!groups.some(g=>g.id===editing.id)
  const [custom,setCustom]=useState(!!editing)
  const [label,setLabel]=useState('')
  const [error,fail]=useState('')
  return <form className="annual-query flight-editor" autoComplete="off" onChange={e=>{
      fail('')
      setLabel(flightName(new FormData(e.currentTarget)))
    }} onSubmit={e=>{
      e.preventDefault()
      if(!preview||removed)return
      if(changed){review(flightBasis(groups));accept(revision);return}
      const data=new FormData(e.currentTarget)
      const field=(key:string)=>String(data.get(key)??'').trim()
      const name=editing?field('flightGroupLabel'):flightName(data)
      if(!name||Array.from(name).length>48||groups.some(g=>g.id!==editing?.id&&g.name.toLowerCase()===name.toLowerCase())){
        setCustom(true)
        fail('請填寫未重複的組別名稱，最多 48 字。')
        return
      }
      preview({kind:'upsert',id:editing?.id||undefined,name,flight:Object.fromEntries(Object.keys(flightFields).map(k=>[k,field(k)]))})
    }}>
      <strong tabIndex={-1} ref={focusTitle}>{editing?tr('編輯航班')+' · '+editing.name:tr('新增航班')}</strong>
      <div className="flight-name">
      {custom?<label>{tr('組別名稱')}<Input type="search" required={!!editing} name="flightGroupLabel" autoComplete="off" maxLength={48} defaultValue={editing?.name} placeholder={editing?undefined:tr('留空時使用去回程班號')}/></label>:
        <><span>{label?tr('組別名稱 · {0}',label):tr('以去回程班號命名')}</span>
          <Button variant="ghost" type="button" onPress={()=>setCustom(true)}>{tr('自訂組名')}</Button></>}
      </div>
      {(['out','back'] as const).map(leg=><fieldset key={leg}>
        <FlightInputs leg={leg} flight={editing?.flight}/>
      </fieldset>)}
      <FlightZones/>
      {(changed||removed)&&<p role="alert">{tr('航班設定已變更，請核對最新版後重新預覽。')} {groups.map(g=>g.name+' · '+itinerary(g.flight)).join('、')}</p>}
      {error&&<p role="alert">{tr(error)}</p>}
      <footer><Button variant="ghost" type="button" onPress={cancel}>{tr('取消')}</Button>
      <Button type="submit" isDisabled={!preview||removed}>{tr(changed?'返回核對':panel&&!editing&&groups.length?'新增航班':'預覽異動')}</Button></footer>
    </form>
}

// Reader-first and rollback releases accept this only before a grouped plan exists.
export function LegacyFlight({value,save}:{value?:Record<string,string>;save:(data:Record<string,string>)=>void}){
  const tr=useStaffCopy()
  const fields=Object.entries(flightFields).filter(([key])=>!key.endsWith('Zone'))
  return <details className="ticket-setup"><summary>{tr('管理航班')}</summary>
    <form className="annual-query" onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      save(Object.fromEntries(fields.map(([key])=>[key,String(data.get(key)).trim()])))
    }}>
      {fields.map(([key,label])=><label key={key}>{tr(label)}
        <Input name={key} defaultValue={value?.[key]} required maxLength={80} type={key.endsWith('Date')?'date':key.endsWith('Time')?'time':'text'}/>
      </label>)}
      <Button type="submit">{tr('儲存共用航班')}</Button>
    </form>
  </details>
}

export function FlightInputs({leg,flight}:{leg:"out"|"back";flight?:Record<string,string>}){
  const tr=useStaffCopy()
  const [number,setNumber]=useState(flight?.[leg+'Flight']??'')
  const [route,setRoute]=useState(flight?.[leg+'Route']??'')
  const [zone,setZone]=useState(flight?.[leg+'Zone']??'')
  const outbound=leg==='out'
  const Icon=outbound?PlaneTakeoff:PlaneLanding
  const commonRoute=outbound?'TPE-KUL':'KUL-TPE'
  const listId=leg+'-flight-options'
  function changeNumber(value:string){
    setNumber(value)
    if(!carriers.some(item=>item[leg].includes(value.trim().toUpperCase())))return
    if(!route)setRoute(commonRoute)
    if(!zone&&(!route||route===commonRoute))setZone(outbound?'Asia/Taipei':'Asia/Kuala_Lumpur')
  }
  return <>
    <legend><span><Icon size={17} aria-hidden/>{tr(outbound?'去程':'回程')}</span></legend>
    <div className="flight-carrier">{number&&<Airline number={number}/>}</div>
    <label>{tr(flightFields[`${leg}Flight`])}
      <Input name={leg+'Flight'} required maxLength={80} list={listId} value={number} onChange={e=>changeNumber(e.target.value)}/>
    </label>
    <datalist id={listId}>
      {carriers.flatMap(item=>item[leg].map(value=><option key={value} value={value}>{tr(item.name)} · {commonRoute}</option>))}
    </datalist>
    <label>{tr(flightFields[`${leg}Route`])}
      <Input name={leg+'Route'} required maxLength={80} value={route} onChange={e=>setRoute(e.target.value)}/>
    </label>
    {(['Date','Time'] as const).map(part=>{
      const key=`${leg}${part}` as const
      return <label key={key}>{tr(flightFields[key])}
        <Input name={key} defaultValue={flight?.[key]} required type={part==='Date'?'date':'time'}/>
      </label>
    })}
    <label className="flight-Zone">{tr(flightFields[`${leg}Zone`])}
      <Input name={leg+'Zone'} required maxLength={80} list="flight-zones" value={zone} onChange={e=>setZone(e.target.value)}/>
    </label>
  </>
}
export function FlightZones(){return <datalist id="flight-zones">{['Asia/Taipei','Asia/Kuala_Lumpur','Asia/Singapore','Asia/Hong_Kong','Asia/Tokyo'].map(zone=><option key={zone}>{zone}</option>)}</datalist>}
