import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {useOnlineCopy} from './online-copy'

const pending=(state:OnlineBulletinState|null)=>['queued','converting','validating'].includes(state?.conversion?.status??'')

export function SimplifiedDraftControls({state,disabled,onQueue}:{state:OnlineBulletinState;disabled:boolean;onQueue:(target:OnlineBulletinState|null)=>Promise<unknown>}) {
  const {cmsApi}=useAuth(),c=useOnlineCopy()
  const [target,setTarget]=useState<OnlineBulletinState|null>(null),[loaded,setLoaded]=useState(false),[error,setError]=useState(false),[retry,setRetry]=useState(0),[working,setWorking]=useState(false)
  const lock=useRef(false)
  useEffect(()=>{
    setLoaded(false);setError(false)
    return startBoundedPolling({poll:async signal=>{
      try{
        const next=await cmsApi.onlineBulletins.getOnlineBulletinState({issueId:state.issueId,series:'general',contentLocale:'zh-Hans'},signal)
        if(!signal.aborted){setTarget(next);setLoaded(true)}
        return pending(next)
      }catch(reason){
        if(typeof reason==='object'&&reason!==null&&'status' in reason&&reason.status===404){if(!signal.aborted){setTarget(null);setLoaded(true)};return false}
        throw reason
      }
    },onError:()=>setError(true),onTimeout:()=>setError(true)})
  },[cmsApi.onlineBulletins,state.issueId,state.version,state.canonicalVersion,retry])
  async function queue(){
    if(lock.current)return
    lock.current=true;setWorking(true)
    try{await onQueue(target)}finally{lock.current=false;setWorking(false);setRetry(value=>value+1)}
  }
  const failed=target?.conversion?.status==='failed'&&!target.derivation?.stale
  return <section className="online-conversion" aria-label={c.simplified}>
    <strong>{c.simplified}</strong>
    {error?<div role="alert">{c.conversionLoadError}<Button size="sm" variant="outline" onPress={()=>setRetry(value=>value+1)}>{c.retry}</Button></div>:<>
      <p className="online-field-hint">{!loaded?c.loading:pending(target)?c.converting:failed?c.conversionFailed:target?.derivation?.stale?c.sourceStale:c.conversionHint}</p>
      <Button variant="outline" isDisabled={!loaded||disabled||working||pending(target)||!state.confirmed||!state.local||state.layout?.status!=='ready'} onPress={()=>void queue()}>{failed?c.retryConversion:target?.local?c.updateSimplified:c.generateSimplified}</Button>
    </>}
    {target?.documentId&&<Link to={`/content/bulletins/${state.issueId}/online/general/zh-Hans`}>{c.openSimplified}</Link>}
  </section>
}
