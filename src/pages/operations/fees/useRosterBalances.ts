import {useContext,useLayoutEffect,useState} from 'react'
import {AnnualWorkspace} from '../annual-context'
import type {OfficeTable} from '../office-rows'
import {stillReadable} from '../useOfficeAccess'
import {OfficeLedger} from './posting'
import {active,ledger,readScopes,sameAccess} from './ledger'

// Use only the scoped office reader. Keep no amounts, entries or aliases on the roster.
export function useRosterBalancesState(table:OfficeTable,overview:boolean){
  const {billingEvent:event,fees}=useContext(AnnualWorkspace)
  const access=useContext(OfficeLedger)
  const [statuses,setStatuses]=useState<Map<string,string>>()
  const [loading,setLoading]=useState(false)
  const enabled=!!(overview&&fees&&event?.authorityId&&access&&table.view==='roster'&&event.eventId===table.eventId&&
    stillReadable(event,table,{authorityId:event.authorityId,assignmentId:event.assignmentId}))
  const api=access?.api,client=access?.client
  useLayoutEffect(()=>{
    setStatuses(undefined)
    if(!enabled||!event||!api||!client){setLoading(false);return}
    setLoading(true)
    const controller=new AbortController()
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])
    let timer:ReturnType<typeof setTimeout>|undefined
    const clear=()=>{controller.abort();setStatuses(undefined);setLoading(false)}
    const load=async()=>{
      const scope=(await readScopes(api,signal,true)).find(s=>sameAccess(event,s))
      if(!scope||signal.aborted||!active(table.until))return
      const view=await ledger(client,scope,signal,undefined,api)
      if(signal.aborted||document.hidden||view.status==='stale'||!active(view.expiresAt)||!active(table.until))return
      const values=new Map<string,string>()
      for(const row of view.rows)values.set(row.code,view.blockers.length?'待核對':view.status==='draft'?'待試算':
        row.balance>0?'待補款':row.balance<0?'待退款':'已結清')
      setStatuses(values)
      const deadline=Math.min(Date.parse(table.until),Date.parse(view.expiresAt))
      timer=setTimeout(clear,Math.min(2147483647,deadline-Date.now()))
    }
    void load()
      .catch(()=>{/* Never infer a balance or fall back to a broader API. */})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    document.addEventListener('visibilitychange',clear)
    return ()=>{controller.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',clear)}
  },[api,client,enabled,event,table])
  return {statuses:enabled?statuses:undefined,loading:enabled&&loading}
}

export function useRosterBalances(table:OfficeTable,overview:boolean){
  return useRosterBalancesState(table,overview).statuses
}
