import { Plane } from 'lucide-react'
import { Button } from '@hallelujahhomechurch/ui'
import { itinerary,type flightSettings,type FlightChange,type GroupFlight,type SegmentOption } from './ticket-flight'
import { TicketFlights } from './TicketFlights'
import { FlightManager, Summary } from './FlightManager'
import type { Passenger } from './ticket-tools'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useEffect, useEffectEvent, useState } from 'react'
import {registrationFailureStatus,registrationId} from './registration-receipts'
import {useVisibleOffice} from './office-session'
import {Sheet} from './AnnualGrid'

type FlightRows=Passenger[]
type FlightDesk={flightSegments?:SegmentOption[];usedSegments?:string[];until:string;flightChangesEnabled?:boolean;flightGroups?:GroupFlight[];rows:FlightRows;ticketRevision?:string;flightRevision?:string}

export function FlightToolbar({desk,blocked,loading,failed,wait,read,reload,preview,deny,draft,conflict,discard}:{
  discard:()=>void
  desk?:FlightDesk;blocked:boolean;loading:boolean;failed:boolean;wait:number
  read:(signal:AbortSignal)=>Promise<ReturnType<typeof flightSettings>>;reload:()=>void
  preview:(change:FlightChange,codes?:string[])=>void;deny:()=>void;draft?:FlightChange;conflict?:boolean
}){
  const tr=useStaffCopy()
  const [open,show]=useState(!!draft)
  const [settings,save]=useState<ReturnType<typeof flightSettings>>()
  const [error,fail]=useState(false)
  const [attempt,retry]=useState(0)
  const visible=useVisibleOffice()
  const fetchSettings=useEffectEvent(async(signal:AbortSignal)=>{
    try{
      const result=await read(signal)
      if(!signal.aborted&&visible())save(result)
    }catch(reason){
      if(signal.aborted)return
      if([401,403].includes(registrationFailureStatus(reason)))deny()
      else fail(true)
    }
  })
  const full=!!desk
  useEffect(()=>{
    if(full||blocked)return
    const controller=new AbortController()
    const timer=setTimeout(()=>void fetchSettings(controller.signal),0)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[full,blocked,attempt])
  useEffect(()=>{
    if(!settings)return
    const timer=setTimeout(()=>{save(undefined);fail(true)},Date.parse(settings.until)-Date.now())
    return ()=>clearTimeout(timer)
  },[settings])
  if(desk&&settings)save(undefined)
  const source=desk??settings
  if(source?.flightChangesEnabled===false)return null
  const groups=source?.flightGroups
  const segments=source?.flightSegments
  const label=tr(!segments&&groups?.length===0?'新增航班':'管理航班')
  const complete=desk&&!failed&&registrationId(desk.ticketRevision)&&registrationId(desk.flightRevision)&&
    desk.flightChangesEnabled===true&&Date.parse(desk.until)>Date.now()
  const ready=complete&&!loading&&!blocked&&!wait
  return <>
    <Button variant="secondary" aria-label={label} aria-haspopup="dialog" isDisabled={blocked}
      onPress={()=>{if(visible())show(true)}}>
      <Plane size={16} aria-hidden/><span className="annual-tool-label">{label}</span>
    </Button>
    {open&&!blocked&&<Sheet title={tr('管理航班')} close={()=>{show(false);discard()}}>
      {!groups&&(error||full?<p role="alert">{tr('無法載入航班設定。')}
        <Button variant="ghost" isDisabled={!!wait} onPress={()=>{if(full)reload();else{fail(false);retry(n=>n+1)}}}>{tr('重新載入')}</Button>
      </p>:<p role="status">{tr('載入航班中…')}</p>)}
      {groups&&(failed||desk&&!complete)&&!loading&&<p role="alert">{tr('無法載入航班人數。')}
        <Button variant="ghost" isDisabled={!!wait} onPress={reload}>{tr('重新載入')}</Button>
      </p>}
      {groups&&conflict&&<p role="alert">{tr('航班設定已變更，請核對最新版後重新預覽。')} {groups.map(g=>g.name+' · '+itinerary(g.flight)).join('、')}</p>}
      {segments&&!desk?<div className="segment-manager">
        {segments.map(option=><div className="segment-row" key={option.id}>
          <div><strong>{tr(option.direction==='out'?'去程':'回程')}</strong><Summary option={option}/></div>
        </div>)}
        {!failed&&<p role="status">{tr('人數待載入')}</p>}
      </div>:segments?<div inert={!ready}>
        <FlightManager restore={draft} key={desk?.flightRevision} segments={segments} rows={desk?.rows??[]} used={desk?.usedSegments??[]}
          save={(change,codes)=>{if(ready)preview(change,codes)}}/>
      </div>:groups&&<TicketFlights panel groups={groups} rows={complete?desk.rows:undefined} draft={draft}
        revision={desk&&[desk.ticketRevision,desk.flightRevision].join('/')}
        preview={ready?change=>{show(false);preview(change)}:undefined}/>}
    </Sheet>}
  </>
}
