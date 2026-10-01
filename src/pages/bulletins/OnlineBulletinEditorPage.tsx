import {AlertDialog,Button,Dialog,Drawer,StatusBadge,Tabs} from '@hallelujahhomechurch/ui'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Link,useBlocker,useParams} from 'react-router-dom'
import type {OnlineBulletinState,OnlineBulletinSelector,OnlineBulletinComparison,OnlineBulletinCompareInput,components} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {readOnlineRecovery,writeOnlineRecovery,clearOnlineRecovery,type OnlineRecovery} from '../../lib/online-bulletin-recovery'
import {ComponentTree} from './ComponentTree'
import {StructuredComponentForm} from './StructuredComponentForm'
import {BulletinPagePreview} from './BulletinPagePreview'
import {ReviewIssueList} from './ReviewIssueList'
import {ThreeWayCompare} from './ThreeWayCompare'
import {PublicationDialog} from './PublicationDialog'
import {editableComponents,canConfirm,reviewKey,compareRecoveredComponents,mergeRecoveredComponents,type Component} from './online-content'
import {useOnlineCopy} from './online-copy'
import './online-editor.css'

type RevisionPage=components['schemas']['OnlineBulletinRevisionPage']
type Historical=components['schemas']['OnlineBulletinHistoricalRevision']
type Choices=NonNullable<OnlineBulletinCompareInput['choices']>
const activeJob=(job:OnlineBulletinState['layout'])=>Boolean(job&&['queued','parsing','validating'].includes(job.status))

export function OnlineBulletinEditorPage() {
  const {issueId,series,contentLocale}=useParams(),{profile}=useAuth(),c=useOnlineCopy()
  if(!issueId||series!=='general'||contentLocale!=='zh-Hant'||!profile?.id)return <p role="alert">{c.unsupported}</p>
  return <Editor key={`${profile.id}:${issueId}:${series}:${contentLocale}`} accountId={profile.id} issueId={issueId}/>
}

