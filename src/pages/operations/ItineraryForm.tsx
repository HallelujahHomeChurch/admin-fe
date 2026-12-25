import { useState } from 'react'
import { Button, Checkbox, Input } from '@hallelujahhomechurch/ui'
import {TicketPicker,TicketPlatform} from './TicketSelectors'
import { useStaffCopy } from '../../preferences/staff-copy'
import { FlightInputs, FlightZones } from './TicketFlights'
import { flightLabel, type GroupFlight } from './ticket-flight'
import type { Change, Leg, Traveler } from './itinerary'
import { identifier, platformName } from './ticket-draft'
import { today } from './fees/statement'

type Props = {people:Traveler[];groups:GroupFlight[];save:(people:Change[])=>void;cancel:()=>void;busy:boolean}
const directions = ['out','back'] as const

export function ItineraryForm({people,groups,save,cancel,busy}:Props){
  const tr=useStaffCopy()
  const [error,fail]=useState('')
  const batch=people.length>1
  const allowed=directions.filter(d=>!batch||people.every(p=>!p[d]))
  const [selected,setSelected]=useState<Leg['direction'][]>(()=>allowed.slice(0,1))
  const [templates,setTemplates]=useState({out:'manual',back:'manual'})
  const [platform,setPlatform]=useState(()=>({out:people.length===1?people[0].legs?.find(l=>l.direction==='out')?.platform:'',back:people.length===1?people[0].legs?.find(l=>l.direction==='back')?.platform:''}))
  const active=allowed.filter(d=>selected.includes(d))
  return <div className="annual-flight-manager">
    <form className="annual-query flight-editor" autoComplete="off" onChange={()=>fail('')} onSubmit={e=>{
      e.preventDefault()
      if(!active.length||busy)return
      const data=new FormData(e.currentTarget)
      const value=(key:string)=>String(data.get(key)??'').trim()
      for(const d of active){
        if(value(d+'platform')&&!platformName.test(value(d+'platform')))return fail('購票平台名稱須以文字或數字開頭，最多 48 字，請檢查特殊符號。')
        if(people.some((_,i)=>['ticket','booking'].some(k=>value(d+k+i)&&!identifier.test(value(d+k+i)))))return fail('請核對訂位代號及電子票號格式。')
        try{
          if(!value(d+'Zone').includes('/'))throw Error()
          new Intl.DateTimeFormat('en',{timeZone:value(d+'Zone')})
        }catch{return fail('請填寫正確時區，例如 Asia/Taipei。')}
      }
      save(people.map(({entryId,subjectId,revision},i)=>({
        entryId,subjectId,revision,legs:active.map(direction=>{
          const field=(key:string)=>value(direction+key)
          return {direction,date:field('Date'),time:field('Time'),zone:field('Zone'),route:field('Route'),flight:field('Flight'),
            bookingCode:field('booking'+i)||undefined,ticketNumber:field('ticket'+i)||undefined,
            platform:field('platform')||undefined,purchaseDate:field('purchaseDate')||undefined}
        })
      })))
    }}>
      <p>{people.map(p=>p.name+' · '+p.code).join('、')}</p>
      {allowed.map(d=>{
        const old=batch?undefined:people[0].legs?.find(l=>l.direction===d)
        const template=groups.find(g=>g.id===templates[d])
        const flight=template?.flight??(old?{[d+'Date']:old.date,[d+'Time']:old.time,[d+'Zone']:old.zone,[d+'Route']:old.route,[d+'Flight']:old.flight}:undefined)
        const checked=active.includes(d)
        return <div key={d}>
          <label><Checkbox checked={checked} onChange={e=>setSelected(e.target.checked?[...selected,d]:selected.filter(v=>v!==d))}/>{tr(d==='out'?'去程':'回程')}</label>
          <fieldset hidden={!checked} disabled={!checked||busy} style={!checked?{display:'none'}:undefined}>
            {groups.length>0&&<TicketPicker label={tr('選擇航班')} disabled={!checked||busy} value={templates[d]} choose={id=>setTemplates({...templates,[d]:id})}
              items={[{id:'manual',label:tr('其他（自行輸入）')},...groups.map(g=>({id:g.id,label:flightLabel(g)}))]}/>}
            <FlightInputs key={templates[d]} leg={d} flight={flight}/>
            <label>{tr('購票日期')}<Input type="date" name={d+'purchaseDate'} max={today()} defaultValue={old?.purchaseDate}/></label>
            <TicketPlatform disabled={!checked||busy} value={platform[d]} change={value=>setPlatform({...platform,[d]:value})}/>
            <input type="hidden" name={d+'platform'} value={platform[d]??''}/>
            {people.map((p,i)=><fieldset className="flight-Zone" key={p.subjectId}>
              <legend>{p.name} · {p.code}</legend>
              <label>{tr('航空公司訂位代號（PNR）')}<Input name={d+'booking'+i} maxLength={64} defaultValue={old?.bookingCode}/></label>
              <label>{tr('電子機票編號')}<Input name={d+'ticket'+i} maxLength={64} defaultValue={old?.ticketNumber}/></label>
            </fieldset>)}
          </fieldset>
        </div>
      })}
      <FlightZones/>
      {error&&<p role="alert">{tr(error)}</p>}
      <footer><Button type="button" variant="ghost" isDisabled={busy} onPress={cancel}>{tr('取消')}</Button>
        <Button type="submit" isDisabled={busy||!active.length}>{tr('儲存')}</Button></footer>
    </form>
  </div>
}
