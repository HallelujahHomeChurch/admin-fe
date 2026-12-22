import { useStaffCopy } from '../../preferences/staff-copy'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@hallelujahhomechurch/ui'
import type {WindowProps} from './RegistrationWindows'
import type {AnnualEvent} from './EditDeadline'
import type {FollowUp} from './office-rows'
import {registrationId} from './registration-receipts'

export function TicketTracking({record,event,api,reload}:{record:FollowUp;event:AnnualEvent;api:WindowProps['api'];reload:()=>void}){
  const tr = useStaffCopy()

  const [error,report]=useState(false),[busy,working]=useState(false)
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  if(record.outcome==='resolved')return null
  async function save(){
    if(error||active.current||document.hidden||!event.authorityId)return
    const {eventId,eventVersion,authorityId,assignmentId}=event
    const {bookingId,trackingVersion,revision}=record
    const body={eventId,eventVersion,authorityId,assignmentId,bookingId,trackingVersion,revision,action:'track' as const,outcome:'resolved' as const}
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
  return <section className="annual-case">
    <p>{tr("請先核對原訂單與異動內容。確認後不會變更機票、報名或傳送通知。")}</p>
    {error?<><p role="alert">{tr("無法確認結果，請重新查詢。")}</p><Button onPress={reload}>{tr("重新查詢")}</Button></>:
      <Button isDisabled={busy} onPress={save}>{tr("確認已處理")}</Button>}
  </section>
}
