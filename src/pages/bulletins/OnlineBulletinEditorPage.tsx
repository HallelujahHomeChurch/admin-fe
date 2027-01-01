import {useReleaseHold} from '../../lib/use-release-hold'
import {simplifiedDraftRetryKind} from './simplified-draft-retry'
import {usePublicationJourneyCopy} from './publication-journey-copy'
import {OnlinePublicationStatus} from './OnlinePublicationStatus'
import {usePublicationControlsCopy} from './publication-controls-copy'
import {acceptBulletinSnapshot} from './bulletin-durable-progress'
import {QualifiedPublicationRecovery} from './QualifiedPublicationRecovery'
import {AlertDialog,Button,Dialog,useToast,Tabs,bulletinBlocks} from '@hallelujahhomechurch/ui'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {ArrowLeft,ExternalLink,Download,FileText,History,LoaderCircle,Save,Send} from 'lucide-react'
import {Link,useBlocker,useNavigate,useParams} from 'react-router-dom'
import type {BulletinPublicationOutcome,OnlineBulletinState,OnlineBulletinSelector,OnlineBulletinComparison,OnlineBulletinCompareInput,components} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {readRuntimeConfig} from '../../auth/runtime-config'
import {hasPermission} from '../../lib/access-control'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {readOnlineRecovery,writeOnlineRecovery,clearOnlineRecovery,readComparisonRecovery,writeComparisonRecovery,clearComparisonRecovery,readReviewRecovery,writeReviewRecovery,type OnlineRecovery,type RecoveryIdentity} from '../../lib/online-bulletin-recovery'
import {BulletinReadingWorkspace} from './BulletinReadingWorkspace'
import {StructuredComponentForm} from './StructuredComponentForm'
import {focusBulletinParagraph} from './bulletin-rich-text'
import {BulletinPagePreview} from './BulletinPagePreview'
import {SourceRepairDialog} from './SourceRepairDialog'
import {ReviewIssueList} from './ReviewIssueList'
import {ThreeWayCompare} from './ThreeWayCompare'
import {PublicationDialog} from './PublicationDialog'
import {SimplifiedDraftControls} from './SimplifiedDraftControls'
import {activeBulletinJob,editorPublicationPending,editableComponents,canConfirm,reviewAction,reviewKey,orderedReviewTasks,uniqueIssues,compareRecoveredComponents,mergeRecoveredComponents,withSourceEvidence,reviewIssueLocation,type Component,type ReviewIssue} from './online-content'
import {automaticPublicationGate,acceptsPublicationSnapshot} from './bulletin-publication-gate'
import {useOnlineCopy} from './online-copy'
import './online-editor.css'

type RevisionPage=components['schemas']['OnlineBulletinRevisionPage']
type Historical=components['schemas']['OnlineBulletinHistoricalRevision']
type SavedUpdate=Pick<components['schemas']['OnlineBulletinSavedDraft'],'documentId'|'version'|'revision'>&{canonicalVersion:number;baseRevision:number;queueRequested:boolean}
type Choices=NonNullable<OnlineBulletinCompareInput['choices']>
const activeJob=activeBulletinJob

function editorialReviewIssues(localIssues: ReviewIssue[], layout: OnlineBulletinState['layout']) {
  const failed = layout?.status === 'failed'
  const issues = uniqueIssues([...localIssues, ...(failed ? layout.reviewIssues ?? [] : [])])
  return issues.filter(issue => {
    if (layout && layout.status !== 'ready' && issue.code === 'layout_validation_required') return false
    if (failed && issue.code === 'layout_validation_failed') {
      return Boolean(issue.sourcePage || issue.componentId || issue.blockId || ('fixedElement' in issue && issue.fixedElement))
    }
    return true
  })
}

function ExtractionFailure({job,issueId,issueNumber,hasDraft,loadSource}:{job:NonNullable<OnlineBulletinState['extraction']>;issueId:string;issueNumber:number;hasDraft:boolean;loadSource:(signal:AbortSignal)=>Promise<{bytes:ArrayBuffer}>}) {
  const c=useOnlineCopy()
  const [downloading,setDownloading]=useState(false),[downloadError,setDownloadError]=useState(false)
  const downloadRequest=useRef<AbortController|null>(null),downloadUrl=useRef<string|null>(null)
  useEffect(()=>()=>{downloadRequest.current?.abort();downloadRequest.current=null;if(downloadUrl.current)URL.revokeObjectURL(downloadUrl.current)},[])
  async function download(){
    if(downloadRequest.current)return
    const controller=new AbortController();downloadRequest.current=controller;setDownloading(true);setDownloadError(false)
    const timer=setTimeout(()=>controller.abort(),30000)
    try{
      const source=await loadSource(controller.signal)
      if(controller.signal.aborted)return
      if(downloadUrl.current)URL.revokeObjectURL(downloadUrl.current)
      const url=URL.createObjectURL(new Blob([source.bytes],{type:'application/pdf'}));downloadUrl.current=url
      const anchor=document.createElement('a');anchor.href=url;anchor.download=`${issueNumber}-original.pdf`
      document.body.append(anchor);anchor.click();anchor.remove()
    }catch{if(downloadRequest.current===controller)setDownloadError(true)}
    finally{clearTimeout(timer);if(downloadRequest.current===controller){downloadRequest.current=null;setDownloading(false)}}
  }
  const blocked=job.status==='review_ready'
  let message=blocked?c.extractionBlockedHint:c.extractionGenericError
  switch(job.errorCode){
    case 'unsupported_source':message=c.extractionParseError;break
    case 'source_limit':message=c.extractionLimitError;break
    case 'extraction_timeout':message=c.extractionTimeoutError;break
    case 'extractor_update_required':case 'template_assets_unavailable':message=c.extractionServiceError;break
  }
  return <div role="alert" className="error-notice online-extraction-failure">
    <strong>{blocked?c.extractionBlocked:c.extractionFailed}</strong>
    <p>{message}</p>
    {hasDraft&&<p>{c.extractionRetained}</p>}
    <div className="online-toolbar-actions"><Button size="sm" variant="outline" isDisabled={downloading} onPress={()=>void download()}>{downloading?<LoaderCircle size={16} className="online-spinner" aria-hidden="true"/>:<Download size={16} aria-hidden="true"/>}{c.downloadOriginal}</Button><Link to={`/content/bulletins/${issueId}`}>{c.checkUploadedPdf}</Link></div>
    {downloadError&&<p>{c.sourceDownloadError}</p>}
    <details><summary>{c.supportDetails}</summary><dl><dt>{c.extractionJob}</dt><dd>{job.id}</dd><dt>{c.failureCode}</dt><dd>{job.errorCode||(blocked?'unsupported_source_structure':'extraction_failed')}</dd></dl>{blocked&&<ul>{uniqueIssues(job.reviewIssues??[]).map(issue=><li key={reviewKey(issue)}>{c[`issue_${issue.code}` as keyof typeof c]??c.reviewRequired}{issue.sourcePage&&<> · {c.original} {issue.sourcePage}</>} <code>{issue.code}</code></li>)}</ul>}</details>
  </div>
}

export function OnlineBulletinEditorPage() {
  const {issueId,series,contentLocale}=useParams(),{profile}=useAuth(),c=useOnlineCopy()
  if(!issueId||series!=='general'||!['zh-Hant','zh-Hans'].includes(contentLocale??'')||!profile?.id)return <p role="alert">{c.unsupported}</p>
  return <Editor key={`${profile.id}:${issueId}:${series}:${contentLocale}`} accountId={profile.id} issueId={issueId} contentLocale={contentLocale as 'zh-Hant'|'zh-Hans'}/>
}

