import { useRef, useState, useEffect } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { taipei } from './registration-time'

export type AnnualEvent=RegistrationWindowSummary & {
  canPreviewAlignment?:boolean;canSetStayDeadline?:boolean;stayChangeUntil?:string;roomsEnabled?:boolean
}
export function StayDeadline({event,api,done}:{event:AnnualEvent;api:WindowProps['api'];done:(message:string)=>void}) {
  const [value,set]=useState(''), [message,tell]=useState('')
  const [confirm,show]=useState(false),[busy,working]=useState(false)
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  const time=Date.parse(value+':00+08:00')
  const valid=Number.isFinite(time)&&time>Date.now()&&time>=Date.parse(event.closesAt)&&time<=Date.parse(event.endsAt)
  const {eventId,eventVersion,controlVersion,authorityId}=event
  async function save(){
    if(!valid||!controlVersion||!authorityId||!event.globalAdmin||!event.canSetStayDeadline||active.current||document.hidden)return
    const controller=new AbortController()
    active.current=controller
    working(true)
    try{
      // 1.1.82's agent forwards the command verbatim on this same guarded
      // endpoint. Older servers never advertise this action.
      const command={eventId,eventVersion,authorityId,controlVersion,action:'stayDeadline' as const,stayChangeUntil:new Date(time).toISOString()}
      const send=api.agent as unknown as (body:typeof command,signal:AbortSignal)=>Promise<{stayChangeUntil:string}>
      const result=await send(command,controller.signal)
      if(controller.signal.aborted)return
      if(Date.parse(result.stayChangeUntil)!==time)throw Error()
      done('已更新住宿修改期限。')
    }catch{if(!controller.signal.aborted)tell('未能確認設定結果，請重新讀取場次。')}
    finally{active.current=null;if(!controller.signal.aborted)working(false)}
  }
  return <details><summary>住宿修改期限 · {event.stayChangeUntil?taipei(event.stayChangeUntil):'尚未設定'}</summary>
    <p>截止後本人及受託人仍可查看。待審申請保留，同工可繼續安排房間。</p>
    {event.canSetStayDeadline&&event.globalAdmin&&<>
      <label className="operations-field">住宿修改截止（台灣時間）<input type="datetime-local" value={value} disabled={busy} onChange={e=>{show(false);set(e.target.value)}}/></label>
      {value&&!valid&&<p role="alert">請設定在未來、新報名截止後或同時，且不晚於場次結束。</p>}
      {valid&&confirm?<><p>全場將於 {taipei(new Date(time).toISOString())} 停止自行修改住宿。{event.stayChangeUntil&&Date.parse(event.stayChangeUntil)<=Date.now()?'這會重新開放全場修改。':''}不調整報名及補件時間。</p>
        <Button isDisabled={busy||!!message} onPress={save}>確認設定住宿期限</Button>
        <Button variant="secondary" isDisabled={busy} onPress={()=>show(false)}>取消</Button></>:<Button isDisabled={!valid||!!message} onPress={()=>show(true)}>預覽影響</Button>}
    </>}{message&&<p role="alert">{message}</p>}
  </details>
}
