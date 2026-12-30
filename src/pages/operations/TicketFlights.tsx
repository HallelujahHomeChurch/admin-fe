import { StatusBadge } from '../../components/StatusBadge'
import { PlaneLanding, PlaneTakeoff, Plus, Plane, Ellipsis } from 'lucide-react'
import { changeLabels,type FlightChange,type GroupFlight } from './ticket-flight'
import { Button, Input, Menu } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useState } from 'react'

const flightFields={outRoute:'去程航線',outDate:'去程日期',outTime:'去程時間',outZone:'去程時區',outFlight:'去程航班',backRoute:'回程航線',backDate:'回程日期',backTime:'回程時間',backZone:'回程時區',backFlight:'回程航班'}
// Local copies of https://www.gstatic.com/flights/airline_logos/70px/{code}.png.
const carriers = [
  {code:'CI', name:'中華航空', out:['CI721'], back:['CI722']},
  {code:'JX', name:'星宇航空', out:['JX725'], back:['JX726']},
  {code:'BR', name:'長榮航空', out:['BR217','BR227'], back:['BR218','BR228']},
  {code:'MH', name:'馬來西亞航空', out:['MH367'], back:['MH366']},
  {code:'AK', name:'亞洲航空', out:['AK177','AK179'], back:['AK176','AK178']},
  {code:'OD', name:'峇迪航空', out:['OD699'], back:['OD698']},
]

export function Airline({number}:{number?:string}){
  const tr=useStaffCopy()
  const code=number?.trim().toUpperCase().match(/^([A-Z0-9]{2})\s*\d/)?.[1]
  const carrier=carriers.find(item=>item.code===code)
  if(!carrier)return number?<Plane size={18} aria-hidden/>:null
  return <span className="flight-airline">
    <img width="24" height="24" src={new URL(`../../assets/airlines/${carrier.code}.png`, import.meta.url).href} alt=""/>
    {tr(carrier.name)}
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

export function TicketFlights({groups,rows,preview,panel,busy}:{panel?:boolean;busy?:boolean;groups:GroupFlight[];rows:{flightGroup?:GroupFlight}[];preview:(change:FlightChange)=>void}){
  const tr=useStaffCopy()
  const [editing,edit]=useState<GroupFlight|null|undefined>(panel&&!groups.length?null:undefined)
  const used = new Set(rows.map(row=>row.flightGroup?.id))
  const form=editing!==undefined&&<FlightForm key={editing?.id??'new'} panel={panel} editing={editing} groups={groups} preview={preview} cancel={()=>edit(undefined)}/>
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
            if(item&&!item.isDisabled)preview({kind:item.id,id:group.id})
          }} trigger={<Button variant="ghost" isDisabled={busy} aria-label={menuLabel}><Ellipsis size={18} aria-hidden/></Button>}/>}
        </div>
        <FlightLegs flight={group.flight}/>
      </section>
    })}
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

function FlightForm({editing,groups,preview,cancel,panel}:{panel?:boolean;editing:GroupFlight|null;groups:GroupFlight[];preview:(change:FlightChange)=>void;cancel:()=>void}){
  const tr=useStaffCopy()
  const [custom,setCustom]=useState(!!editing)
  const [label,setLabel]=useState('')
  const [error,fail]=useState('')
  return <form className="annual-query flight-editor" autoComplete="off" onChange={e=>{
      fail('')
      setLabel(flightName(new FormData(e.currentTarget)))
    }} onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      const field=(key:string)=>String(data.get(key)??'').trim()
      const name=editing?field('flightGroupLabel'):flightName(data)
      if(!name||Array.from(name).length>48||groups.some(g=>g.id!==editing?.id&&g.name.toLowerCase()===name.toLowerCase())){
        setCustom(true)
        fail('請填寫未重複的組別名稱，最多 48 字。')
        return
      }
      preview({kind:'upsert',id:editing?.id,name,flight:Object.fromEntries(Object.keys(flightFields).map(k=>[k,field(k)]))})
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
      {error&&<p role="alert">{tr(error)}</p>}
      <footer><Button variant="ghost" type="button" onPress={cancel}>{tr('取消')}</Button>
      <Button type="submit">{tr(panel&&!editing&&groups.length?'新增航班':'預覽異動')}</Button></footer>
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