function Editor({accountId,issueId,contentLocale}:{accountId:string;issueId:string;contentLocale:'zh-Hant'|'zh-Hans'}) {
  const navigate=useNavigate()
  const {cmsApi,profile}=useAuth(),api=cmsApi.onlineBulletins,c=useOnlineCopy()
  const controlsCopy=usePublicationControlsCopy(),journeyCopy=usePublicationJourneyCopy()
  const [productOutcome,setProductOutcome]=useState<BulletinPublicationOutcome>()
  const [publicationRefreshError,setPublicationRefreshError]=useState(false)
  const [observedSource,setObservedSource]=useState<{documentId:string;revision:number}|null>(null)
  const statusLabel=(status:string)=>({notStarted:c.notStarted,extracting:c.extracting,reviewRequired:c.reviewRequired,ready:c.ready,published:c.published,extractionFailed:c.extractionFailed,queued:c.queued,planning:c.planning,parsing:c.parsing,converting:c.converting,validating:c.validating,review_ready:c.review_ready,failed:c.failed,superseded:c.superseded} as Record<string,string>)[status]??c.unknown
  const edition=useMemo<OnlineBulletinSelector>(()=>({issueId,series:'general',contentLocale}),[issueId,contentLocale])
  const canWrite=hasPermission(profile,'cms:bulletins:write'),canPublish=hasPermission(profile,'cms:bulletins:publish'),derived=contentLocale==='zh-Hans'
  const [state,setState]=useState<OnlineBulletinState|null>(null),[content,setContent]=useState<Component[]>([])
  const toast=useToast()
  const previousPublication=useRef<OnlineBulletinState|null>(null)
  useEffect(()=>{
    if(!state)return
    const previous=previousPublication.current
    previousPublication.current=state
    if(previous?.documentId===state.documentId&&previous.canonicalVersion===state.canonicalVersion&&state.publishedRevision!==null&&state.publishedRevision>(previous.publishedRevision??0)){
      toast.add({tone:'success',message:c.memberVersionUpdated.replace('{n}',String(state.publishedRevision))})
    }
  },[state,toast,c.memberVersionUpdated])
  const [automaticConfirmation,setAutomaticConfirmation]=useState<{reprocess?:'draft'|'publish';documentId:string;canonicalVersion:number;version:number;revision:number;components:Component[]}|null>(null)
  const publicationProof=useRef<{documentId:string;canonicalVersion:number;version:number;revision:number;takeover:boolean}|null>(null)
  const latestPublicationState=useRef<OnlineBulletinState|null>(null)
  const ordinaryGate=(value=latestPublicationState.current)=>derived||(value&&value.canonicalMetadata.issueNumber<1739&&!value.automation?.autoPublish)?null:automaticPublicationGate(value,{issueId,canonicalVersion:value?.canonicalVersion??-1},{refreshError:error==='load'||pollingExpired})
  const recoveryIdentity=useMemo<RecoveryIdentity>(()=>({accountId,issueId,series:'general',contentLocale,documentId:state?.documentId??''}),[accountId,issueId,contentLocale,state?.documentId])
  const [selected,setSelected]=useState(''),[mode,setMode]=useState('overview'),[panel,setPanel]=useState('content')
  const initialWorkspaceChosen=useRef(false)
  const loadedRevision=useRef('')
  const acceptedState=useRef<OnlineBulletinState|null>(null)
  const initialSourceIssue=useRef<{issue:ReviewIssue;documentId:string;revision:number}|undefined>(undefined)
  const [location,setLocation]=useState<{sentenceId?:string;blockId?:string}>({})
  const [advancedActions,setAdvancedActions]=useState<HTMLDivElement|null>(null)
  const [sourcePageRequest,setSourcePageRequest]=useState<{page:number;view?:'online'}>()
  const [pollingExpired,setPollingExpired]=useState(false),[pollRetry,setPollRetry]=useState(0),[trackingPublication,setTrackingPublication]=useState(false)
  const [compact,setCompact]=useState(true),root=useRef<HTMLDivElement>(null)
  const [error,setError]=useState<'load'|'operation'|'conflict'|null>(null),[operationBusy,setBusy]=useState(false)
  const [pendingSavedUpdate,setPendingSavedUpdate]=useState<SavedUpdate|null>(null)
  const [savedUpdateNotice,setSavedUpdateNotice]=useState<SavedUpdate|null>(null)
  const busy=operationBusy||Boolean(pendingSavedUpdate)
  const operation=useRef<AbortController|null>(null)
  const [sourceRepair,setSourceRepair]=useState<{page?:number;kind?:'image'|'text'}|null>(null)
  const [accepted,setAccepted]=useState(new Set<string>())
  const [reviewStorageError,setReviewStorageError]=useState(false),[returnTask,setReturnTask]=useState(false)
  const [comparison,setComparison]=useState<OnlineBulletinComparison|null>(null)
  const [localComparison,setLocalComparison]=useState<OnlineBulletinComparison|null>(null)
  const [compareChoices,setCompareChoices]=useState<Record<string,Choices[number]>>({})
  const comparisonDirty=Object.keys(compareChoices).length>0
  const [discardChoices,setDiscardChoices]=useState(false)
  const [recovery,setRecovery]=useState<OnlineRecovery|null>(null),[recoveryError,setRecoveryError]=useState(false)
  const [history,setHistory]=useState<RevisionPage|null>(null),[historical,setHistorical]=useState<Historical|null>(null)
  const [sourceEvidence,setSourceEvidence]=useState<Historical|null>(null)
  const [advancedOpen,setAdvancedOpen]=useState(false)
  const [publication,setPublication]=useState<'publish'|'unpublish'|null>(null)
  const saved=useMemo(()=>state?.local?editableComponents(state.local.document.components):[],[state?.local])
  const invalidStyles=bulletinBlocks({components:content}).some(({block})=>block.style.indent<0||block.style.indent>20||block.style.firstLineIndent< -10||block.style.firstLineIndent>20||block.style.spaceAfter<0||block.style.spaceAfter>20)
  const dirty=Boolean(state?.local&&JSON.stringify(content)!==JSON.stringify(saved))
  const blocker=useBlocker(({currentLocation,nextLocation})=>(dirty||busy||comparisonDirty)&&(currentLocation.pathname!==nextLocation.pathname||currentLocation.search!==nextLocation.search))
  const canAcceptSnapshot=useCallback((next:OnlineBulletinState)=>acceptsPublicationSnapshot(acceptedState.current,next,{issueId,contentLocale})&&acceptBulletinSnapshot(acceptedState.current,next)===next,[issueId,contentLocale])
  const replace=useCallback((next:OnlineBulletinState)=>{
    if(!canAcceptSnapshot(next)){if(next.issueId!==issueId||next.series!=='general'||next.contentLocale!==contentLocale)setError('operation');return false}
    acceptedState.current=next
    const revisionKey=`${next.documentId}:${next.local?.revision??''}`
    if(loadedRevision.current!==revisionKey){
      initialSourceIssue.current=undefined
      setLocation({});setSourcePageRequest(undefined)
      loadedRevision.current=revisionKey
    }
    latestPublicationState.current=next
    setState(next);setContent(next.local?editableComponents(next.local.document.components):[])
    if(editorPublicationPending(next))setTrackingPublication(true)
    const scope:RecoveryIdentity={accountId,issueId,series:'general',contentLocale,documentId:next.documentId}
    const restored=readReviewRecovery(scope,next)
    setAccepted(new Set(next.confirmed?next.local?.reviewIssues.map(reviewKey):next.local?.reviewIssues.map(reviewKey).filter(key=>restored.has(key))))
    const sections=next.local?.document.components??[]
    setSelected(current=>sections.some(section=>section.id===current)?current:
      (sections.find(section=>section.type==='bodySection')??sections[0])?.id??'')
    if(next.local&&!initialWorkspaceChosen.current){
      initialWorkspaceChosen.current=true
      if(next.confirmed&&next.publishedRevision!==next.local.revision&&!next.incomingRevision&&next.layout?.status==='ready'&&[next.extraction,next.conversion].some(job=>job?.status==='review_ready'&&job.resultRevision===next.local?.revision))setTrackingPublication(true)
      const pending=orderedReviewTasks(editorialReviewIssues(next.confirmed?[]:next.local.reviewIssues,next.layout),next.local.document)
      setMode(next.automation?.autoPublish!==true&&pending.some(issue=>reviewAction(issue)!=='info')?'review':'overview')
      const first=pending.find(issue=>reviewAction(issue)!=='info'&&!restored.has(reviewKey(issue)))??pending[0]
      const locator=first?reviewIssueLocation(next.local.document,first):undefined
      if(locator?.componentId&&next.local.document.components.some(component=>component.id===locator.componentId)){
        setSelected(locator.componentId)
        setLocation({sentenceId:first.sentenceId,blockId:first.blockId})
      }
      const page=locator?.pages[0]
      if(page)setSourcePageRequest({page})
      else if(first)initialSourceIssue.current={issue:first,documentId:next.documentId,revision:next.local.revision}
    }
    return true
  },[accountId,issueId,contentLocale,canAcceptSnapshot])
  function acceptIssues(keys:Set<string>){
    setAccepted(keys)
    if(state)setReviewStorageError(!writeReviewRecovery(recoveryIdentity,state,keys))
  }
  useEffect(()=>{
    initialWorkspaceChosen.current=false
    const controller=new AbortController()
    void api.getOnlineBulletinState(edition,controller.signal).then(next=>{if(controller.signal.aborted||!replace(next))return;if(!derived)setRecovery(readOnlineRecovery({accountId,issueId,series:'general',contentLocale,documentId:next.documentId}))}).catch(()=>{if(!controller.signal.aborted)setError('load')})
    return()=>{controller.abort();operation.current?.abort()}
  },[api,edition,replace,accountId,issueId,contentLocale,derived])
  useEffect(()=>{
    if(!root.current||typeof ResizeObserver==='undefined')return
    const element=root.current,header=element.querySelector('.online-editor-chrome')
    const observer=new ResizeObserver(entries=>{for(const entry of entries)if(entry.target===element)setCompact(entry.contentRect.width<=880);else element.style.setProperty('--online-header-height',`${entry.target.getBoundingClientRect().height}px`)})
    observer.observe(element);if(header)observer.observe(header);return()=>observer.disconnect()
  },[])
  useReleaseHold(dirty || Boolean(busy) || comparisonDirty)
  useEffect(()=>{
    if(!dirty&&!busy&&!comparisonDirty)return
    const guard=(event:BeforeUnloadEvent)=>event.preventDefault()
    window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)
  },[dirty,busy,comparisonDirty])
  useEffect(()=>{
    if(!dirty||!state?.local||recovery||localComparison)return
    const timer=setTimeout(()=>setRecoveryError(!writeOnlineRecovery({...recoveryIdentity,revision:state.local!.revision,canonicalVersion:state.canonicalVersion,components:editableComponents(content),baseComponents:saved})),300)
    return()=>clearTimeout(timer)
  },[accountId,issueId,dirty,content,saved,state?.local,state?.canonicalVersion,recovery,localComparison,recoveryIdentity])
  const needsSourceObservation=useCallback((value:OnlineBulletinState|null)=>Boolean(derived&&observedSource&&value&&(value.derivedPublication?(value.derivedPublication.sourceCurrent!==true||value.derivedPublication.source.documentId!==observedSource.documentId||value.derivedPublication.source.revision!==observedSource.revision):value.derivation&&(value.derivation.stale||value.derivation.sourceDocumentId!==observedSource.documentId||value.derivation.sourceRevision!==observedSource.revision))),[derived,observedSource])
  const sourceObservationNeeded=needsSourceObservation(state),knownWorkPending=editorPublicationPending(state)
  const needsPolling=trackingPublication||knownWorkPending||sourceObservationNeeded
  const observingLegacyLayout=!needsPolling&&editorPublicationPending(state,'observe')&&!automaticConfirmation
  const showProcessing=derived?knownWorkPending:needsPolling
  const derivedRetry=derived?simplifiedDraftRetryKind(state):null
  useEffect(()=>{
    setSourceEvidence(null)
    if(!state?.local||!state.baseRevision||state.baseRevision===state.local.revision||!bulletinBlocks(state.local.document).some(entry=>entry.block.sentences.some(sentence=>!sentence.source)))return
    const controller=new AbortController()
    void api.getOnlineBulletinRevision(edition,state.baseRevision,controller.signal).then(revision=>{
      if(!controller.signal.aborted&&revision.documentId===state.documentId&&revision.revision===state.baseRevision)setSourceEvidence(revision)
    }).catch(()=>{if(!controller.signal.aborted)setError('operation')})
    return()=>controller.abort()
  },[api,edition,state])
  useEffect(()=>{
    if((!needsPolling&&!observingLegacyLayout)||dirty||busy||recovery||localComparison||comparisonDirty)return
    let settledAt:number|undefined
    return startBoundedPolling({timeoutMs:observingLegacyLayout?60000:undefined,poll:async signal=>{
      const next=await api.getOnlineBulletinState(edition,signal)
      if(signal.aborted)return false
      if(derived&&!canAcceptSnapshot(next)){setPublicationRefreshError(true);return true}
      if(!replace(next))return true
      if(derived)setPublicationRefreshError(false)
      if(editorPublicationPending(next)||needsSourceObservation(next)){settledAt=undefined;return true}
      if(editorPublicationPending(next,'observe')){
        setTrackingPublication(false)
        return true
      }
      const complete=Boolean(derived&&next.derivedPublication&&(next.derivedPublication.sourceCurrent!==true||['completed','failed','cancelled','superseded'].includes(next.derivedPublication.status))||next.automation||next.incomingRevision||next.local&&next.publishedRevision===next.local.revision&&!next.metadataSyncPending||[next.layout,next.extraction,next.conversion].some(job=>job?.status==='failed')||next.extraction?.status==='review_ready'&&next.extraction.resultRevision===null)
      settledAt??=Date.now()
      if(complete||Date.now()-settledAt>=60000){setTrackingPublication(false);if(!complete)setPollingExpired(true);return false}
      return true
    },onError:()=>{if(derived)setPublicationRefreshError(true);else if(!observingLegacyLayout)setError('operation')},onTimeout:()=>{if(!observingLegacyLayout)setPollingExpired(true);setTrackingPublication(false)}})
  },[api,edition,replace,canAcceptSnapshot,derived,needsPolling,observingLegacyLayout,needsSourceObservation,dirty,busy,recovery,localComparison,comparisonDirty,pollRetry])
  useEffect(()=>{
    if(mode!=='compare'||!state?.incomingRevision||dirty||localComparison||comparisonDirty)return
    const controller=new AbortController();setComparison(null)
    void api.getOnlineBulletinComparison(edition,controller.signal).then(next=>{if(!controller.signal.aborted){setComparison(next);setCompareChoices(readComparisonRecovery(recoveryIdentity,next))}}).catch(()=>{if(!controller.signal.aborted)setError('operation')})
    return()=>controller.abort()
  },[api,edition,mode,state?.incomingRevision,state?.version,dirty,localComparison,comparisonDirty,accountId,issueId,recoveryIdentity])
  const loadSource=useCallback(async(signal:AbortSignal)=>{
    const source=await api.getOnlineBulletinSourcePDF({...edition,series:'general',contentLocale:'zh-Hant'},signal)
    if(source.canonicalVersion!==state?.canonicalVersion)throw new Error('source_version_changed')
    return source
  },[api,edition,state?.canonicalVersion])
  async function run(action:(signal:AbortSignal)=>Promise<unknown>,clearRevision?:number,getSavedUpdate?:()=>SavedUpdate|undefined) {
    if(operation.current)return
    const controller=new AbortController();operation.current=controller;setBusy(true);setError(null)
    const timeout=setTimeout(()=>controller.abort(),30000)
    try {
      await action(controller.signal)
      const next=await api.getOnlineBulletinState(edition,controller.signal)
      if(controller.signal.aborted)return
      const savedUpdate=getSavedUpdate?.()
      if(savedUpdate&&(next.version<savedUpdate.version||next.canonicalVersion<savedUpdate.canonicalVersion||
        next.documentId===savedUpdate.documentId&&next.canonicalVersion===savedUpdate.canonicalVersion&&(next.local?.revision??0)<savedUpdate.revision)){
        setError('operation');return false
      }
      if(!replace(next))return false
      setHistorical(null);setPublication(null);setCompareChoices({});clearComparisonRecovery(recoveryIdentity)
      if(clearRevision!==undefined)clearOnlineRecovery(recoveryIdentity,clearRevision)
      return next
    }catch(nextError){if(typeof nextError==='object'&&nextError!==null&&'code' in nextError&&nextError.code==='automatic_publication_active'){setPublication(null);setTrackingPublication(true);setPollRetry(value=>value+1)}if(operation.current===controller)setError(typeof nextError==='object'&&nextError!==null&&'status' in nextError&&(nextError.status===409||nextError.status===412)?'conflict':'operation');return false}
    finally{clearTimeout(timeout);if(operation.current===controller){operation.current=null;setBusy(false)}}
  }
  async function reconcileSavedUpdate(receipt:SavedUpdate){
    const next=await run(async()=>{},receipt.baseRevision,()=>receipt)
    if(!next)return
    setPendingSavedUpdate(null)
    if(next.documentId!==receipt.documentId||next.canonicalVersion!==receipt.canonicalVersion||next.local?.revision!==receipt.revision){
      setError('conflict')
      return
    }
    if(receipt.queueRequested)setSavedUpdateNotice(receipt)
  }
  function requestAutomaticUpdate(reprocess?:'draft'|'publish'){
    if(!state?.local)return
    setAutomaticConfirmation({reprocess,documentId:state.documentId,canonicalVersion:state.canonicalVersion,version:state.version,revision:state.local.revision,components:content})
  }
  async function automaticallyPublish(){
    const proof=automaticConfirmation,current=latestPublicationState.current
    setAutomaticConfirmation(null)
    if(!proof||!state||!current||(proof.reprocess?(!canReprocess||dirty||current.automation?.autoPublish!==(proof.reprocess==='draft')):current.automation?.autoPublish!==true)||!canWrite||!canPublish||derived||needsPolling||busy||historical||localComparison||recovery||comparisonDirty||proof.documentId!==current.documentId||proof.canonicalVersion!==current.canonicalVersion||proof.version!==current.version||proof.revision!==current.local?.revision||proof.components!==content){
      setError('conflict')
      return
    }
    if(proof.reprocess==='draft'){
      await run(signal=>api.startOnlineBulletinExtraction({...edition,series:'general',contentLocale:'zh-Hant'},proof.version,{canonicalVersion:proof.canonicalVersion,retry:false,autoPublish:false,notifySubscribers:false},signal))
      return
    }
    await saveOrUpdate('publish')
  }

  async function saveOrUpdate(action:'draft'|'publish'){
    if(!state?.local||!canWrite||derived)return
    const baseRevision=state.local.revision
    const queueRequested=action==='publish'
    const invalid=root.current?.querySelector<HTMLInputElement>('.online-style-fields :invalid')
    if(invalid){invalid.closest('details')?.setAttribute('open','');invalid.reportValidity();return}
    let receipt:SavedUpdate|undefined
    setSavedUpdateNotice(null)
    const completed=await run(async signal=>{
      let version=state.version
      if(!queueRequested||dirty){
        const saved=await api.saveOnlineBulletinDraft(edition,state.version,{canonicalVersion:state.canonicalVersion,components:editableComponents(content)},signal)
        if(saved.documentId!==state.documentId||!Number.isSafeInteger(saved.version)||saved.version<=state.version||!Number.isSafeInteger(saved.revision)||saved.revision<=baseRevision)throw new Error('saved_version_changed')
        version=saved.version
        receipt={...saved,canonicalVersion:state.canonicalVersion,baseRevision,queueRequested}
      }
      if(queueRequested)await api.startOnlineBulletinExtraction({...edition,series:'general',contentLocale:'zh-Hant'},version,{canonicalVersion:state.canonicalVersion,retry:state.extraction?.status==='failed'||state.extraction?.status==='review_ready'&&state.extraction.resultRevision===null,autoPublish:true,notifySubscribers:false},signal)
    },!queueRequested||dirty?baseRevision:undefined,()=>receipt)
    if(!completed&&receipt&&root.current){
      setPendingSavedUpdate(receipt)
      await reconcileSavedUpdate(receipt)
    }
  }
  function retryDerived(){
    if(!state)return
    void run(async signal=>{
      const source=await api.getOnlineBulletinState({...edition,contentLocale:'zh-Hant'},signal)
      const boundSource=state.derivedPublication?.source??(state.derivation?{documentId:state.derivation.sourceDocumentId,revision:state.derivation.sourceRevision}:null)
      if(source.issueId!==state.issueId||source.series!=='general'||source.contentLocale!=='zh-Hant'||!source.publishedRevision||!boundSource||!simplifiedDraftRetryKind(state,source)||state.derivation?.stale||state.derivedPublication?.sourceCurrent===false||source.documentId!==boundSource.documentId||source.publishedRevision!==boundSource.revision)throw new Error('source_changed')
      return api.startOnlineBulletinConversion({...edition,contentLocale:'zh-Hans'},state.version,{canonicalVersion:state.canonicalVersion,sourceOnlineVersion:source.version,sourceRevision:source.publishedRevision,retry:true},signal)
    })
  }
  function select(id:string,sentenceId?:string,blockId?:string){if(mode==='review')setReturnTask(true);setSelected(id);if(sentenceId||blockId)setSourcePageRequest(undefined);setLocation({sentenceId,blockId});setPanel('content');setMode('edit');requestAnimationFrame(()=>{const block=bulletinBlocks({components:content}).find(entry=>entry.componentId===id&&(blockId?entry.block.id===blockId:entry.block.sentences.some(sentence=>sentence.id===sentenceId)));const row=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-edit-block]')??[]).find(element=>element.dataset.editBlock===block?.block.id)??(!sentenceId&&!blockId?root.current?.querySelector<HTMLElement>('.online-component-form [contenteditable]'):null);if(row)focusBulletinParagraph(row,sentenceId)})}
  function showSourcePage(page:number){initialSourceIssue.current=undefined;setSourcePageRequest({page});setPanel('preview');requestAnimationFrame(()=>root.current?.querySelector('.online-preview')?.scrollIntoView({block:'start'}))}
  function discardRecovery(keepContent=false){if(!keepContent)setContent(saved);if(recovery)clearOnlineRecovery(recoveryIdentity,recovery.revision);setRecovery(null);setLocalComparison(null);setCompareChoices({});clearComparisonRecovery(recoveryIdentity)}
  function beginLocalCompare(record:OnlineRecovery,next:OnlineBulletinState){
    const nextComparison:OnlineBulletinComparison={documentId:next.documentId,version:next.version,canonicalVersion:next.canonicalVersion,baseRevision:record.revision,localRevision:record.revision,incomingRevision:next.local?.revision??0,units:compareRecoveredComponents(record.baseComponents,record.components,next.local?.document.components??[])}
    setLocalComparison(nextComparison);setCompareChoices(readComparisonRecovery(recoveryIdentity,nextComparison));setMode('compare')
  }
  async function compareConflict(){
    if(!state?.local||operation.current)return
    const record:OnlineRecovery={...recoveryIdentity,revision:state.local.revision,canonicalVersion:state.canonicalVersion,baseComponents:saved,components:content}
    const controller=new AbortController();operation.current=controller;setBusy(true)
    const timeout=setTimeout(()=>controller.abort(),30000)
    try{
      const next=await api.getOnlineBulletinState(edition,controller.signal)
      if(controller.signal.aborted)return
      if(!canAcceptSnapshot(next)){setError('operation');return}
      acceptedState.current=next;latestPublicationState.current=next
      setRecoveryError(!writeOnlineRecovery(record));setRecovery(record);setState(next);setCompareChoices({});beginLocalCompare(record,next);setError(null)
    }catch{setError('operation')}
    finally{clearTimeout(timeout);if(operation.current===controller){operation.current=null;setBusy(false)}}
  }
  function changeCompareChoices(choices:Record<string,Choices[number]>){
    setCompareChoices(choices)
    const current=localComparison??comparison
    if(current)setRecoveryError(!writeComparisonRecovery(recoveryIdentity,current,choices))
  }
  function applyLocal(choices:Choices){
    if(!localComparison)return
    setContent(mergeRecoveredComponents(localComparison.units,choices));discardRecovery(true);setError(null);setMode('edit')
  }
  async function loadHistory(before?:number){setError(null);try{const next=await api.listOnlineBulletinRevisions(edition,{before});setHistory(current=>before&&current?{...next,items:[...current.items,...next.items]}:next)}catch{setError('operation')}}
  async function loadRevision(revision:number,review=false){
    if(operation.current)return
    const controller=new AbortController();operation.current=controller;setBusy(true);setError(null)
    const timeout=setTimeout(()=>controller.abort(),30000)
    try{
      const next=await api.getOnlineBulletinRevision(edition,revision,controller.signal)
      if(controller.signal.aborted)return
      if(next.documentId!==state?.documentId||next.revision!==revision)throw new Error('revision_changed')
      setHistorical(next);setHistory(null);setMode(review?'review':'preview');setPanel('preview');setSourcePageRequest(undefined)
    }catch{if(operation.current===controller)setError('operation')}
    finally{clearTimeout(timeout);if(operation.current===controller){operation.current=null;setBusy(false)}}
  }
  const gate=ordinaryGate(state)
  useEffect(()=>{const proof=publicationProof.current;if(publication==='publish'&&(!proof||!state||state.documentId!==proof.documentId||state.canonicalVersion!==proof.canonicalVersion||state.version!==proof.version||state.local?.revision!==proof.revision||gate&&!proof.takeover))setPublication(null)},[gate,publication,state])
  const automaticUi=!derived&&state?.automation?.autoPublish===true
  const advancedPublication=!derived&&Boolean(gate)&&(automaticUi||(state?.canonicalMetadata.issueNumber??0)>=1739)
  const local=state?.local,issues=editorialReviewIssues(local?.reviewIssues??[],state?.layout ?? null)
  const actionableIssues=issues.filter(issue=>reviewAction(issue)!=='info')
  const pendingIssueCount=state?.confirmed?state?.layout?.status==='failed'?editorialReviewIssues([],state.layout).length:0:actionableIssues.length
  const extractionIssues=state?.extraction?.status==='review_ready'?uniqueIssues(state.extraction.reviewIssues??[]):[]
  const conversionIssues=state?.conversion?.status==='failed'&&!state.derivation?.stale?uniqueIssues(state.conversion.reviewIssues??[]):[]
  const sourceDocument=useMemo(()=>local?withSourceEvidence(local.document,sourceEvidence?.document):undefined,[local,sourceEvidence])
  useEffect(()=>{
    const pending=initialSourceIssue.current
    if(!pending)return
    if(mode!=='review'||pending.documentId!==state?.documentId||pending.revision!==local?.revision){initialSourceIssue.current=undefined;return}
    const page=reviewIssueLocation(sourceDocument,pending.issue).pages[0]
    if(page){initialSourceIssue.current=undefined;setSourcePageRequest({page})}
  },[sourceDocument,mode,state?.documentId,local?.revision])
  const layoutReady=state?.layout?.status==='ready'&&Boolean(local?.document.layoutManifest.layoutValidationHash)
  const reviewReady=Boolean(local)&&canConfirm(issues,layoutReady,!dirty&&!busy&&!localComparison&&!historical&&!comparisonDirty)&&actionableIssues.every(issue=>accepted.has(reviewKey(issue)))
  const requiresRepair=issues.some(issue=>!canConfirm([issue],true,true))
  const reviewedCount=state?.confirmed?actionableIssues.length:actionableIssues.filter(issue=>accepted.has(reviewKey(issue))).length
  const reviewStatus=!canWrite?c.reviewNoWrite:historical?c.reviewCloseHistory:dirty?c.reviewSaveFirst:localComparison||comparisonDirty?c.comparisonPending:requiresRepair?c.reviewFixFirst:!layoutReady?c.reviewWaitLayout:state?.confirmed?c.reviewConfirmed:reviewedCount<actionableIssues.length?c.reviewChooseFirst:actionableIssues.length===0?c.reviewConfirmEmpty:c.reviewConfirmNext
  const reviewControls=local&&state&&<div className="online-review-summary"><strong>{actionableIssues.length?`${c.reviewProgress}: ${reviewedCount} / ${actionableIssues.length}`:c.noIssues}</strong><p role="status">{reviewStatus}</p>{!state.confirmed&&!historical&&<p>{c.reviewBrowserSaved}</p>}<Button isDisabled={!canWrite||!reviewReady||state.confirmed} onPress={()=>void run(signal=>api.confirmOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion,revision:local.revision,layoutValidationHash:local.document.layoutManifest.layoutValidationHash!,pageCount:local.document.pages.length,acceptedIssues:issues.filter(issue=>reviewAction(issue)==='verify')},signal))}>{c.confirm}</Button></div>
  const staleSource=derived&&(Boolean(state?.derivation?.stale)||state?.derivedPublication?.sourceCurrent===false||sourceObservationNeeded)
  const reviewedDraftReady=canPublish&&!staleSource&&Boolean(local)&&(Boolean(state?.confirmed)||canWrite&&actionableIssues.length===0&&reviewReady)&&layoutReady&&!dirty&&!busy&&!localComparison&&!historical&&!comparisonDirty
  const visibleContent=historical?.document.components??content
  const current=visibleContent.find(component=>component.id===selected)??visibleContent[0]
  const processingJob=[state?.extraction,state?.automation?.update,state?.conversion,state?.layout].find(job=>activeJob(job??null))
  const extractionBlocked=!derived&&state?.extraction?.status==='review_ready'&&'resultRevision' in state.extraction&&state.extraction.resultRevision===null
  const extractionResultUnknown=!derived&&!local&&state?.extraction?.status==='review_ready'&&!('resultRevision' in state.extraction)
  const extractionFailure=!derived&&state?.extraction&&(state.extraction.status==='failed'||extractionBlocked)?<ExtractionFailure key={`${state.canonicalVersion}:${state.extraction.id}`} job={state.extraction} issueId={issueId} issueNumber={state.canonicalMetadata.issueNumber} hasDraft={Boolean(local)} loadSource={loadSource}/>:null
  const extractButton=state&&canWrite&&!derived?<Button variant={local?'outline':'primary'} isDisabled={busy||dirty||needsPolling||extractionResultUnknown||Boolean(localComparison)||Boolean(recovery)||comparisonDirty} onPress={()=>{setPollingExpired(false);void run(signal=>api.startOnlineBulletinExtraction({...edition,series:'general',contentLocale:'zh-Hant'},state.version,{canonicalVersion:state.canonicalVersion,retry:state.extraction?.status==='failed'||extractionBlocked,autoPublish:false,notifySubscribers:false},signal))}}><FileText size={16} aria-hidden="true"/>{extractionBlocked?c.retryExtraction:state.extraction?.status==='failed'?c.retry:c.extract}</Button>:null
  const previewDocument=historical?.document??(local?{...local.document,components:content.map(component=>({...component,illustrations:local.document.components.find(saved=>saved.id===component.id)?.illustrations}))}:null)
  const published=Boolean(state?.publishedRevision)
  const hasChanges=dirty||Boolean(state?.local&&state.publishedRevision!==state.local.revision)||Boolean(state?.metadataSyncPending)
  const currentExtractionFailed=Boolean(extractionFailure&&(!published||state?.draftStatus==='extractionFailed'||(state?.production?.status==='failed'&&state.production.jobId===state.extraction?.id)))
  const updateNeeded=!published||hasChanges||automaticUi&&(currentExtractionFailed||state?.automation?.update?.status==='failed')
  const canReprocess=canWrite&&canPublish&&!derived&&state?.automation&&state.canonicalMetadata.issueNumber>=1739&&state.pdfStatus==='published'&&
    published&&local&&state.publishedRevision===local.revision&&!!state.incomingRevision&&!state.metadataSyncPending&&
    !needsPolling&&!error&&!pollingExpired&&!extractionResultUnknown&&!activeJob(state.extraction??null)
  const canRebuildPublishedLayout=published&&local&&state?.publishedRevision===local.revision&&state.pdfStatus==='published'&&
    !state.incomingRevision&&!historical&&error!=='conflict'&&/^v(?:[1-9]|1[0-2])$/.test(local.document.layoutManifest.rendererVersion)
  const memberIssueNumber=state?.publishedMetadata?.issueNumber??state?.canonicalMetadata.issueNumber
  const memberLink=published&&memberIssueNumber?`${readRuntimeConfig().publicSiteUrl}/${contentLocale}/literature-ministry/${memberIssueNumber}/read/general/${contentLocale}`:null
  const versionText=(revision:number)=>c.versionNumber.replace('{n}',String(revision))
  const draftStatusLabel=pendingSavedUpdate?c.savedAwaitingRead.replace('{n}',String(pendingSavedUpdate.revision)):
    dirty?c.dirty:local?`${versionText(local.revision)} · ${canWrite&&!canPublish&&local.revision!==state?.publishedRevision?c.pendingPublisher:c.savedVersion}`:c.noDraftVersion
  const updateLabel=derived?c.updateSimplifiedEdition:c.updateTraditional
  // Publications keep their metadata and layout proof. Prepare a new draft before republishing.
  const prepareMetadataDraft=Boolean(!derived&&!automaticUi&&local&&state?.metadataSyncPending&&
    state.publishedRevision===local.revision&&!state.incomingRevision&&!dirty)
  const saveButton=local&&!derived&&canWrite&&<Button isDisabled={busy||needsPolling||Boolean(historical)||Boolean(localComparison)||Boolean(recovery)||comparisonDirty||invalidStyles||error==='conflict'||(!dirty&&layoutReady&&!prepareMetadataDraft)} onPress={()=>void saveOrUpdate('draft')}><Save size={16} aria-hidden="true"/>{prepareMetadataDraft?c.prepareMetadataDraft:!dirty&&!layoutReady?c.retryLayout:c.saveDraft}</Button>
  const showSave=prepareMetadataDraft||dirty&&(!automaticUi||!canPublish)
  const preview=previewDocument&&state?<BulletinPagePreview key={historical?.revision??'draft'} document={previewDocument} sourceDocument={historical?.document??sourceDocument} canonicalMetadata={historical?.canonicalMetadata??state.canonicalMetadata} loadSource={loadSource} dirty={!historical&&(dirty||!layoutReady)} unsaved={dirty} onReview={()=>setMode('review')} onSelect={historical?undefined:select} selectedComponent={selected} selectedSentence={historical?undefined:location.sentenceId} selectedBlock={historical?undefined:location.blockId} sourcePageRequest={sourcePageRequest}/>:null
  const form=current&&!derived?<StructuredComponentForm key={current.id} component={current} disabled={!canWrite||busy||needsPolling||Boolean(historical)||Boolean(localComparison)||comparisonDirty} onChange={next=>{setContent(all=>all.map(component=>component.id===next.id?next:component));setHistorical(null)}}/>:null
  function capturePublication(next:OnlineBulletinState,takeover:boolean){
    if(!next.local||!canAcceptSnapshot(next))return
    publicationProof.current={documentId:next.documentId,canonicalVersion:next.canonicalVersion,version:next.version,revision:next.local.revision,takeover}
    setPublication('publish')
  }
  const manualPublicationButton=(local&&canPublish&&state?.publishedRevision!==local.revision&&<Button isDisabled={!reviewedDraftReady||Boolean(gate&&!advancedPublication)} onPress={()=>{
    if(!state||!local||!reviewedDraftReady||ordinaryGate()&&!advancedPublication)return
    const takeover=advancedPublication&&Boolean(gate)
    if(state.confirmed)capturePublication(state,takeover)
    else void run(signal=>api.confirmOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion,revision:local.revision,layoutValidationHash:local.document.layoutManifest.layoutValidationHash!,pageCount:local.document.pages.length,acceptedIssues:[]},signal)).then(next=>{
      if(!next)return
      if(!next.confirmed||next.documentId!==state.documentId||next.canonicalVersion!==state.canonicalVersion||next.local?.revision!==local.revision){setError('conflict');return}
      capturePublication(next,takeover)
    })
  }}><Send size={16} aria-hidden="true"/>{advancedPublication?c.manualTakeover:state?.publishedRevision?updateLabel:c.publish}</Button>)
  return <section className="online-editor page-stack" ref={root}>
    <div className="online-editor-chrome">
    <header className="online-editor-header editor-page-header">
      <Link className="online-back-link" aria-label={c.backToIssue} to={`/content/bulletins/${issueId}`}><ArrowLeft size={20} aria-hidden="true"/></Link>
      <div className="online-editor-title"><h1>{c.readingEditor}</h1>{state&&<p className="online-title-meta">{state.canonicalMetadata.issueNumber} · {state.canonicalMetadata.date} · {derived?c.simplified:c.traditional} · {state.canonicalMetadata.title}</p>}</div>
      {memberLink&&<a className="online-reader-link online-header-reader" href={memberLink} target="_blank" rel="noopener noreferrer">{c.viewReader}<ExternalLink size={15} aria-hidden="true"/></a>}
      <div className="online-edition-bar">
        {state&&<dl className="online-edition-versions">
          <div><dt>{c.readerEdition}</dt><dd>{state.publishedRevision?versionText(state.publishedRevision):c.unpublishedVersion}</dd></div>
          <div><dt>{c.draft}</dt><dd role="status">{draftStatusLabel}</dd></div>
        </dl>}
        <div className="online-header-actions">
        {showSave&&saveButton}
        {automaticUi&&local&&canWrite&&canPublish&&updateNeeded&&!needsPolling&&<Button isDisabled={busy||Boolean(historical)||Boolean(localComparison)||Boolean(recovery)||comparisonDirty||invalidStyles||error==='conflict'} onPress={()=>requestAutomaticUpdate()}><Send size={16} aria-hidden="true"/>{dirty?c.saveUpdateTraditional:published?updateLabel:c.publish}</Button>}
        {!automaticUi&&!advancedPublication&&!dirty&&updateNeeded&&manualPublicationButton}
        <details className="online-header-more" onToggle={event=>setAdvancedOpen(event.currentTarget.open)}><summary>{c.moreActions}</summary><div className="online-toolbar-actions">
          <div className="online-recovery-action" ref={setAdvancedActions}/>
        <nav className="online-language-switch" aria-label={c.simplified}><Link aria-current={!derived?'page':undefined} to={`/content/bulletins/${issueId}/online/general/zh-Hant`}>{c.traditional}</Link><Link aria-current={derived?'page':undefined} to={`/content/bulletins/${issueId}/online/general/zh-Hans`}>{c.simplified}</Link></nav>
          {!showSave&&saveButton}
          {local&&!derived&&<Button size="sm" variant="ghost" onPress={()=>void loadHistory()}><History size={16} aria-hidden="true"/>{c.history}</Button>}
          {local&&<Button variant="ghost" onPress={()=>setMode('review')}>{c.reviewHistory}{issues.length>0?` · ${issues.length}`:''}</Button>}
          {canPublish&&published&&<Button size="sm" variant="ghost" isDisabled={busy||dirty} onPress={()=>setPublication('unpublish')}>{c.unpublish}</Button>}
          {canReprocess?<Button variant="outline" isDisabled={busy||dirty||!!historical||!!localComparison||!!recovery||comparisonDirty||invalidStyles} onPress={()=>requestAutomaticUpdate(automaticUi?'draft':'publish')}>{automaticUi?c.extractDraft:c.reprocessPDF}</Button>:local&&(updateNeeded||canRebuildPublishedLayout)&&extractButton}
          {updateNeeded&&(automaticUi||advancedPublication)&&!state?.capabilities?.qualifiedDraftRecovery&&manualPublicationButton}
          {advancedOpen&&state&&!derived&&<SimplifiedDraftControls compact state={state} disabled={!canWrite||dirty||busy||needsPolling||Boolean(recovery)||Boolean(localComparison)||Boolean(historical)||comparisonDirty} onQueue={target=>run(signal=>api.startOnlineBulletinConversion({issueId,series:'general',contentLocale:'zh-Hans'},target?.version??0,{canonicalVersion:state.canonicalVersion,sourceOnlineVersion:state.version,sourceRevision:state.publishedRevision!,retry:simplifiedDraftRetryKind(target,state)!==null},signal))}/>}
          {local&&!derived&&!historical&&<Button variant="outline" isDisabled={!canWrite||busy||dirty||needsPolling||Boolean(state?.incomingRevision)||Boolean(recovery)||comparisonDirty} onPress={()=>setSourceRepair({page:sourcePageRequest?.page??2})}>{c.sourceRepair}</Button>}
        </div></details>
        </div>
      </div>
    </header>
    </div>
    {!state&&!error&&<p role="status">{c.loading}</p>}
    {state&&<>
      <OnlinePublicationStatus hasContextualFeedback={showProcessing||pollingExpired||currentExtractionFailed} actionContainer={advancedActions} onOutcome={setProductOutcome} refreshError={publicationRefreshError} state={state} onSourceObservation={setObservedSource} advanced={advancedOpen} disabled={busy||dirty||Boolean(recovery)||comparisonDirty||Boolean(historical)||Boolean(localComparison)} onRefresh={()=>{setPollRetry(v=>v+1);setTrackingPublication(true)}}/>
      {advancedOpen&&!derived&&canPublish&&state.capabilities?.qualifiedDraftRecovery===true&&(historical||localComparison)&&<p role="status">{controlsCopy.recoveryCurrentOnly}</p>}
      {!derived&&canPublish&&<QualifiedPublicationRecovery actionContainer={advancedActions} showNewOperation={advancedOpen} canPublish={canPublish} accountId={accountId} state={state} api={api} disabled={busy||dirty||Boolean(recovery)||comparisonDirty||Boolean(historical)||Boolean(localComparison)} onRefresh={()=>{setPollRetry(value=>value+1);setTrackingPublication(true)}} onReview={()=>setMode('review')}/>}
    </>}

    {sourceRepair&&state&&<SourceRepairDialog key={`${state.documentId}:${sourceRepair.page}:${sourceRepair.kind}`} state={state} {...sourceRepair} onClose={()=>setSourceRepair(null)} onSourcePage={(page,online)=>setSourcePageRequest({page,...(online?{view:'online' as const}:{})})} onRepair={async input=>{
      let result:Awaited<ReturnType<typeof api.repairOnlineBulletinSource>>|undefined
      const completed=await run(async signal=>{result=await api.repairOnlineBulletinSource({...edition,series:'general',contentLocale:'zh-Hant'},state.version,input,signal)},state.local?.revision)
      if(!completed||!result)throw new Error('source_repair_failed')
      if(result.status==='saved'){setMode('review');setReturnTask(false)}
      return result
    }}/>}
    {returnTask&&mode==='edit'&&<div className="online-return-task"><p>{dirty?c.reviewSaveFirst:needsPolling?c.reviewWaitLayout:c.reviewChanged}</p><Button variant="outline" onPress={()=>{setMode('review');setReturnTask(false)}}>{c.returnToReview}</Button></div>}
    {reviewStorageError&&<p role="alert">{c.reviewBrowserUnavailable}</p>}
    {local&&canPublish&&!state?.confirmed&&actionableIssues.length>0&&layoutReady&&!dirty&&!historical&&<p className="online-publication-hint">{c.confirmBeforePublish}</p>}
    {state?.incomingRevision&&!derived&&<div className="online-candidate-notice"><div><strong>{activeJob(state.extraction??null)?c.previousCandidate:c.candidateReady} · v{state.incomingRevision}</strong><span>{c.currentReview}: {pendingIssueCount}{state.extraction?.status==='review_ready'&&<> · {c.candidateFindings}: {uniqueIssues(state.extraction.reviewIssues??[]).length}</>}</span></div><Button size="sm" variant="outline" isDisabled={busy} onPress={()=>void loadRevision(state.incomingRevision!,true)}>{activeJob(state.extraction??null)?c.previousCandidateReview:c.candidateReview}</Button><Button size="sm" variant="ghost" onPress={()=>setMode('compare')}>{c.compare}</Button></div>}
    {historical&&<div className="online-historical-notice"><strong>{c.readOnlyRevision} · v{historical.revision}</strong><Button size="sm" variant="outline" onPress={()=>{setHistorical(null);setSourcePageRequest(undefined)}}>{c.savedPreview}</Button></div>}
    {pendingSavedUpdate?<div role="alert">{(pendingSavedUpdate.queueRequested?c.checkSavedUpdate:c.checkSavedDraft).replace('{n}',String(pendingSavedUpdate.revision))}<Button variant="outline" size="sm" isDisabled={operationBusy} onPress={()=>void reconcileSavedUpdate(pendingSavedUpdate)}>{c.refreshStatus}</Button></div>:savedUpdateNotice&&state?.documentId===savedUpdateNotice.documentId&&state.canonicalVersion===savedUpdateNotice.canonicalVersion&&local?.revision===savedUpdateNotice.revision&&state.publishedRevision!==local.revision&&!needsPolling&&<p role="status">{c.savedBeforeQueue.replace('{n}',String(savedUpdateNotice.revision))}</p>}
    {error&&!pendingSavedUpdate&&!publication&&!history&&<div role="alert" className="error-notice">{error==='load'?c.loadError:error==='conflict'?c.conflict:c.error}<Button variant="outline" size="sm" isDisabled={busy||comparisonDirty} onPress={()=>dirty?void compareConflict():void run(async()=>{})}>{error==='conflict'?c.compare:c.retry}</Button></div>}
    {invalidStyles&&<p role="alert">{c.rangeError}</p>}
    {comparisonDirty&&<div role="status">{c.comparisonPending}<Button variant="outline" onPress={()=>setMode('compare')}>{c.compare}</Button><Button variant="ghost" isDisabled={busy} onPress={()=>setDiscardChoices(true)}>{c.discardChoices}</Button></div>}
    {discardChoices&&<AlertDialog isOpen title={c.discardChoices} description={c.discardChoicesHint} confirmLabel={c.discardChoices} cancelLabel={c.stay} onOpenChange={setDiscardChoices} onConfirm={()=>{setCompareChoices({});clearComparisonRecovery(recoveryIdentity);setDiscardChoices(false)}}/>}
    {recoveryError&&<p role="alert">{c.recoveryUnavailable}</p>}
    {state?.metadataSyncPending&&<p role="status">{c.metadataPending}</p>}
    {state&&derived&&<div className="online-derived-notice"><span>{state.derivation?.stale?c.sourceStale:c.derivedHint}</span><Link to={`/content/bulletins/${issueId}/online/general/zh-Hant`}>{c.openTraditional}</Link>{derivedRetry&&<Button variant="outline" isDisabled={!canWrite||busy||needsPolling} onPress={retryDerived}>{derivedRetry==='conversion'?state.derivedPublication?journeyCopy.retryConversionPlan:c.retryConversion:state.derivedPublication?journeyCopy.retryLayoutPlan:c.retryLayout}</Button>}</div>}
    {derived&&conversionIssues.length>0&&<ReviewIssueList issues={conversionIssues} accepted={new Set()} onAccept={setAccepted} disabled/>}
    {recovery&&<section className="online-recovery"><h2>{c.recovery}</h2><p>{recovery.revision===local?.revision&&recovery.canonicalVersion===state?.canonicalVersion?c.unsavedHint:c.staleRecovery}</p><Button variant="outline" onPress={()=>{if(recovery.revision===local?.revision&&recovery.canonicalVersion===state?.canonicalVersion){setContent(recovery.components);setRecovery(null)}else if(state)beginLocalCompare(recovery,state)}}>{recovery.revision===local?.revision&&recovery.canonicalVersion===state?.canonicalVersion?c.recover:c.compare}</Button><Button variant="ghost" onPress={()=>discardRecovery()}>{c.discard}</Button></section>}
    {state&&<>
      {local&&currentExtractionFailed&&extractionFailure}
      {(showProcessing||pollingExpired)&&<div className="online-processing" role="status"><LoaderCircle className="online-spinner" size={20} aria-hidden="true"/><div><strong>{pollingExpired?derived&&!knownWorkPending?journeyCopy.publicationUnknown:c.processingDelayed:processingJob?statusLabel(processingJob.status):c.awaitingPublication}</strong><p>{pollingExpired?derived&&!knownWorkPending?journeyCopy.observationPaused:c.processingDelayedHint:processingJob?.status==='queued'?c.queuedHint:c.processingHint}</p></div>{pollingExpired&&<Button size="sm" variant="outline" onPress={()=>{setPollingExpired(false);setTrackingPublication(true);setPollRetry(value=>value+1)}}>{c.refreshStatus}</Button>}</div>}
      {extractionResultUnknown&&<p role="status">{c.extractionResultUnknown}</p>}
      {!local?<div className={extractionFailure?'online-failed-start':'online-empty'}>{extractionFailure??<><FileText size={32} aria-hidden="true"/><h2>{showProcessing?c.preparingContent:extractionIssues.length?c.reviewRequired:derived?c.simplified:c.startEditing}</h2>{!extractionResultUnknown&&extractionIssues.length?<ReviewIssueList issues={extractionIssues} accepted={new Set()} onAccept={setAccepted} disabled/>:<p>{showProcessing?c.processingHint:derived?c.derivedHint:c.extractHint}</p>}</>}{!needsPolling&&extractButton}</div>:<>
      {!productOutcome&&state.layout?.status==='failed'&&!published&&<p role="alert">{c.layoutFailed} · {c.repair}</p>}
      <Tabs label={c.title} selectedKey={mode==='edit'?'overview':mode} onSelectionChange={key=>{
        if(key==='overview')setPanel('content')
        setMode(key)
      }} items={[
        {id:'overview',label:c.content,content:<BulletinReadingWorkspace
          components={visibleContent} current={current} original={historical?.document??sourceDocument} compact={compact}
          comparing={panel==='preview'} editing={mode==='edit'&&!derived&&!historical} canEdit={!derived&&Boolean(current)&&!historical&&canWrite}
          disabled={busy||comparisonDirty||Boolean(localComparison)} form={form} preview={preview}
          onSelect={id=>{setSelected(id);setMode('overview');setPanel('content');setSourcePageRequest(undefined)}}
          onEdit={()=>current&&select(current.id)} onFinish={()=>setMode('overview')}
          onCompare={page=>{setSourcePageRequest({page});setPanel('preview')}}
          onClose={()=>{setPanel('content');setSourcePageRequest(undefined)}}/>},
        {id:'preview',label:c.preview,content:preview},
        {id:'review',label:c.review,content:local?<div className="online-review-workspace"><div>{reviewControls}{!historical&&state.layout?.status==='failed'&&!issues.some(issue=>issue.code==='layout_validation_failed')&&<p role="alert">{c.systemLayoutFailure} · {state.layout.id} · {c.layoutAttempts} {state.layout.attempts}</p>}<ReviewIssueList canonicalMetadata={historical?.canonicalMetadata??state.canonicalMetadata} issues={historical?.reviewIssues??issues} document={historical?.document??sourceDocument??local.document} currentComponents={historical?undefined:content} accepted={historical?new Set():accepted} onAccept={acceptIssues} onRepair={!historical&&!derived?issue=>setSourceRepair({page:reviewIssueLocation(local?.document,issue).pages[0],kind:'image'}):undefined} guided={!historical} onSelect={historical?undefined:select} onSourcePage={showSourcePage} onMetadata={historical?undefined:()=>navigate(`/content/bulletins/${issueId}`)} confirmed={!historical&&state.confirmed} disabled={!canWrite||dirty||busy||Boolean(historical)||comparisonDirty}/></div>{preview}</div>:<p>{c.pending}</p>},
        {id:'compare',label:c.compare,content:localComparison?<ThreeWayCompare components={content} choices={compareChoices} onChoicesChange={changeCompareChoices} key={`local-${localComparison.version}`} comparison={localComparison} disabled={!canWrite||busy} onApply={applyLocal}/>:comparison?<ThreeWayCompare components={content} choices={compareChoices} onChoicesChange={changeCompareChoices} key={`${comparison.version}`} comparison={comparison} disabled={!canWrite||busy||dirty} onApply={choices=>void run(signal=>api.applyOnlineBulletinComparison(edition,comparison.version,{canonicalVersion:comparison.canonicalVersion,baseRevision:comparison.baseRevision,localRevision:comparison.localRevision,incomingRevision:comparison.incomingRevision,choices},signal))}/>:<p>{dirty?c.unsavedHint:state.incomingRevision?c.loading:c.noIssues}</p>},
      ].filter(item=>item.id==='compare'?!derived&&(Boolean(state.incomingRevision)||Boolean(localComparison)||comparisonDirty):item.id==='review'?pendingIssueCount>0||mode==='review':true)}/>
      {derived&&!needsPolling&&!state.confirmed&&<details><summary>{c.advancedHandling}</summary><div className="online-derived-review"><ReviewIssueList canonicalMetadata={state.canonicalMetadata} issues={issues} document={sourceDocument??local.document} accepted={accepted} onAccept={acceptIssues} disabled={!canWrite||busy||Boolean(state.derivation?.stale)}/><Button variant="outline" isDisabled={!canWrite||!reviewReady||state.confirmed||Boolean(state.derivation?.stale)} onPress={()=>void run(signal=>api.confirmOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion,revision:local.revision,layoutValidationHash:local.document.layoutManifest.layoutValidationHash!,pageCount:local.document.pages.length,acceptedIssues:issues.filter(issue=>reviewAction(issue)==='verify')},signal))}>{c.confirm}</Button></div></details>}

      </>}
    </>}
    {blocker.state==='blocked'&&<AlertDialog isOpen title={c.unsaved} description={c.unsavedHint} confirmLabel={c.leave} cancelLabel={c.stay} onOpenChange={open=>{if(!open)blocker.reset()}} onConfirm={()=>blocker.proceed()}/>}
    {automaticConfirmation&&<AlertDialog isOpen title={automaticConfirmation.reprocess==='draft'?c.extractDraft:automaticConfirmation.reprocess?c.reprocessPDF:c.updateTraditional} confirmVariant="primary"
      description={<>{state?.publishedRevision&&<>{c.currentMemberVersion.replace('{n}',String(state.publishedRevision))} </>}{automaticConfirmation.reprocess==='draft'?c.extractDraftHint:automaticConfirmation.reprocess?c.reprocessHint:c.queueMemberUpdate}</>}
      confirmLabel={automaticConfirmation.reprocess==='draft'?c.extractDraft:c.confirmMemberUpdate} cancelLabel={c.cancelMemberUpdate} onOpenChange={open=>{if(!open)setAutomaticConfirmation(null)}} onConfirm={automaticallyPublish}/>}
    {publication==='publish'&&state&&local&&<PublicationDialog state={state} edition={edition} api={api} busy={busy} takeover={publicationProof.current?.takeover} error={error?(error==='conflict'?c.conflict:c.error):undefined} onClose={()=>setPublication(null)} onPublish={mappings=>{const proof=publicationProof.current,next=latestPublicationState.current;if(!proof||!next||staleSource||next.documentId!==proof.documentId||next.version!==proof.version||next.canonicalVersion!==proof.canonicalVersion||next.local?.revision!==proof.revision||ordinaryGate()&&!proof.takeover){setPublication(null);return Promise.resolve(undefined)}return run(signal=>api.publishOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion,revision:local.revision,mappings},signal))}}/>}
    {publication==='unpublish'&&state&&<AlertDialog isOpen title={c.unpublish} description={<>{c.unpublishHint}{error&&<span role="alert">{error==='conflict'?c.conflict:c.error}</span>}</>} confirmLabel={c.unpublish} cancelLabel={c.stay} onOpenChange={open=>{if(!open)setPublication(null)}} onConfirm={async()=>{if(!await run(signal=>api.unpublishOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion},signal)))throw new Error('publication_failed')}}/>}
    {history&&state&&<Dialog isOpen title={c.history} closeLabel={c.done} onOpenChange={open=>{if(!open)setHistory(null)}}>{error&&<p role="alert">{error==='conflict'?c.conflict:c.error}</p>}{history.items.map(item=><div className="revision-row" key={item.revision}><span>v{item.revision} · {item.createdAt}</span><Button variant="outline" isDisabled={busy} onPress={()=>void loadRevision(item.revision)}>{c.preview}</Button>{canPublish&&<Button variant="outline" isDisabled={dirty||busy||comparisonDirty} onPress={()=>void run(signal=>api.restoreOnlineBulletinRevision(edition,item.revision,state.version,{canonicalVersion:state.canonicalVersion},signal)).then(ok=>{if(ok)setHistory(null)})}>{c.restore}</Button>}</div>)}{history.nextBefore!==null&&<Button onPress={()=>void loadHistory(history.nextBefore!)}>{c.next}</Button>}</Dialog>}
  </section>
}
