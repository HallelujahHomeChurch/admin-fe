import {runAnnualRead} from '../annual-read'
import {useOfficeCooldown} from '../useOfficeCooldown'
import {useContext,useEffectEvent,useLayoutEffect,useState} from 'react'
import {AnnualWorkspace} from '../annual-context'
import type {OfficeTable} from '../office-rows'
import {stillReadable} from '../useOfficeAccess'
import {OfficeLedger} from './posting'
import {active,ledger,readScopes,sameAccess} from './ledger'

// Use only the scoped office reader. Keep no amounts, entries or aliases on the roster.
export function useRosterBalancesState(table:OfficeTable,overview:boolean){
  const {billingEvent:event,fees}=useContext(AnnualWorkspace)
  const access=useContext(OfficeLedger)
  const {waiting,stop}=useOfficeCooldown()
  const cooling=useEffectEvent(()=>waiting('fees')*1000)
  const limited=useEffectEvent((e:unknown)=>stop('fees',e))
  const [statuses,setStatuses]=useState<Map<string,string>>()
  const [loading,setLoading]=useState(false)
  const [failed,fail]=useState(false)
  const [attempt,reload]=useState(0)
  const enabled=!!(overview&&fees&&event?.authorityId&&access&&table.view==='roster'&&event.eventId===table.eventId&&
    stillReadable(event,table,{authorityId:event.authorityId,assignmentId:event.assignmentId}))
  const api=access?.api,client=access?.client
  useLayoutEffect(()=>{
    fail(false)
    setStatuses(undefined)
    if(!enabled||!event||!api||!client){setLoading(false);return}
    setLoading(true)
    const controller=new AbortController()
    let timer:ReturnType<typeof setTimeout>|undefined
    const clear=()=>{controller.abort();setStatuses(undefined);fail(false);setLoading(false)}
    const load=async(signal:AbortSignal)=>{
      const scope=(await readScopes(api,signal,true)).find(s=>sameAccess(event,s))
      if(!scope||signal.aborted||!active(table.until))return
      const view=await ledger(client,scope,signal,undefined,api)
      if(signal.aborted||document.hidden||view.status==='stale'||!active(view.expiresAt)||!active(table.until))return
      const values=new Map<string,string>()
      for(const row of view.rows)values.set(row.code,view.blockers.length?'待核對':
        row.balance>0?'待補款':row.balance<0?'待退款':'已結清')
      setStatuses(values)
      const deadline=Math.min(Date.parse(table.until),Date.parse(view.expiresAt))
      timer=setTimeout(clear,Math.min(2147483647,deadline-Date.now()))
    }
    void runAnnualRead(controller.signal,load,{
      wait:cooling,valid:()=>active(table.until),limited,
    })
      .catch(()=>{if(!controller.signal.aborted&&active(table.until))fail(true)})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    document.addEventListener('visibilitychange',clear)
    return ()=>{controller.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',clear)}
  },[api,client,enabled,event,table,attempt])
  return {statuses:enabled?statuses:undefined,loading:enabled&&loading,retry:enabled&&failed?()=>reload(n=>n+1):undefined}
}
