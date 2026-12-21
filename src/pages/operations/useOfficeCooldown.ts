import { createContext, useContext, useEffect, useState } from 'react'

type Action='roster'|'tickets'|'missing'|'download'|'inspect'|'confirm'|'fees'
type Deadlines=Partial<Record<Action,number>>
export const OfficeCooldowns=createContext<Deadlines|undefined>(undefined)

// The Account SDK returns Retry-After as a string. Operations can omit
// that header. In that case use a short local pause and never retry a write.
export function useOfficeCooldown() {
  const session=useContext(OfficeCooldowns)
  const [local]=useState<Deadlines>({})
  const deadlines=session??local
  const [,tick]=useState(0)
  const waiting=(action:Action)=>Math.max(0, Math.ceil(((deadlines[action]??0)-Date.now())/1000))
  const active=Object.values(deadlines).some(d=>d>Date.now())
  useEffect(()=>{
    if (!active) return
    const timer=setInterval(()=>tick(n=>n+1),1000)
    return ()=>clearInterval(timer)
  },[active])
  function stop(action:Action,error:unknown) {
    if(!error || typeof error!=='object' || !('status' in error) || error.status!==429) return false
    const delay=('retryAfter' in error ? error.retryAfter : undefined) ??
      ('retryAfterSeconds' in error ? error.retryAfterSeconds : undefined)
    const seconds=Number(delay)
    const now=Date.now()
    const until=Number.isFinite(seconds) && seconds>0 ? now+Math.ceil(seconds)*1000 : Date.parse(String(delay))
    deadlines[action]=until>now && Number.isFinite(until)?until:now+15000
    tick(n=>n+1)
    return true
  }
  return {waiting,stop}
}
