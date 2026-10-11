import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Button} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {useOnlineCopy} from './online-copy'
import {ReviewIssueList} from './ReviewIssueList'

const pending=(state:OnlineBulletinState|null)=>['queued','converting','validating'].includes(state?.conversion?.status??'')||['queued','validating'].includes(state?.layout?.status??'')

export function SimplifiedDraftControls({state,disabled,onQueue,onSelect,onSourcePage}:{state:OnlineBulletinState;disabled:boolean;onQueue:(target:OnlineBulletinState|null)=>Promise<unknown>;onSelect?:(id:string,sentenceId?:string,blockId?:string)=>void;onSourcePage?:(page:number)=>void}) {
  const {cmsApi}=useAuth(),c=useOnlineCopy()
  const [target,setTarget]=useState<OnlineBulletinState|null>(null),[loaded,setLoaded]=useState(false),[error,setError]=useState(false),[timedOut,setTimedOut]=useState(false),[retry,setRetry]=useState(0),[working,setWorking]=useState(false)
  const lock=useRef(false)
  const sourceReady=Boolean(state.local)&&state.layout?.status==='ready'&&(state.confirmed||state.local?.reviewIssues?.length===0&&Boolean(state.local.document.layoutManifest.layoutValidationHash))&&!state.incomingRevision
  useEffect(()=>{
    setLoaded(false);setError(false);setTimedOut(false)
    return startBoundedPolling({poll:async signal=>{
      try{
        const next=await cmsApi.onlineBulletins.getOnlineBulletinState({issueId:state.issueId,series:'general',contentLocale:'zh-Hans'},signal)
        if(!signal.aborted){setTarget(next);setLoaded(true)}
        return pending(next)||sourceReady&&Boolean(next.derivation?.stale)
      }catch(reason){
        if(typeof reason==='object'&&reason!==null&&'status' in reason&&reason.status===404){if(!signal.aborted){setTarget(null);setLoaded(true)};return sourceReady}
        throw reason
      }
    },onError:()=>setError(true),onTimeout:()=>setTimedOut(true)})
  },[cmsApi.onlineBulletins,state.issueId,state.version,state.canonicalVersion,sourceReady,retry])
  async function queue(){
    if(lock.current)return
    lock.current=true;setWorking(true)
    try{await onQueue(target)}finally{lock.current=false;setWorking(false);setRetry(value=>value+1)}
  }
  const failed=target?.conversion?.status==='failed'&&!target.derivation?.stale
  const layoutFailed=target?.conversion?.status==='review_ready'&&target.layout?.status==='failed'&&!target.derivation?.stale&&!target.incomingRevision
  const legacyIncoming=Boolean(target?.incomingRevision)
  const recovery=timedOut&&sourceReady&&!pending(target)&&(!target?.local||target.derivation?.stale)
  const status=!loaded?c.loading:state.incomingRevision?c.waitingComparison:!sourceReady?c.waitingTraditional:pending(target)?c.converting:failed||layoutFailed?c.conversionFailed:recovery?c.updateSimplified:!target?.local||target.derivation?.stale?c.automaticSimplified:c.simplifiedReady
  return <section className="online-conversion" aria-label={c.simplified}>
    <div className="online-conversion-summary"><h2>{c.simplified}</h2><p role="status">{status}</p></div>
    {error?<div role="alert">{c.conversionLoadError}<Button size="sm" variant="outline" onPress={()=>setRetry(value=>value+1)}>{c.retry}</Button></div>:<>
      {timedOut&&pending(target)&&<Button size="sm" variant="outline" onPress={()=>setRetry(value=>value+1)}>{c.retry}</Button>}
      {(failed||layoutFailed||legacyIncoming||recovery)&&<Button size="sm" variant="outline" isDisabled={!loaded||disabled||working||pending(target)||!sourceReady} onPress={()=>void queue()}>{layoutFailed?c.retryLayout:failed?c.retryConversion:c.updateSimplified}</Button>}
    </>}
    {failed&&state.local&&target.derivation?.sourceRevision===state.local.revision&&Boolean(target.conversion?.reviewIssues?.length)&&<ReviewIssueList issues={target.conversion!.reviewIssues!} document={state.local.document} accepted={new Set()} onAccept={()=>{}} onSelect={disabled?undefined:onSelect} onSourcePage={disabled?undefined:onSourcePage} disabled/>}
    {target?.documentId&&<Link to={`/content/bulletins/${state.issueId}/online/general/zh-Hans`}>{c.openSimplified}</Link>}
  </section>
}
