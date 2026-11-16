import {simplifiedDraftRetryKind} from './simplified-draft-retry'
import {sourceGenerationCanSubmit} from './source-generation-confirmation'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Button,Modal} from '@hallelujahhomechurch/ui'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {usePublicationPeer,simplifiedPublicationPending} from './use-publication-peer'
import {PublicationJourneySummary} from './PublicationJourneySummary'
import {QualifiedSimplifiedPublicationRecovery} from './QualifiedSimplifiedPublicationRecovery'
import {usePublicationJourneyCopy,usePublicationJourneyLabels} from './publication-journey-copy'
import {hasPermission} from '../../lib/access-control'
import {useOnlineCopy} from './online-copy'
import {ReviewIssueList} from './ReviewIssueList'

const pending=simplifiedPublicationPending

export function SimplifiedDraftControls({state,disabled,onQueue,onSelect,onSourcePage,compact=false}:{compact?:boolean;state:OnlineBulletinState;disabled:boolean;onQueue:(target:OnlineBulletinState|null)=>Promise<unknown>;onSelect?:(id:string,sentenceId?:string,blockId?:string)=>void;onSourcePage?:(page:number)=>void}) {
  const {cmsApi,profile}=useAuth(),c=useOnlineCopy(),j=usePublicationJourneyCopy(),label=usePublicationJourneyLabels()
  const get=useCallback((selector:Parameters<typeof cmsApi.onlineBulletins.getOnlineBulletinState>[0],signal?:AbortSignal)=>cmsApi.onlineBulletins.getOnlineBulletinState(selector,signal),[cmsApi.onlineBulletins])
  const {target,loaded,error,timedOut,refresh}=usePublicationPeer(profile?.id??'',state,get)
  const [working,setWorking]=useState(false),[confirmSource,setConfirmSource]=useState<{scope:string;target:OnlineBulletinState|null;sourceRevision:number}|null>(null),[advanced,setAdvanced]=useState(false)
  const [queueError,setQueueError]=useState(false)
  const lock=useRef(false)
  const sourceReady=Boolean(state.publishedRevision)
  const awaitingRelease=useCallback((next:OnlineBulletinState|null)=>sourceReady&&next?.conversion?.status!=='failed'&&next?.layout?.status!=='failed'&&(!next?.publishedRevision||next.publishedRevision!==next.local?.revision||Boolean(next.derivation?.stale)||next.derivation?.sourceRevision!==state.publishedRevision),[sourceReady,state.publishedRevision])
  const generationScope=JSON.stringify([profile?.id,state.issueId,state.series,state.contentLocale,state.documentId,state.version,state.canonicalVersion,state.publishedRevision,state.publishedMetadata,target?.documentId,target?.version,target?.canonicalVersion,target?.derivedPublication?.operationId,target?.derivedPublication?.source,target?.local?.revision,target?.local?.document.layoutManifest.layoutValidationHash,target?.derivation])
  const latestGenerationScope=useRef(generationScope);latestGenerationScope.current=generationScope
  useEffect(()=>{setConfirmSource(null)},[generationScope])
  async function queue(confirmation?:NonNullable<typeof confirmSource>){
    if(lock.current||disabled||working||!loaded||error||!sourceReady||!sourceGenerationCanSubmit(confirmation?.scope,latestGenerationScope.current,newSourceRequired))return
    lock.current=true;setWorking(true);setQueueError(false)
    try{await onQueue(confirmation?.target??target);setConfirmSource(null);refresh()}catch{setQueueError(true)}finally{lock.current=false;setWorking(false)}
  }
  const release=target?.derivedPublication,releaseCurrent=release?.sourceCurrent===true&&release.source.documentId===state.documentId&&release.source.revision===state.publishedRevision
  const retryKind=simplifiedDraftRetryKind(target,state)
  const failed=target?.conversion?.status==='failed'
  const layoutFailed=target?.conversion?.status==='review_ready'&&target.layout?.status==='failed'&&!target.derivation?.stale&&!target.incomingRevision
  const newSourceRequired=Boolean(release&&(target?.derivation?.stale||release.sourceCurrent===false))
  const currentPublished=loaded&&!error&&sourceReady&&Boolean(target?.publishedRevision)&&target?.publishedRevision===target?.local?.revision&&!target?.derivation?.stale&&target?.derivation?.sourceRevision===state.publishedRevision&&!pending(target,state)&&!failed&&!layoutFailed
  const olderPublished=loaded&&!error&&Boolean(target?.publishedRevision)&&!currentPublished
  const conversionWorking=['queued','converting','validating'].includes(target?.conversion?.status??'')||['queued','validating'].includes(target?.layout?.status??'')
  const status=!loaded?c.loading:!sourceReady?c.waitingTraditional:conversionWorking?c.converting:release?(releaseCurrent?['pending','processing'].includes(release.status)?c.awaitingPublication:`${j.currentOperation}: ${label(release.status)}`:release.sourceCurrent===false?j.historicalOperation:j.publicationUnknown):failed?j.legacyConversionFailure:layoutFailed?j.legacyLayoutFailure:currentPublished?c.published:target?.local&&target.layout?.status==='ready'?j.savedDraftUnknown:j.publicationUnknown

  const sourceConfirmation=(<Modal isOpen={Boolean(confirmSource)} onOpenChange={open=>{if(!open)setConfirmSource(null)}}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{compact?c.updateSimplified:j.newSource}</Modal.Heading></Modal.Header><Modal.Body><p>{compact?c.syncSimplifiedHint:j.newSourceHint}</p>{!compact&&<p>{j.source}: v{confirmSource?.sourceRevision}</p>}</Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{j.cancel}</Button><Button isDisabled={disabled||working||!loaded||error} onPress={()=>confirmSource&&void queue(confirmSource)}>{j.confirmGeneration}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>)
  if(compact)return <>
    {error?<Button size="sm" variant="outline" onPress={refresh}>{c.conversionLoadError} · {j.refresh}</Button>:(retryKind||newSourceRequired)&&<Button size="sm" variant="outline" isDisabled={!loaded||disabled||working||pending(target,state)||!sourceReady} onPress={()=>newSourceRequired?setConfirmSource({scope:generationScope,target,sourceRevision:state.publishedRevision!}):void queue()}>{newSourceRequired?c.updateSimplified:retryKind==='layout'?c.retryLayout:c.retryConversion}</Button>}
    {queueError&&<p role="alert">{c.conversionRetryError}</p>}
    {sourceConfirmation}
  </>

  return <section className="online-conversion" aria-label={c.simplified}>
    <PublicationJourneySummary traditional={state} simplified={target} refreshError={error}/>
    <dl className="online-language-status"><div><dt>{c.traditional}</dt><dd>{sourceReady?<>{c.published} · v{state.publishedRevision}</>:c.waitingTraditional}</dd></div><div><dt>{c.simplified}</dt><dd>{!loaded||error?c.loading:currentPublished?<>{c.published} · v{target?.publishedRevision}</>:c.languageIncomplete}</dd></div></dl>
    <div className="online-conversion-summary"><h2>{c.simplified}</h2><p role="status">{status}</p></div>
    {olderPublished&&<p role="status">{c.olderSimplifiedKept} · v{target?.publishedRevision}</p>}
    {queueError&&<p role="alert">{c.conversionRetryError}</p>}
    {error?<div role="status">{c.conversionLoadError}<Button size="sm" variant="outline" onPress={()=>refresh()}>{j.refresh}</Button></div>:<>
      {release&&timedOut&&(pending(target,state)||awaitingRelease(target))&&<Button size="sm" variant="outline" onPress={()=>refresh()}>{j.refresh}</Button>}
      {(retryKind||newSourceRequired)&&<Button size="sm" variant="outline" isDisabled={!loaded||disabled||working||pending(target,state)||!sourceReady} onPress={()=>newSourceRequired?setConfirmSource({scope:generationScope,target,sourceRevision:state.publishedRevision!}):void queue()}>{newSourceRequired?j.newSource:retryKind==='layout'?releaseCurrent?j.retryLayoutPlan:c.retryLayout:retryKind==='conversion'?releaseCurrent?j.retryConversionPlan:c.retryConversion:c.updateSimplified}</Button>}
    </>}
    {loaded&&!release&&!error&&<><p role="status">{j.legacyIntentHint}</p><Button size="sm" variant="outline" onPress={refresh}>{j.refresh}</Button></>}
    {retryKind&&releaseCurrent&&<p>{j.retryPlanHint}</p>}
    {failed&&!target.derivation?.stale&&state.local&&target.derivation?.sourceRevision===state.local.revision&&Boolean(target.conversion?.reviewIssues?.length)&&<ReviewIssueList issues={target.conversion!.reviewIssues!} document={state.local.document} accepted={new Set()} onAccept={()=>{}} onSelect={disabled?undefined:onSelect} onSourcePage={disabled?undefined:onSourcePage} disabled/>}
    {target&&profile?.id&&hasPermission(profile,'cms:bulletins:publish')&&<>{target.capabilities?.simplifiedPublicationRecovery===true&&<details onToggle={event=>setAdvanced(event.currentTarget.open)}><summary>{c.advancedHandling}</summary><p>{j.recoverHint}</p></details>}<QualifiedSimplifiedPublicationRecovery accountId={profile.id} state={target} source={state} canPublish={hasPermission(profile,'cms:bulletins:publish')} showNewOperation={advanced} disabled={disabled||working||error} api={cmsApi.onlineBulletins} onRefresh={refresh}/></>}
    {sourceConfirmation}
    {target?.documentId&&<Link to={`/content/bulletins/${state.issueId}/online/general/zh-Hans`}>{c.openSimplified}</Link>}
  </section>
}
