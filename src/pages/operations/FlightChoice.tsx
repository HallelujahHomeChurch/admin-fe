import { useRef, useState } from 'react'
import { Check, ChevronDown, Pencil } from 'lucide-react'
import { useStaffCopy } from '../../preferences/staff-copy'
import { Airline } from './TicketFlights'
import type { Leg } from './itinerary'
import type { SegmentOption } from './ticket-flight'

function routeName(route:string,tr:(s:string)=>string) {
  const city=(code:string)=>code==='TPE'?tr('台北')+' TPE':code==='KUL'?tr('吉隆坡')+' KUL':code
  return route.replace(/^([A-Z]{3})\s*(?:-|→)\s*([A-Z]{3})$/,(_,a,b)=>city(a)+' → '+city(b))
}

function Summary({leg,airline,star}:{leg:Leg;airline?:string;star?:boolean}) {
  const tr=useStaffCopy()
  const date=new Date(leg.date+'T00:00:00')
  return <span className="flight-summary">
    <span><Airline number={leg.flight} name={airline}/> <strong>{leg.flight}</strong>{star&&<small>{tr('預設')}</small>}</span>
    <span><b>{leg.time}</b> <time dateTime={leg.date}>{leg.date} {Number.isFinite(+date)&&tr(['週日','週一','週二','週三','週四','週五','週六'][date.getDay()])}</time></span>
    <span>{routeName(leg.route,tr)}</span>
  </span>
}

export function FlightChoice({leg,options,selected,manual,edit,choose,disabled}:{
  leg:Leg;options:SegmentOption[];selected?:string;manual:boolean;edit:()=>void
  choose:(patch:Partial<Leg>)=>void;disabled?:boolean
}){
  const tr=useStaffCopy()
  const [open,setOpen]=useState(false)
  const [query,search]=useState('')
  const trigger=useRef<HTMLButtonElement>(null)
  const current=options.find(s=>s.id===selected)
  const direction=tr(leg.direction==='out'?'去程':'回程')
  const normalize=(s:string)=>s.toLowerCase().replace(/\s/g,'')
  const matches=options.filter(s=>normalize([s.flight,s.airline,tr(s.airline),s.route,routeName(s.route,tr),s.time,s.date].join(' ')).includes(normalize(query)))
    .sort((a,b)=>Number(b===current)-Number(a===current)||Number(b.default)-Number(a.default)||(a.date+a.time).localeCompare(b.date+b.time))
  function close(){
    setOpen(false)
    search('')
    trigger.current?.focus()
  }
  return <div className="ticket-leg-span flight-choice" onKeyDown={e=>{
    if(!open)return
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
    const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.flight-options button'))
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const i=buttons.indexOf(e.target as HTMLButtonElement)
      buttons[e.key==='ArrowDown'?(i+1)%buttons.length:i<=0?buttons.length-1:i-1]?.focus()
    }
  }}>
    <button type="button" ref={trigger} className="flight-trigger" aria-label={manual||!leg.flight?undefined:[direction,leg.flight,leg.date,leg.time,leg.route].join(' · ')} aria-expanded={open} disabled={disabled}
      name={manual?undefined:leg.direction+'Flight'}
      onClick={()=>open?close():setOpen(true)}>
      {manual||!leg.flight?<span>{tr('選擇航班')} · {direction}</span>:
        <Summary leg={leg} airline={current?.airline} star={current?.default}/>}
      <ChevronDown size={18} aria-hidden/>
    </button>
    {open&&<div className="flight-options">
      <input type="search" autoFocus aria-label={direction+' · '+tr('搜尋航班')} value={query}
        placeholder={tr('搜尋班號、航空公司或城市')} onChange={e=>search(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){
          e.preventDefault()
          if(matches.length===1)e.currentTarget.parentElement?.querySelector('button')?.click()
        }}}/>
      {!matches.length&&<p>{tr('沒有符合的選項')}</p>}
      {matches.map(s=><button type="button" key={s.id} aria-pressed={current===s} onClick={()=>{
        close()
        const {date,time,zone,flight,route}=s
        choose({date,time,zone,flight,route})
      }}>
        <Summary leg={s} airline={s.airline} star={s.default}/>
        {current===s&&<Check size={16} aria-hidden/>}
      </button>)}
      <button type="button" onClick={()=>{close();edit()}}><Pencil size={15} aria-hidden/>{tr('手動輸入其他航班')}</button>
    </div>}
  </div>
}
