import {temporaryReadFailure} from './annual-read'
import type {WindowProps} from './RegistrationWindows'

type Api=WindowProps['api']
export const permissionInterval=30_000
export const permissionTimeout=10_000

// One schedule per authenticated client. Late subscribers join the next tick.
const schedules=new WeakMap<Api,{listeners:Set<()=>void>;timer:ReturnType<typeof setInterval>}>()
export function watchPermissions(api:Api,poll:()=>void){
  let group=schedules.get(api)
  if(!group){
    const listeners=new Set<()=>void>()
    const timer=setInterval(()=>{
      if(!document.hidden)[...listeners].forEach(check=>check())
    },permissionInterval)
    group={listeners,timer}
    schedules.set(api,group)
  }
  const owner=group
  owner.listeners.add(poll)
  return ()=>{
    owner.listeners.delete(poll)
    if(!owner.listeners.size&&schedules.get(api)===owner){
      clearInterval(owner.timer)
      schedules.delete(api)
    }
  }
}

// Only repeat a read, under the caller's original deadline and cooldown.
export async function checkPermission<T>(signal:AbortSignal,read:()=>Promise<T>,available:()=>boolean){
  for(const delay of [300,1200,3000]){
    try{return await read()}catch(error){
      if(!temporaryReadFailure(error)||!error||typeof error!=='object'||'retryAfter' in error&&error.retryAfter||
        'retryAfterSeconds' in error&&error.retryAfterSeconds)throw error
      await pauseRead(delay,signal)
      if(!available())throw error
    }
  }
  return read()
}

type Result=Awaited<ReturnType<Api['query']>>
type Flight={request:AbortController;result:Promise<Result>;subscribers:Set<AbortSignal>}
const pending=new WeakMap<Api,Flight>()

// Background checks can join an in-flight interaction. Disclosure requires
// a check issued after the interaction. Never cache a completed response.
export function monitorSummary(api:Api,signal:AbortSignal,fresh=false){
  signal.throwIfAborted()
  let flight=pending.get(api)
  if (fresh||!flight){
    const request=new AbortController()
    const result=checkPermission(request.signal,()=>api.query({},request.signal),()=>!document.hidden)
    flight={request,result,subscribers:new Set()}
    pending.set(api,flight)
  }
  const current=flight
  current.subscribers.add(signal)
  const remove=()=>{
    current.subscribers.delete(signal)
    if(!current.subscribers.size){
      if(pending.get(api)===current)pending.delete(api)
      current.request.abort()
    }
  }
  signal.addEventListener('abort',remove,{once:true})
  return current.result.finally(()=>{
    signal.removeEventListener('abort',remove)
    if(pending.get(api)===current)pending.delete(api)
  })
}

export function pauseRead(ms:number,signal:AbortSignal){
  return new Promise<void>((resolve,reject)=>{
    signal.throwIfAborted()
    const abort=()=>{clearTimeout(timer);reject(signal.reason)}
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms)
    signal.addEventListener('abort',abort,{once:true})
  })
}
