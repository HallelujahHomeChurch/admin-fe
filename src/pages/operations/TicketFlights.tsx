import { StatusBadge } from '../../components/StatusBadge'
import { PlaneLanding, PlaneTakeoff, Plus } from 'lucide-react'
import { itinerary,changeLabels,type FlightChange,type GroupFlight } from './ticket-flight'
import { Button, Input } from '@hallelujahhomechurch/ui'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useState } from 'react'

const flightFields={outRoute:'去程航線',outDate:'去程日期',outTime:'去程時間',outZone:'去程時區',outFlight:'去程航班',backRoute:'回程航線',backDate:'回程日期',backTime:'回程時間',backZone:'回程時區',backFlight:'回程航班'}
export function TicketFlights({groups,rows,preview,panel}:{panel?:boolean;groups:GroupFlight[];rows:{flightGroup?:GroupFlight;flightLocked?:boolean}[];preview:(change:FlightChange)=>void}){
  const tr=useStaffCopy()
  const [editing,edit]=useState<GroupFlight|null|undefined>(panel&&!groups.length?null:undefined)
  const counts=new Map<string,{group:GroupFlight;people:number;locked:number}>()
  const key=(g:GroupFlight)=>g.id+'/'+g.version
  for(const row of rows){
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
    const item=counts.get(key(group))
    return tr('共 {0} 人，已鎖定 {1} 人',item?.people??0,item?.locked??0)
  }
  const form=editing!==undefined&&<FlightForm key={editing?.id??'new'} editing={editing} groups={groups} preview={preview} cancel={()=>edit(undefined)}/>
  if(panel&&form)return <div className="annual-flight-manager">{form}</div>
  const content=<>
    <div className="flight-list-heading">
      <strong>{tr('航班組別')} · {groups.length}</strong>
      {editing===undefined&&<Button onPress={()=>edit(null)}><Plus size={16} aria-hidden/>{tr('新增航班')}</Button>}
    </div>
    {groups.map((group,i)=><section className="flight-plan" key={group.id}>
      <div className="flight-heading">
        <strong>{group.name}</strong>
        {group.default&&<StatusBadge>{tr('預設')}</StatusBadge>}
        <Button size="sm" variant="secondary" onPress={()=>edit(group)}>{tr('編輯')}</Button>
      </div>
      <small>{count(group)}</small>
      {(['out','back'] as const).map(leg=>{
        const f=group.flight
        const Icon=leg==='out'?PlaneTakeoff:PlaneLanding
        return <div className="flight-leg" key={leg}>
          <span><Icon size={16} aria-hidden/>{tr(leg==='out'?'去程':'回程')}</span>
          <div><strong>{f[leg+'Flight']||'—'}</strong> {f[leg+'Route']}
            <small>{[f[leg+'Date'],f[leg+'Time'],f[leg+'Zone']].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
      })}
      {(!group.default||i>0)&&<div className="toolbar-actions">
        {(['moveUp','default','disable'] as const).filter(k=>!(k==='moveUp'&&!i||(k==='default'||k==='disable')&&group.default)).map(kind=>
          <Button variant="ghost" key={kind} onPress={()=>preview({kind,id:group.id})}>{tr(changeLabels[kind])}</Button>)}
      </div>}
    </section>)}
    <p>{tr('單組自動套用。多組由辦公室安排，新委託先列待安排。已交辦者保留原班次。')}</p>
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

function FlightForm({editing,groups,preview,cancel}:{editing:GroupFlight|null;groups:GroupFlight[];preview:(change:FlightChange)=>void;cancel:()=>void}){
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
        <legend>{tr(leg==='out'?'去程':'回程')}</legend>
        <FlightInputs leg={leg} flight={editing?.flight}/>
      </fieldset>)}
      <FlightZones/>
      {error&&<p role="alert">{tr(error)}</p>}
      <footer><Button variant="ghost" type="button" onPress={cancel}>{tr('取消')}</Button>
      <Button type="submit">{tr('預覽異動')}</Button></footer>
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
  return <>{(['Flight','Route','Date','Time','Zone'] as const).map(part=>{
          const key = `${leg}${part}` as const
          return <label key={key} className={'flight-'+part}>{tr(flightFields[key])}
            <Input name={key} defaultValue={flight?.[key]} required maxLength={80} list={part==='Zone'?'flight-zones':undefined}
              placeholder={part==='Zone'?'Asia/Taipei':undefined} type={part==='Date'?'date':part==='Time'?'time':'text'}/>
          </label>
        })}</>
}
export function FlightZones(){return <datalist id="flight-zones">{['Asia/Taipei','Asia/Kuala_Lumpur','Asia/Singapore','Asia/Hong_Kong','Asia/Tokyo'].map(zone=><option key={zone}>{zone}</option>)}</datalist>}
