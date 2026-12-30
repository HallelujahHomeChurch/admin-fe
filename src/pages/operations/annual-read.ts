import {registrationRefresh} from '@hallelujahhomechurch/operations-client'
import {retryTime} from './useOfficeCooldown'

type Policy={retryConflict?:boolean;wait?:()=>number;valid?:()=>boolean;limited?:(error:unknown)=>void}

function pause(signal:AbortSignal,ms:number,offline=false){
  signal.throwIfAborted()
  return new Promise<void>((resolve,reject)=>{
    const finish=()=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',finish)
      window.removeEventListener('online',finish)
      if(signal.aborted)reject(signal.reason)
      else resolve()
    }
    const timer=setTimeout(finish,ms)
    signal.addEventListener('abort',finish,{once:true})
    if(offline)window.addEventListener('online',finish,{once:true})
  })
}

export function annualRenewalLead(ttl:number){
  return Math.max(registrationRefresh.renewBeforeMs,Math.min(35000,Math.floor(ttl/2)))
}

export function temporaryReadFailure(error:unknown){
  if(!error||typeof error!=='object')return false
  const {status,name,code}=error as Record<string,unknown>
  return code!=='invalid_response'&&name!=='AbortError'&&(status===502||status===503||status===504||name==='TimeoutError'||
    error instanceof TypeError&&/fetch|network|load failed/i.test(error.message))
}

function retryDelay(error:unknown,failures:number){
  if(!error||typeof error!=='object')return
  const {status,code,name,retryAfter,retryAfterSeconds}=error as Record<string,unknown>
  if(code==='invalid_response'||name==='AbortError')return
  if(status===429)return retryTime(retryAfter??retryAfterSeconds,Date.now())-Date.now()
  if(!temporaryReadFailure(error))return
  return registrationRefresh.delay(failures)+Math.floor(Math.random()*250)
}

// Only for idempotent reads. The owner keeps its existing in-flight guard across
// the backoff, and each attempt obtains its own proof. Never put writes here.
export async function runAnnualRead<T>(owner:AbortSignal,read:(signal:AbortSignal)=>Promise<T>,options:Policy={}):Promise<T>{
  let until=Date.now()+30000
  let signal=AbortSignal.any([owner,AbortSignal.timeout(30000)])
  let failures=0
  let resumed=false
  let retryAt=0
  let limitedUntil=0
  for(;;){
    signal.throwIfAborted()
    if(document.hidden||options.valid?.()===false)throw new DOMException('Read no longer active','AbortError')
    const remaining=until-Date.now()
    if(remaining<=0)throw new DOMException('Read timed out','TimeoutError')
    const sharedWait=options.wait?.()??0
    const delay=Math.max(sharedWait,retryAt-Date.now())
    // A server cooldown can outlast the read. At most one fresh window may
    // open after it; keep the same retry count and cancellation owner.
    if(delay>=remaining&&delay>0&&!resumed&&(sharedWait>=remaining||limitedUntil>=until)){
      resumed=true
      await pause(owner,Math.min(delay,2147483647))
      until=Date.now()+30000
      signal=AbortSignal.any([owner,AbortSignal.timeout(30000)])
      continue
    }
    if(delay>0||!navigator.onLine){
      await pause(signal,Math.min(delay||remaining,remaining),delay<=0)
      continue
    }
    try{
      const value=await read(signal)
      signal.throwIfAborted()
      return value
    }catch(error){
      signal.throwIfAborted()
      if(Date.now()>=until)throw new DOMException('Read timed out','TimeoutError')
      const limited=error&&typeof error==='object'&&'status' in error&&error.status===429
      if(limited)options.limited?.(error)
      // Only the Office roster has a safe fresh-proof conflict retry.
      const conflict=options.retryConflict&&failures===0&&error&&typeof error==='object'&&'status' in error&&error.status===409
      const delay=conflict?0:retryDelay(error,failures)
      if(delay===undefined||failures>=2)throw error
      failures++
      retryAt=Date.now()+delay
      if(limited)limitedUntil=retryAt
    }
  }
}