function Editor({accountId,issueId}:{accountId:string;issueId:string}) {
  const {cmsApi,profile}=useAuth(),api=cmsApi.onlineBulletins,c=useOnlineCopy()
  const statusLabel=(status:string)=>({notStarted:c.notStarted,extracting:c.extracting,reviewRequired:c.reviewRequired,ready:c.ready,published:c.published,extractionFailed:c.extractionFailed,queued:c.queued,parsing:c.parsing,validating:c.validating,review_ready:c.review_ready,failed:c.failed,superseded:c.superseded} as Record<string,string>)[status]??c.unknown
  const edition=useMemo<OnlineBulletinSelector>(()=>({issueId,series:'general',contentLocale:'zh-Hant'}),[issueId])
  const canWrite=hasPermission(profile,'cms:bulletins:write'),canPublish=hasPermission(profile,'cms:bulletins:publish')
  const [state,setState]=useState<OnlineBulletinState|null>(null),[content,setContent]=useState<Component[]>([])
  const [selected,setSelected]=useState(''),[mode,setMode]=useState('edit'),[panel,setPanel]=useState('content')
  const [compact,setCompact]=useState(true),[drawer,setDrawer]=useState(false),root=useRef<HTMLDivElement>(null)
  const [error,setError]=useState<'load'|'operation'|'conflict'|null>(null),[busy,setBusy]=useState(false)
  const operation=useRef<AbortController|null>(null)
  const [accepted,setAccepted]=useState(new Set<string>())
  const [comparison,setComparison]=useState<OnlineBulletinComparison|null>(null)
  const [localComparison,setLocalComparison]=useState<OnlineBulletinComparison|null>(null)
  const [recovery,setRecovery]=useState<OnlineRecovery|null>(null),[recoveryError,setRecoveryError]=useState(false)
  const [history,setHistory]=useState<RevisionPage|null>(null),[historical,setHistorical]=useState<Historical|null>(null)
  const [publication,setPublication]=useState<'publish'|'unpublish'|null>(null)
  const saved=useMemo(()=>state?.local?editableComponents(state.local.document.components):[],[state?.local])
  const dirty=Boolean(state?.local&&JSON.stringify(content)!==JSON.stringify(saved))
  const blocker=useBlocker(({currentLocation,nextLocation})=>(dirty||busy)&&(currentLocation.pathname!==nextLocation.pathname||currentLocation.search!==nextLocation.search))
  const replace=useCallback((next:OnlineBulletinState)=>{
    setState(next);setContent(next.local?editableComponents(next.local.document.components):[])
    setAccepted(new Set(next.confirmed?next.local?.reviewIssues.map(reviewKey):[]))
    setSelected(current=>next.local?.document.components.some(component=>component.id===current)?current:next.local?.document.components[0]?.id??'')
  },[])
  useEffect(()=>{
    const controller=new AbortController()
    void api.getOnlineBulletinState(edition,controller.signal).then(next=>{if(controller.signal.aborted)return;replace(next);setRecovery(readOnlineRecovery(accountId,issueId))}).catch(()=>{if(!controller.signal.aborted)setError('load')})
    return()=>{controller.abort();operation.current?.abort()}
  },[api,edition,replace,accountId,issueId])
  useEffect(()=>{
    if(!root.current||typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(entries=>setCompact(entries[0]!.contentRect.width<1200));observer.observe(root.current);return()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(!dirty&&!busy)return
    const guard=(event:BeforeUnloadEvent)=>event.preventDefault()
    window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)
  },[dirty,busy])
  useEffect(()=>{
    if(!dirty||!state?.local||recovery||localComparison)return
    const timer=setTimeout(()=>setRecoveryError(!writeOnlineRecovery({accountId,issueId,series:'general',contentLocale:'zh-Hant',revision:state.local!.revision,canonicalVersion:state.canonicalVersion,components:editableComponents(content),baseComponents:saved})),300)
    return()=>clearTimeout(timer)
  },[accountId,issueId,dirty,content,saved,state?.local,state?.canonicalVersion,recovery,localComparison])
  const needsPolling=activeJob(state?.layout??null)||activeJob(state?.extraction??null)
  useEffect(()=>{
    if(!needsPolling||dirty||busy||recovery||localComparison)return
    return startBoundedPolling({poll:async signal=>{const next=await api.getOnlineBulletinState(edition,signal);if(!signal.aborted)replace(next);return activeJob(next.layout)||activeJob(next.extraction)},onError:()=>setError('operation'),onTimeout:()=>setError('operation')})
  },[api,edition,replace,needsPolling,dirty,busy,recovery,localComparison])
  useEffect(()=>{
    if(mode!=='compare'||!state?.incomingRevision||dirty||localComparison)return
    const controller=new AbortController();setComparison(null)
    void api.getOnlineBulletinComparison(edition,controller.signal).then(next=>{if(!controller.signal.aborted)setComparison(next)}).catch(()=>{if(!controller.signal.aborted)setError('operation')})
    return()=>controller.abort()
  },[api,edition,mode,state?.incomingRevision,state?.version,dirty,localComparison])
  const loadSource=useCallback(async(signal:AbortSignal)=>{
    const source=await api.getOnlineBulletinSourcePDF(edition,signal)
    if(source.canonicalVersion!==state?.canonicalVersion)throw new Error('source_version_changed')
    return source
  },[api,edition,state?.canonicalVersion])
  async function run(action:(signal:AbortSignal)=>Promise<unknown>,clearRevision?:number) {
    if(operation.current)return
    const controller=new AbortController();operation.current=controller;setBusy(true);setError(null)
    const timeout=setTimeout(()=>controller.abort(),30000)
    try {
      await action(controller.signal)
      const next=await api.getOnlineBulletinState(edition,controller.signal)
      if(controller.signal.aborted)return
      replace(next);setHistorical(null);setPublication(null)
      if(clearRevision!==undefined)clearOnlineRecovery(accountId,issueId,clearRevision)
      return true
    }catch(nextError){if(operation.current===controller)setError(typeof nextError==='object'&&nextError!==null&&'status' in nextError&&nextError.status===409?'conflict':'operation');return false}
    finally{clearTimeout(timeout);if(operation.current===controller){operation.current=null;setBusy(false)}}
  }
  function select(id:string){setSelected(id);setPanel('content');setDrawer(false);setMode('edit')}
  function discardRecovery(keepContent=false){if(!keepContent)setContent(saved);if(recovery)clearOnlineRecovery(accountId,issueId,recovery.revision);setRecovery(null);setLocalComparison(null)}
  function beginLocalCompare(record:OnlineRecovery,next:OnlineBulletinState){
    setLocalComparison({documentId:next.documentId,version:next.version,canonicalVersion:next.canonicalVersion,baseRevision:record.revision,localRevision:record.revision,incomingRevision:next.local?.revision??0,units:compareRecoveredComponents(record.baseComponents,record.components,next.local?.document.components??[])});setMode('compare')
  }
  async function compareConflict(){
    if(!state?.local)return
    const next=await api.getOnlineBulletinState(edition).catch(()=>null)
    if(!next){setError('operation');return}
    const record:OnlineRecovery={accountId,issueId,series:'general',contentLocale:'zh-Hant',revision:state.local.revision,canonicalVersion:state.canonicalVersion,baseComponents:saved,components:content}
    setRecovery(record);setState(next);beginLocalCompare(record,next)
  }
  function applyLocal(choices:Choices){
    if(!localComparison)return
    setContent(mergeRecoveredComponents(localComparison.units,choices));discardRecovery(true);setError(null);setMode('edit')
  }
  async function loadHistory(before?:number){try{const next=await api.listOnlineBulletinRevisions(edition,{before});setHistory(current=>before&&current?{...next,items:[...current.items,...next.items]}:next)}catch{setError('operation')}}
  const local=state?.local,issues=local?.reviewIssues??[]
  const layoutReady=state?.layout?.status==='ready'&&Boolean(local?.document.layoutManifest.layoutValidationHash)
  const reviewReady=Boolean(local)&&canConfirm(issues,layoutReady,!dirty&&!busy&&!localComparison)&&issues.every(issue=>accepted.has(reviewKey(issue)))
  const publishReady=canPublish&&Boolean(local)&&Boolean(state?.confirmed)&&layoutReady&&state?.pdfStatus==='published'&&!dirty&&!busy&&!localComparison&&!historical
  const current=content.find(component=>component.id===selected)
  const previewDocument=historical?.document??(local?{...local.document,components:content}:null)
  const preview=previewDocument&&state?<BulletinPagePreview key={historical?.revision??'draft'} document={previewDocument} sourceDocument={historical?.document??local?.document} canonicalMetadata={historical?.canonicalMetadata??state.canonicalMetadata} loadSource={loadSource} dirty={!historical&&(dirty||!layoutReady)} onSelect={select}/>:null
  const form=current?<StructuredComponentForm key={current.id} component={current} disabled={!canWrite||busy||Boolean(localComparison)} onChange={next=>{setContent(all=>all.map(component=>component.id===next.id?next:component));setHistorical(null)}}/>:null
  return <section className="online-editor page-stack" ref={root}>
    <header className="online-editor-header"><div><Link to={`/content/bulletins/${issueId}`}>{c.title}</Link><h1>{state?.canonicalMetadata.title??c.title}</h1><p>{state?.canonicalMetadata.issueNumber} · {state?.canonicalMetadata.date}</p></div><div className="online-header-actions">
      <span role="status">{busy?c.saving:dirty?c.dirty:needsPolling?c.pending:c.saved}</span>
      <Button isDisabled={!canWrite||!dirty||busy||Boolean(localComparison)||Boolean(recovery)} onPress={()=>state&&local&&void run(signal=>api.saveOnlineBulletinDraft(edition,state.version,{canonicalVersion:state.canonicalVersion,components:editableComponents(content)},signal),local.revision)}>{c.save}</Button>
      {canPublish&&<Button isDisabled={!publishReady} onPress={()=>setPublication('publish')}>{c.publish}</Button>}
    </div></header>
    {error&&!publication&&<div role="alert" className="error-notice">{error==='load'?c.loadError:error==='conflict'?c.conflict:c.error}<Button variant="outline" size="sm" onPress={()=>dirty?void compareConflict():void run(async()=>{})}>{error==='conflict'?c.compare:c.retry}</Button></div>}
    {recoveryError&&<p role="alert">{c.recoveryUnavailable}</p>}
    {state?.metadataSyncPending&&<p role="status">{c.metadataPending}</p>}
    {recovery&&<section className="online-recovery"><h2>{c.recovery}</h2><p>{recovery.revision===local?.revision&&recovery.canonicalVersion===state?.canonicalVersion?c.unsavedHint:c.staleRecovery}</p><Button variant="outline" onPress={()=>{if(recovery.revision===local?.revision&&recovery.canonicalVersion===state?.canonicalVersion){setContent(recovery.components);setRecovery(null)}else if(state)beginLocalCompare(recovery,state)}}>{recovery.revision===local?.revision&&recovery.canonicalVersion===state?.canonicalVersion?c.recover:c.compare}</Button><Button variant="ghost" onPress={()=>discardRecovery()}>{c.discard}</Button></section>}
    {state&&<>
      <div className="online-toolbar"><StatusBadge>{statusLabel(state.draftStatus)}</StatusBadge>{state.extraction&&<span>{statusLabel(state.extraction.status)} · {state.extraction.attempts}</span>}{canWrite&&<Button variant="outline" isDisabled={busy||dirty||needsPolling||Boolean(localComparison)||Boolean(recovery)} onPress={()=>void run(signal=>api.startOnlineBulletinExtraction(edition,state.version,{canonicalVersion:state.canonicalVersion,retry:state.extraction?.status==='failed'},signal))}>{state.extraction?.status==='failed'?c.retry:c.extract}</Button>}<Button variant="ghost" onPress={()=>void loadHistory()}>{c.history}</Button>{canPublish&&state.publishedRevision!==null&&<Button variant="ghost" isDisabled={busy||dirty} onPress={()=>setPublication('unpublish')}>{c.unpublish}</Button>}</div>
      <p className="online-field-hint">{c.validationRequired}</p>
      <Tabs label={c.title} selectedKey={mode} onSelectionChange={setMode} items={[
        {id:'edit',label:c.edit,content:<div className="online-workspace">{compact?<><Drawer title={c.tree} isOpen={drawer} onOpenChange={setDrawer} closeLabel={c.done}><ComponentTree components={content} selected={selected} onSelect={select}/></Drawer><Button className="online-tree-trigger" variant="outline" onPress={()=>setDrawer(true)}>{c.tree}</Button><Tabs label={c.edit} selectedKey={panel} onSelectionChange={setPanel} items={[{id:'content',label:c.content,content:form},{id:'preview',label:c.preview,content:preview}]}/></>:<><ComponentTree components={content} selected={selected} onSelect={select}/><div>{form}</div>{preview}</>}</div>},
        {id:'review',label:c.review,content:local?<div className="online-review-workspace"><div><ReviewIssueList issues={issues} document={local.document} accepted={accepted} onAccept={setAccepted} onSelect={select} disabled={!canWrite||dirty||busy}/><Button isDisabled={!canWrite||!reviewReady} onPress={()=>void run(signal=>api.confirmOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion,revision:local.revision,layoutValidationHash:local.document.layoutManifest.layoutValidationHash!,pageCount:local.document.pages.length,acceptedIssues:issues},signal))}>{c.confirm}</Button></div>{preview}</div>:<p>{c.pending}</p>},
        {id:'compare',label:c.compare,content:localComparison?<ThreeWayCompare key={`local-${localComparison.version}`} comparison={localComparison} disabled={!canWrite||busy} onApply={applyLocal}/>:comparison?<ThreeWayCompare key={`${comparison.version}`} comparison={comparison} disabled={!canWrite||busy||dirty} onApply={choices=>void run(signal=>api.applyOnlineBulletinComparison(edition,comparison.version,{canonicalVersion:comparison.canonicalVersion,baseRevision:comparison.baseRevision,localRevision:comparison.localRevision,incomingRevision:comparison.incomingRevision,choices},signal))}/>:<p>{dirty?c.unsavedHint:state.incomingRevision?c.loading:c.noIssues}</p>},
      ]}/>
    </>}
    {blocker.state==='blocked'&&<AlertDialog isOpen title={c.unsaved} description={c.unsavedHint} confirmLabel={c.leave} cancelLabel={c.stay} onOpenChange={open=>{if(!open)blocker.reset()}} onConfirm={()=>blocker.proceed()}/>}
    {publication==='publish'&&state&&local&&<PublicationDialog state={state} edition={edition} api={api} busy={busy} error={error?(error==='conflict'?c.conflict:c.error):undefined} onClose={()=>setPublication(null)} onPublish={mappings=>run(signal=>api.publishOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion,revision:local.revision,mappings},signal))}/>}
    {publication==='unpublish'&&state&&<AlertDialog isOpen title={c.unpublish} description={<>{c.unpublishHint}{error&&<span role="alert">{error==='conflict'?c.conflict:c.error}</span>}</>} confirmLabel={c.unpublish} cancelLabel={c.stay} onOpenChange={open=>{if(!open)setPublication(null)}} onConfirm={async()=>{if(!await run(signal=>api.unpublishOnlineBulletin(edition,state.version,{canonicalVersion:state.canonicalVersion},signal)))throw new Error('publication_failed')}}/>}
    {history&&state&&<Dialog isOpen title={c.history} closeLabel={c.done} onOpenChange={open=>{if(!open)setHistory(null)}}>{history.items.map(item=><div className="revision-row" key={item.revision}><span>v{item.revision} · {item.createdAt}</span><Button variant="outline" onPress={async()=>{try{setHistorical(await api.getOnlineBulletinRevision(edition,item.revision));setHistory(null);setMode('edit');setPanel('preview')}catch{setError('operation')}}}>{c.preview}</Button>{canPublish&&<Button variant="outline" isDisabled={dirty||busy} onPress={()=>void run(signal=>api.restoreOnlineBulletinRevision(edition,item.revision,state.version,{canonicalVersion:state.canonicalVersion},signal)).then(ok=>{if(ok)setHistory(null)})}>{c.restore}</Button>}</div>)}{history.nextBefore!==null&&<Button onPress={()=>void loadHistory(history.nextBefore!)}>{c.next}</Button>}</Dialog>}
    {historical&&<Button variant="outline" onPress={()=>setHistorical(null)}>{c.savedPreview}</Button>}
  </section>
}
