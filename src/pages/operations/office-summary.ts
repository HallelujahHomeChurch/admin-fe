import type {WindowProps} from './RegistrationWindows'

type Api=WindowProps['api']
type Result=Awaited<ReturnType<Api['query']>>
type Flight={request:AbortController;result:Promise<Result>;subscribers:Set<AbortSignal>}
const pending=new WeakMap<Api,Flight>()

// Only share concurrent background checks. Interactive disclosure requires
// a check issued after the interaction. Never cache a completed response.
export function monitorSummary(api:Api,signal:AbortSignal){
  signal.throwIfAborted()
  let flight=pending.get(api)
  if (!flight){
    const request=new AbortController()
    const result=api.query({},request.signal)
    flight={request,result,subscribers:new Set()}
    pending.set(api,flight)
  }
  const current=flight
  current.subscribers.add(signal)
  const remove=()=>{
    current.subscribers.delete(signal)
    if(!current.subscribers.size && pending.get(api)===current){
      pending.delete(api)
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
