import { createContext, useContext, useEffect, useState } from 'react'

const actions=['roster','tickets','missing','download','inspect','confirm','fees','summary','ticketDesk'] as const
type Action=typeof actions[number]
type Deadlines=Partial<Record<Action,number>>
export const OfficeCooldowns=createContext<Deadlines|undefined>(undefined)

// Never send an actor ID, request, response or proof to another tab.
const channels=new WeakMap<Deadlines,BroadcastChannel>()
const changed='hhc-office-cooldown'
export function useCooldownChannel(deadlines:Deadlines){
  useEffect(()=>{
    if(!window.BroadcastChannel)return
    const channel=new BroadcastChannel('hhc-annual-cooldown-v1')
    channels.set(deadlines,channel)
    channel.onmessage=({data})=>{
      const action:Action=data?.action
      if(!actions.includes(action)||!Number.isSafeInteger(data.until)||
        data.until<=Date.now()||data.until<= (deadlines[action]??0))return
      deadlines[action]=data.until
      window.dispatchEvent(new Event(changed))
    }
    return ()=>{channels.delete(deadlines);channel.close()}
  },[deadlines])
}

export function retryTime(delay:unknown,now:number){
  const seconds=Number(delay)
  const until=Number.isFinite(seconds) ? now+Math.ceil(seconds)*1000 : Date.parse(String(delay))
  return until>now && Number.isSafeInteger(until)?until:now+15000
}

export function useOfficeCooldown() {
  const session=useContext(OfficeCooldowns)
  const [local]=useState<Deadlines>({})
  const deadlines=session??local
  const [,tick]=useState(0)
  const waiting=(action:Action)=>Math.max(0, Math.ceil(((deadlines[action]??0)-Date.now())/1000))
  const active=Object.values(deadlines).some(d=>d>Date.now())
  useEffect(()=>{
    const refresh=()=>tick(n=>n+1)
    window.addEventListener(changed,refresh)
    const timer=active?setInterval(refresh,1000):undefined
    return ()=>{clearInterval(timer);window.removeEventListener(changed,refresh)}
  },[active])
  function stop(action:Action,error:unknown) {
    if(!error || typeof error!=='object' || !('status' in error) || error.status!==429) return false
    const delay=('retryAfter' in error ? error.retryAfter : undefined) ??
      ('retryAfterSeconds' in error ? error.retryAfterSeconds : undefined)
    const until=Math.max(deadlines[action]??0,retryTime(delay,Date.now()))
    deadlines[action]=until
    channels.get(deadlines)?.postMessage({action,until})
    window.dispatchEvent(new Event(changed))
    return true
  }
  return {waiting,stop}
}
