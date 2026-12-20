import { useStaffCopy } from '../../preferences/staff-copy'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {WindowProps} from './RegistrationWindows'
import type {AnnualEvent} from './EditDeadline'
import type {FollowUp} from './office-rows'
import {registrationId} from './registration-receipts'
import {taipei} from './registration-time'

export function TicketTracking({record,event,api,reload}:{record:FollowUp;event:AnnualEvent;api:WindowProps['api'];reload:()=>void}){
  const tr = useStaffCopy()

  const [outcome,set]=useState<NonNullable<FollowUp['outcome']>>('office')
  const [value,change]=useState(''),[error,report]=useState(false),[busy,working]=useState(false)
  const when=Date.parse(value+':00+08:00')
  const valid=outcome==='resolved'||when>Date.now()&&when<=Date.parse(event.endsAt)
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  async function save(){
    if(!valid||active.current||document.hidden||!event.authorityId)return
    const {eventId,eventVersion,authorityId,assignmentId}=event
    const {bookingId,trackingVersion,revision}=record
    const body={eventId,eventVersion,authorityId,assignmentId,bookingId,trackingVersion,revision,action:'track' as const,outcome,
      ...(outcome==='resolved'?{}:{followAt:new Date(when).toISOString()})}
    const controller=new AbortController()
    active.current=controller
    working(true)
    try{
      const send=api.agent as unknown as (request:typeof body,signal:AbortSignal)=>Promise<{revision:string}>
      const result=await send(body,controller.signal)
      if(!registrationId(result.revision)||result.revision===revision)throw Error()
      if(!controller.signal.aborted)reload()
    }catch{if(!controller.signal.aborted)report(true)}
    finally{if(!controller.signal.aborted)working(false);active.current=null}
  }
  return <details><summary>{tr("出票後追蹤 · {0}", record.outcome==='resolved' ? tr("已處理") : record.followAt ? tr(record.outcome==='member'?'等本人 {0}':'等辦公室 {0}', taipei(record.followAt,tr.locale)) : tr("尚無紀錄"))}</summary>
    <p>{tr("只記錄追蹤進度，不會變更機票、報名或傳送通知。")}</p>
    {error?<><p role="alert">{tr("無法確認結果，請重新查詢。")}</p><Button onPress={reload}>{tr("重新查詢")}</Button></>:
      <fieldset disabled={busy}>
        <label className="operations-field">{tr("處理進度")}<select value={outcome} onChange={e=>set(e.target.value as typeof outcome)}>
          <option value="office">{tr("等辦公室處理")}</option><option value="member">{tr("等本人回覆")}</option><option value="resolved">{tr("已處理")}</option>
        </select></label>
        {outcome!=='resolved'&&<label className="operations-field">{tr("下次追蹤（台灣時間）")}<input type="datetime-local" value={value} onChange={e=>change(e.target.value)}/></label>}
        <Button isDisabled={!valid||busy} onPress={save}>{tr("儲存追蹤")}</Button>
      </fieldset>}
  </details>
}
