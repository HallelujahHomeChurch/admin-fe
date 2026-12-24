import {StudioChat} from './StudioChat'
import {AlertDialog,Button,Input,Label,Modal,StatusBadge,Tabs,TextField} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type BroadcastView,type StudioBroadcast,type BroadcastMutationResult,type BroadcastUpdateInput} from '@hallelujahhomechurch/hhc-web-client'
import {Fragment,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {BroadcastPreview} from './BroadcastPreview'
import {BroadcastSharePreview} from './BroadcastSharePreview'
import {ArrowLeft,Share2} from 'lucide-react'
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom'
import {analyticsLabels} from './analytics-labels'
import {analyticsReturnHref, recordingAnalyticsPath} from './recording-analytics-query'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useUnsavedChanges} from '../../lib/use-unsaved-changes'
import {useReleaseHold} from '../../lib/use-release-hold'
import {useLocale} from '../../preferences/locale-context'
import {broadcastLabels,broadcastPhases} from './broadcast-labels'
import {BroadcastSourceConnection} from './BroadcastSourceConnection'
import {StudioEventSource} from './StudioEventSource'
import {BroadcastThumbnailField,type ThumbnailDraft} from './BroadcastThumbnailField'
import './studio-control-room.css'
import {StudioMetrics} from './StudioMetrics'
import {StudioSignalMessages} from './StudioSignalMessages'
import {isStudioDesktop,useDesktopStudio} from './studio-desktop'
import {StudioMonitorLayout} from './StudioMonitorLayout'
import {studioLabels,studioRoomLabels} from './studio-labels'
import {liveMediaNotice, mediaSequence, mediaTime, observePublication, type PublicationProgress, type StudioHealth} from './live-media-notice'
import {directSignalLabels} from './direct-signal-labels'
import {LiveCoverSettingsEditor} from './LiveCoverSettingsEditor'
import {BroadcastCoverPreview} from './BroadcastCoverPreview'

const mediaNoticeStates = {
 awaitingPublication: 'waiting',
 behind: 'interrupted',
 stalled: 'interrupted',
 catchingUp: 'recovering',
 inputUnconfirmed: 'unknown',
 staleMedia: 'unknown',
 noTimestamps: 'unknown',
} as const

function samePolicy(a:BroadcastView['policy'],b:BroadcastView['policy']){return a.autoStart===b.autoStart&&a.autoEnd===b.autoEnd&&a.autoPublish===b.autoPublish}
function sameSchedule(a:string|null|undefined,b:string|null|undefined){return (a??null)===(b??null)||Boolean(a&&b&&Date.parse(a)===Date.parse(b))}
function sameMetadata(a:BroadcastView,b:BroadcastView){return a.title===b.title&&a.description===b.description&&sameSchedule(a.scheduledAt,b.scheduledAt)&&samePolicy(a.policy,b.policy)&&JSON.stringify(a.cover.selection)===JSON.stringify(b.cover.selection)}

type MutationIntent=BroadcastUpdateInput&{reason?:string}
export function BroadcastControlPage(){
 const {recordingId=''}=useParams();return <BroadcastControlRoom key={recordingId} recordingId={recordingId}/>
}
export function BroadcastControlRoom({recordingId,onDirtyChange,navigationBusy=false,onSelectSource,onDirectComplete,directAction}:{directAction?:{label:string;openExisting:boolean;inputReleased:boolean;available:boolean;disabled:boolean;retryPending?:boolean;scheduledTarget?:string|null;prepare:(title?:string)=>void};onDirectComplete?:()=>void;onSelectSource?:(id:string)=>void;recordingId:string;onDirtyChange?:(dirty:boolean)=>void;navigationBusy?:boolean}){
 const desktop=useDesktopStudio()
 const navigate=useNavigate()
 const {search}=useLocation()
 const analyticsReturn=analyticsReturnHref(search)
 const recordingHref=`/content/recordings/${recordingId}${analyticsReturn ? search : ''}`
 const {cmsApi,profile}=useAuth(),{locale,messages}=useLocale(),t=broadcastLabels[locale],phases=broadcastPhases[locale]
 const reportLabels=analyticsLabels[locale]
 const canWrite=hasPermission(profile,'cms:recordings:write'),canPublish=canWrite&&hasPermission(profile,'cms:recordings:publish')
 const [editing,setEditing]=useState(false),[inputBusy,setInputBusy]=useState(false)
 const [nextTitle,setNextTitle]=useState<string|null>(null)
 const wasMonitoringDirect=useRef(false)
 const [dismissedEnd,setDismissedEnd]=useState(false)
 const observedOpenDirect=useRef(false),signalText=directSignalLabels[locale]
 const [coverDraft,setCoverDraft]=useState<BroadcastUpdateInput['cover']>(),[coverBlocked,setCoverBlocked]=useState(false)
 const coverDraftRef=useRef<BroadcastUpdateInput['cover']>(undefined)
 const updateCoverDraft=useCallback((draft:ThumbnailDraft)=>{const next=draft.changed?draft.selection:undefined;if(JSON.stringify(next)!==JSON.stringify(coverDraftRef.current))intents.current.delete('save');coverDraftRef.current=next;setCoverDraft(next);setCoverDirty(draft.changed||draft.blocked);setCoverBlocked(draft.blocked)},[])
 const [monitorTab,setMonitorTab]=useState('settings')
 const [monitorPanel,setMonitorPanel]=useState<'chat'|'information'>('information')
 const observedLive=useRef(false)
 const [shareRetry,setShareRetry]=useState(0)
 const retryShare=()=>{setShare(null);setShareRetry(value=>value+1)}
 const [share,setShare]=useState<{recordingId:string;url:string}|null>(null)
 useEffect(()=>{
  const abort=new AbortController()
  void cmsApi.getRecording(recordingId,abort.signal).then(recording=>{if(!abort.signal.aborted)setShare({recordingId,url:recording.publicId&&/^[A-Za-z0-9_-]{11}$/.test(recording.publicId)?`https://www.alive.org.tw/video/${recording.publicId}`:''})}).catch(()=>{if(!abort.signal.aborted)setShare({recordingId,url:''})})
  return()=>abort.abort()
 },[cmsApi,recordingId,shareRetry])
 const shareUrl=share?.recordingId===recordingId?share.url:''
 const sharePending=share?.recordingId!==recordingId
 const [progress,setProgress]=useState<PublicationProgress|null>(null)
 const [studio,setStudio]=useState<StudioBroadcast|null>(null)
 const [broadcast,setBroadcast]=useState<BroadcastView|null>(null),[title,setTitle]=useState(''),[description,setDescription]=useState(''),[scheduledAt,setScheduledAt]=useState(''),[policy,setPolicy]=useState({autoStart:false,autoEnd:true,autoPublish:true})
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[readError,setReadError]=useState(false),[conflict,setConflict]=useState(false),[reload,setReload]=useState(0),[coverDirty,setCoverDirty]=useState(false),[keyDirty,setKeyDirty]=useState(false),[reason,setReason]=useState(''),[now,setNow]=useState(Date.now())
 const room=useRef<HTMLElement>(null)
 const phoneRoom=Boolean(studio&&studio.mode!=='legacy'&&broadcast&&!desktop)
 useEffect(()=>{
  const viewport=window.visualViewport,element=room.current
  if(!phoneRoom||!viewport||!element)return
  // iOS can resize just the visual viewport when the chat keyboard opens.
  const fit=()=>{
   if(viewport.scale!==1){element.style.removeProperty('--studio-visible-height');return}
   element.style.setProperty('--studio-visible-height',viewport.height+'px')
  }
  fit()
  viewport.addEventListener('resize',fit)
  return ()=>{viewport.removeEventListener('resize',fit);element.style.removeProperty('--studio-visible-height')}
 },[phoneRoom])
 const current=useRef(broadcast);current.current=broadcast
 const policyChanged=Boolean(broadcast&&!samePolicy(policy,broadcast.policy))
 const metadataDirty=Boolean(broadcast&&(title!==broadcast.title||description!==broadcast.description||scheduledAt!==(broadcast.scheduledAt??'')||policyChanged))
 const metadataDirtyRef=useRef(metadataDirty);metadataDirtyRef.current=metadataDirty||coverDirty
 const dirty=metadataDirty||coverDirty||keyDirty
 useEffect(()=>{onDirtyChange?.(dirty||Boolean(busy));return()=>onDirtyChange?.(false)},[dirty,busy,onDirtyChange])
 const unsaved=useUnsavedChanges(dirty||nextTitle!==null,Boolean(busy)||navigationBusy),request=useRef<AbortController|null>(null),mutationPending=useRef(false),intents=useRef(new Map<string,MutationIntent>())
 useReleaseHold(Boolean(broadcast&&['live','start_pending','end_pending'].includes(broadcast.phase)))
 const acceptBroadcast=useCallback((value:BroadcastView,reset=false)=>{
  if(current.current&&value.revision<current.current.revision)return
  if(value.phase==='live'&&!observedLive.current){
   observedLive.current=true
   if(current.current){
    if(isStudioDesktop()){
     setMonitorTab(tab=>tab==='settings'?'analytics':tab)
    }else{
     setMonitorTab('health')
     setMonitorPanel('information')
    }
   }
  }
  const save=intents.current.get('save')
  const savedIntent=save&&save.title===value.title&&save.description===value.description&&sameSchedule(save.scheduledAt,value.scheduledAt)&&(!save.policy||samePolicy(save.policy,value.policy))&&(!save.cover||JSON.stringify(save.cover)===JSON.stringify(value.cover.selection))
  if(!reset&&current.current&&metadataDirtyRef.current&&!sameMetadata(current.current,value)&&!savedIntent)setConflict(true)
  const observedAt=Date.now()
  setProgress(previous=>observePublication(previous,value,observedAt))
  current.current=value;setBroadcast(value)
  if(reset||!metadataDirtyRef.current){setTitle(value.title);setDescription(value.description);setScheduledAt(value.scheduledAt??'');setPolicy(value.policy)}
 },[])
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{
  const abort=new AbortController();let timer=0,failures=0,first=true,inFlight=false
  const load=async()=>{if(inFlight)return;inFlight=true;window.clearTimeout(timer);try{const metadata=await cmsApi.getStudioBroadcast(recordingId,abort.signal);const value=metadata.broadcast;if(abort.signal.aborted)return
   if(metadata.mode==='direct'&&!['processing','archived','cancelled','failed'].includes(value.phase))observedOpenDirect.current=true
   setStudio(metadata);acceptBroadcast(value,first);first=false;failures=0;setReadError(false)
  }catch{if(!abort.signal.aborted){setReadError(true);failures++}}
   inFlight=false;if(!abort.signal.aborted)timer=window.setTimeout(()=>void load(),document.hidden?60000:failures?Math.min(60000,5000*2**failures)*(0.8+Math.random()*0.4):5000)
  }
  const visible=()=>{if(!document.hidden)void load()};void load();document.addEventListener('visibilitychange',visible)
  return()=>{abort.abort();window.clearTimeout(timer);document.removeEventListener('visibilitychange',visible)}
 },[cmsApi,recordingId,reload,acceptBroadcast])
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer)},[])
 const mutate=async(name:string,action:(input:MutationIntent,signal:AbortSignal)=>Promise<BroadcastMutationResult>,fields:Partial<MutationIntent>={})=>{
  if(navigationBusy||!current.current||mutationPending.current||conflict&&name!=='emergency')return
  const input=intents.current.get(name)??{operationKey:crypto.randomUUID(),expectedRevision:current.current.revision,...fields};intents.current.set(name,input)
  mutationPending.current=true;const abort=new AbortController();request.current=abort;setBusy(name);setError('')
  try{const result=await action(input,abort.signal);if(abort.signal.aborted)return;acceptBroadcast(result.broadcast);intents.current.delete(name)
   if(name==='save'){setTitle(result.broadcast.title);setDescription(result.broadcast.description);setScheduledAt(result.broadcast.scheduledAt??'');setPolicy(result.broadcast.policy);if(studio?.mode!=='legacy'){setEditing(false);setCoverDirty(false);setCoverBlocked(false);setCoverDraft(undefined);coverDraftRef.current=undefined}}
  }catch(failure){if(!abort.signal.aborted){const changed=failure instanceof HhcWebApiError&&[409,412].includes(failure.status);if(changed)setConflict(true);else if(failure instanceof HhcWebApiError&&failure.status>=400&&failure.status<500&&![408,429].includes(failure.status))intents.current.delete(name);setError(changed?t.conflict:t.error)}}
  finally{mutationPending.current=false;if(!abort.signal.aborted)setBusy('')}
 }
 const refreshAfterPreparation=async(revision:number)=>{
  const abort=new AbortController();request.current=abort;setBusy('source-refresh')
  try{const metadata=await cmsApi.getStudioBroadcast(recordingId,abort.signal);const value=metadata.broadcast;if(abort.signal.aborted)return
   setStudio(metadata);if(value.revision<revision)throw new Error('Stale broadcast revision')
   acceptBroadcast(value)
  }catch{if(!abort.signal.aborted){setConflict(true);setError(t.conflict)}}
  finally{if(!abort.signal.aborted)setBusy('')}
 }
 const coverApi=useMemo(()=>({getLiveCoverSettings:async(_scope:unknown,signal?:AbortSignal)=>{const value=await cmsApi.getBroadcast(recordingId,signal);return {...value.cover,revision:value.revision}},setLiveCoverSettings:async(_scope:unknown,revision:number,cover:BroadcastView['cover']['selection'],key:string,signal?:AbortSignal)=>{const result=await cmsApi.updateBroadcast(recordingId,{operationKey:key,expectedRevision:revision,cover},signal);acceptBroadcast(result.broadcast);return {...result.broadcast.cover,revision:result.broadcast.revision}},uploadLiveCover:(_scope:unknown,blob:Blob,key:string,signal?:AbortSignal)=>cmsApi.uploadBroadcastCover(recordingId,blob,key,signal),getLiveCoverUpload:(_scope:unknown,id:string,signal?:AbortSignal)=>cmsApi.getBroadcastCoverUpload(recordingId,id,signal),getLiveCoverContent:(_scope:unknown,id?:string,signal?:AbortSignal,selected=false)=>cmsApi.getBroadcastCoverContent(recordingId,selected?undefined:id,signal)}),[cmsApi,recordingId,acceptBroadcast])
 useEffect(()=>{
  if(directAction&&broadcast&&broadcast.phase==='live'&&!directAction.inputReleased&&!directAction.openExisting&&broadcast.boundaries.endSequenceExclusive===null)wasMonitoringDirect.current=true
 },[broadcast,directAction])
 const completed=broadcast?.phase==='processing'||broadcast?.phase==='archived'
 const acknowledgeEnd=canPublish&&!analyticsReturn&&!directAction&&completed&&studio?.mode==='direct'&&observedOpenDirect.current
 const redirectCompleted=completed&&!acknowledgeEnd&&!directAction
 useEffect(()=>{if(redirectCompleted&&!dirty&&!busy)navigate(recordingHref,{replace:true})},[redirectCompleted,dirty,busy,navigate,recordingHref])
 if(redirectCompleted&&!dirty&&!busy)return <p role="status">{t.loading}</p>
 const nextAction=directAction&&canPublish?<Button variant="secondary" isDisabled={navigationBusy||Boolean(busy)||dirty||directAction.disabled||readError&&!directAction.openExisting} onPress={()=>directAction.prepare()}>{directAction.label}</Button>:null
 if(!broadcast)return <section className="page-stack">
  {analyticsReturn?<Link className="studio-back" to={analyticsReturn}><ArrowLeft size={18} aria-hidden="true"/>{reportLabels.back}</Link>:null}
  <h1>{t.title}</h1><p role={readError?'alert':'status'}>{readError?t.readError:t.loading}</p>{readError?<Button onPress={()=>setReload(v=>v+1)}>{t.reload}</Button>:null}{directAction?.openExisting?nextAction:null}</section>
 const roomText=studioRoomLabels[locale]
 const mode=studio?.mode??'legacy'
 const modern=mode!=='legacy'
 const immediateAutoStart=studio?.mode==='direct'||!broadcast.scheduledAt&&broadcast.policy.autoStart
 const directClosed=Boolean(directAction&&(directAction.scheduledTarget||directAction.inputReleased||directAction.openExisting||broadcast.boundaries.endSequenceExclusive!==null||['end_pending','processing','archived','failed','cancelled'].includes(broadcast.phase)))
 const terminal=['cancelled','failed','archived'].includes(broadcast.phase),controlsDisabled=navigationBusy||Boolean(busy)||conflict||terminal,metadataDisabled=Boolean(directAction&&(directClosed||readError||directAction.disabled))||navigationBusy||Boolean(busy)||conflict||['cancelled','failed'].includes(broadcast.phase),disabled=!canWrite||metadataDisabled||broadcast.announced&&!canPublish
 const publicationMessage=new Map([['auto_publish_disabled',t.publicationDisabled],['auto_publish_cancelled',t.publicationCancelled],['auto_publish_blocked',t.publicationBlocked],['auto_publish_retrying',t.publicationRetrying]]).get(broadcast.archive.reason??'')
 const canCancel=['draft','scheduled','preview','start_pending'].includes(broadcast.phase)&&!broadcast.binding&&broadcast.boundaries.startSequence===null
 const canEmergency=['live','start_pending','end_pending'].includes(broadcast.phase)&&broadcast.boundaries.startSequence!==null
 const unconfirmed=broadcast.phase==='start_pending'&&broadcast.pendingCommand&&now-Date.parse(broadcast.pendingCommand.requestedAt)>=60000
 const closeEditor=()=>{if(busy||intents.current.has('save')&&!directClosed)return;const close=()=>{intents.current.delete('save');if(current.current)acceptBroadcast(current.current,true);setCoverDirty(false);setCoverBlocked(false);setCoverDraft(undefined);coverDraftRef.current=undefined;setEditing(false)};if(metadataDirty||coverDirty)unsaved.confirmDiscard(close);else close()}
 const directEnding=studio?.mode==='direct'&&broadcast.phase==='end_pending'
 const inGrace=studio?.mode==='direct'&&broadcast.phase==='live'&&broadcast.health.reason==='signal_grace'
 const signalLabel=acknowledgeEnd?signalText.ended:directEnding?t.ending:inGrace?signalText.noSignal:terminal||broadcast.phase==='processing'?phases[broadcast.phase]:broadcast.health.state==='healthy'?t.healthy:broadcast.health.state==='recovering'?t.recovering:broadcast.health.state==='waiting'?t.waiting:broadcast.health.state==='interrupted'?t.interrupted:t.unknownSignal
 const liveHealthy=broadcast.phase==='live'&&broadcast.health.state==='healthy'&&!inGrace
 const mediaNotice=liveHealthy?liveMediaNotice(broadcast.health,now,progress):null
 const monitorLabel=mediaNotice?signalText[mediaNotice]:signalLabel
 const signalState = mediaNotice ? mediaNoticeStates[mediaNotice]
  : acknowledgeEnd ? 'ended'
  : directEnding || inGrace ? 'interrupted'
  : liveHealthy ? 'live'
  : broadcast.health.state
 const waitingForRelease=directAction&&!directAction.available&&(completed||terminal)
 const saveButton=(<Button variant="primary" isPending={busy==='save'} isDisabled={disabled||(studio?.mode==='legacy'?coverDirty:coverBlocked)||keyDirty||(!metadataDirty&&!coverDirty&&!intents.current.has('save'))||!title.trim()||[...title.trim()].length>180||[...description].length>5000} onPress={()=>void mutate('save',(input,signal)=>cmsApi.updateBroadcast(recordingId,input,signal),{title:title.trim(),description,scheduledAt:scheduledAt||null,...(coverDraft?{cover:coverDraft}:{}),...(!broadcast.binding&&policyChanged?{policy}:{})})}>{t.save}</Button>)
 const fieldsDisabled=disabled||intents.current.has('save')
 const metadataEditor=<div className="studio-details-form">{directClosed?<p role="status">{signalText.previousLocked}</p>:null}    <section>{studio?.mode==='legacy'?<h2>{t.details}</h2>:null}<div className="modal-form-grid">
     <TextField isDisabled={fieldsDisabled} value={title} onChange={value=>{setTitle(value);intents.current.delete('save')}}><Label>{t.name}</Label><Input maxLength={180}/></TextField>
     <label className="studio-description-field"><span>{t.description}</span><textarea rows={4} disabled={fieldsDisabled} value={description} maxLength={5000} onChange={event=>{setDescription(event.target.value);intents.current.delete('save')}}/></label>
     {studio?.mode!=='direct'?<><TextField isDisabled={fieldsDisabled||Boolean(broadcast.binding)} value={scheduledAt?toLocal(scheduledAt):''} onChange={value=>{setScheduledAt(value?new Date(value).toISOString():'');intents.current.delete('save')}}><Label>{t.schedule}</Label><Input type="datetime-local"/></TextField>
     <p className="form-hint">{t.scheduleHint}</p></>:null}

    </div></section>
    <section><h2>{t.thumbnail}</h2>{studio?.mode==='legacy'?<LiveCoverSettingsEditor api={coverApi} scope="defaults" isEvent label={t.thumbnail} disabled={!canPublish||metadataDisabled||keyDirty} onDirtyChange={setCoverDirty}/>:<BroadcastThumbnailField recordingId={recordingId} initial={broadcast.cover} api={coverApi} disabled={!canPublish||fieldsDisabled||keyDirty} onDraftChange={updateCoverDraft}/>}</section></div>
 const shareRevision=JSON.stringify([broadcast.title,broadcast.announced,broadcast.phase,broadcast.cover])
 const publicActions=studio?.mode==='direct'?null:<>
  {broadcast.announced&&canPublish&&['preview','start_pending'].includes(broadcast.phase)?<Button variant="primary" isPending={busy==='start'||broadcast.phase==='start_pending'} isDisabled={controlsDisabled||dirty||broadcast.phase==='start_pending'} onPress={()=>void mutate('start',(input,signal)=>cmsApi.startBroadcast(recordingId,input,signal))}>{t.start}</Button>:null}
  {canPublish&&['live','end_pending'].includes(broadcast.phase)?<AlertDialog trigger={<Button variant="danger" isPending={busy==='end'||broadcast.phase==='end_pending'} isDisabled={controlsDisabled||dirty||broadcast.phase==='end_pending'}>{t.end}</Button>} title={t.end} description={modern?broadcast.title+" — "+t.endConfirm:t.endConfirm} confirmLabel={t.end} cancelLabel={t.keepWatching} onConfirm={()=>mutate('end',(input,signal)=>cmsApi.endBroadcast(recordingId,input,signal))}/>:null}
  {unconfirmed&&canPublish?<Button isDisabled={controlsDisabled} onPress={()=>void mutate('cancel-start',(input,signal)=>cmsApi.cancelBroadcastCommand(recordingId,broadcast.pendingCommand!.commandId,input,signal))}>{t.cancelStart}</Button>:null}
 </>
 const sharePreview=<BroadcastSharePreview url={shareUrl} revision={shareRevision} dirty={dirty} locale={locale}/>
 const phaseTone=broadcast.phase==='live'||broadcast.phase==='end_pending'?'success':'neutral'
 const ended=terminal||completed||broadcast.boundaries.endSequenceExclusive!==null
 const memberPlayback=broadcast.archive.state==='published'?t.archiveReady
  :!broadcast.announced?roomText.memberPrivate
  :ended?roomText.memberEnded
  :!['live','end_pending'].includes(broadcast.phase)?roomText.memberWaiting
  :liveHealthy&&!mediaNotice?roomText.memberLive:roomText.memberCheck
 const preview=<>
  {broadcast.binding&&!terminal&&broadcast.phase!=='processing'
   ?<BroadcastPreview key={`${profile?.id}:${recordingId}:${broadcast.binding.captureId}:${broadcast.binding.epoch}`}
     recordingId={recordingId} binding={broadcast.binding} health={broadcast.health} ended={broadcast.boundaries.endSequenceExclusive!==null}
     label={t.preview} loadingLabel={t.previewWaiting} loadLabel={t.preparePreview} errorLabel={t.previewError} automatic={modern}/>
   :<div className="broadcast-preview-empty">
     {broadcast.phase==='archived'?<BroadcastCoverPreview api={cmsApi} broadcast={broadcast} label={t.thumbnail}/>:null}
     {broadcast.phase!=='processing'?<p>{broadcast.phase==='archived'?t.archiveReady:terminal?phases[broadcast.phase]
       :mode==='direct'&&inputBusy&&!broadcast.binding?signalText.waitingPrevious:t.connectEncoder}</p>:null}
    </div>}
 </>
 const signal=acknowledgeEnd||!terminal&&broadcast.phase!=='processing'
  ?<p role="status" className="broadcast-signal" data-state={signalState}>
    <span className="broadcast-signal-dot" aria-hidden="true"/>{liveHealthy&&!mediaNotice?phases.live:monitorLabel}
   </p>:null
 const chat=<StudioChat key={JSON.stringify([profile?.id,recordingId,canPublish])} room={recordingId} editable={canPublish}
   ended={ended} live={broadcast.announced&&['live','end_pending'].includes(broadcast.phase)&&broadcast.boundaries.endSequenceExclusive===null}/>
 const announceAction=!broadcast.announced&&canPublish
  ?<Button isDisabled={controlsDisabled||dirty} onPress={()=>void mutate('announce',(input,signal)=>cmsApi.announceBroadcast(recordingId,input,signal))}>{immediateAutoStart?t.enableAutoStart:t.announce}</Button>:null
 const cancelScheduled=mode==='scheduled'&&canPublish&&canCancel&&!terminal
  ?<AlertDialog trigger={<Button variant="secondary" isDisabled={disabled||dirty}>{t.cancel}</Button>} title={t.cancel}
    description={broadcast.title} confirmLabel={t.cancel} cancelLabel={messages.cancel}
    onConfirm={()=>mutate('cancel',(input,signal)=>cmsApi.cancelBroadcast(recordingId,input,signal))}/>:null
 const recordingAction=completed?<Link className="broadcast-recording-link" to={recordingHref}>{t.recording}</Link>:null
 const cancelBoundHint=!broadcast.policy.autoStart&&canPublish&&broadcast.binding&&['preview','start_pending'].includes(broadcast.phase)&&broadcast.boundaries.startSequence===null?<p className="form-hint">{t.cancelBoundHint}</p>:null
 const roomNotices=<>
  {!editing&&(conflict||error)?<div className="error-notice" role="alert">{conflict?t.conflict:error}<Button size="sm" variant="outline" onPress={()=>unsaved.confirmDiscard(()=>{setConflict(false);setError('');intents.current.clear();setReload(v=>v+1)})}>{t.reload}</Button></div>:null}
  {readError?<p className="error-notice" role="alert">{signalText.refreshFailed}</p>:null}
  {!broadcast.announced&&broadcast.phase==='draft'?<p className="form-hint">{immediateAutoStart?t.immediateSetupNext:t.setupNext}</p>:null}
  {broadcast.phase==='start_pending'?<p role="status">{t.pending}</p>:null}
  {broadcast.phase==='end_pending'&&!directEnding?<p role="status">{t.ending}</p>:null}
  {broadcast.phase==='processing'?<p role="status">{publicationMessage??(broadcast.archive.state==='ready'?t.unpublished:t.processing)}</p>:null}
  {broadcast.archive.reason&&!publicationMessage?<p className="error-notice" role="alert">{t.archiveAttention}</p>:null}
  {unconfirmed?<p role="status">{t.unconfirmed}</p>:null}
 </>
 const monitor=(controls:ReactNode,sourceNotices:ReactNode)=><div className="recording-editor-main">
  <section className="bulletin-editor-section broadcast-monitor" aria-label={t.preview}>
   <div className="studio-preview-frame">
    {preview}
    <div className="studio-preview-toolbar">{signal}{controls}</div>
   </div>
   <div className="studio-monitor-status">
    <p className="studio-source-state">{roomText.source}<strong>{signalLabel}</strong></p>
    <p className="studio-member-playback">{roomText.memberPlayback}<strong>{memberPlayback}</strong></p>
   </div>
   {desktop&&roomNotices}
   {sourceNotices}
   {cancelBoundHint}
   {inGrace?<p className="studio-signal-notice" role="status">{signalText.grace}</p>:null}
   {waitingForRelease?<p role="status">{signalText.waitingPrevious}</p>:null}
   {directAction?.inputReleased&&!completed&&!terminal&&!readError?<p role="status">{signalText.inputReleased}</p>:null}
  </section>
 </div>
 const metadataSummary=<section key="metadata" className="bulletin-editor-section studio-information">
     <div className="list-toolbar"><h2>{desktop?studioLabels[locale].title:roomText.broadcastTitle}</h2><Button variant="secondary" isDisabled={disabled} onPress={()=>setEditing(true)}>{roomText.edit}</Button></div>
     <h3 className="studio-broadcast-title">{broadcast.title}</h3>
     <div className="studio-metadata">
     <BroadcastCoverPreview api={cmsApi} broadcast={broadcast} label={t.thumbnail}/>
     {broadcast.description?<p className="studio-description">{broadcast.description}</p>:null}
     {studio?.durationSeconds!==undefined?<p>{roomText.replayDuration} {Math.floor(studio.durationSeconds/3600).toString().padStart(2,'0')}:{Math.floor(studio.durationSeconds%3600/60).toString().padStart(2,'0')}:{Math.floor(studio.durationSeconds%60).toString().padStart(2,'0')}</p>:null}
     {broadcast.scheduledAt?<p><time dateTime={broadcast.scheduledAt}>{new Date(broadcast.scheduledAt).toLocaleString(locale)}</time></p>:null}
     </div>
 </section>
 const information=(sourceSettings:ReactNode)=><Tabs label={roomText.monitoring} selectedKey={monitorTab}
  onSelectionChange={key=>setMonitorTab(String(key))} items={[
   {id:'settings',label:t.streamSettings,content:<div className="studio-monitor-panel studio-settings-panel">
    {desktop? [<Fragment key="source">{sourceSettings}</Fragment>,metadataSummary]
      : [metadataSummary,<Fragment key="source">{sourceSettings}</Fragment>]}
   </div>},
   {id:'analytics',label:roomText.metrics,content:<><StudioMetrics recordingId={recordingId}/><Link to={analyticsReturn ?? recordingAnalyticsPath}>{reportLabels.viewReport}</Link></>},
   {id:'health',label:t.health,content:<section className="studio-monitor-panel">
    <StudioSignalMessages broadcast={broadcast} history={studio?.signalHistory} currentMessage={monitorLabel}/>
    <details className="studio-health-details"><summary>{roomText.technicalDetails}</summary>
     <SegmentDetails health={broadcast.health} now={now} locale={locale}/>
    </details>
   </section>},
  ]}/>
 if(directAction&&directClosed&&!editing&&!dirty){
  const canPrepare=directAction.available||terminal
  const proposedTitle=nextTitle??broadcast.title
  const locked=directAction.disabled||navigationBusy||Boolean(busy)
  const showEndDialog=wasMonitoringDirect.current&&!dismissedEnd&&(completed||directAction.inputReleased)
  const openCurrent=()=>{if(nextTitle!==null)unsaved.confirmDiscard(()=>directAction.prepare());else directAction.prepare()}
  return <section className="page-stack studio-entry">{unsaved.dialog}
   {showEndDialog?<Modal isOpen onOpenChange={open=>{if(!open)setDismissedEnd(true)}}><Modal.Backdrop className="modal-backdrop"><Modal.Container placement="center" className="modal-container"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{signalText.ended}</Modal.Heading></Modal.Header><Modal.Body>{broadcast.title}</Modal.Body><Modal.Footer><Button variant="primary" onPress={()=>setDismissedEnd(true)}>{signalText.prepareNext}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>:null}
   <h1>{signalText.prepareNext}</h1>
   <p>{phases[broadcast.phase]} · {broadcast.title} <Link to={recordingHref}>{t.recording}</Link></p>
   {directAction.openExisting?<Button variant="primary" isDisabled={locked} onPress={openCurrent}>{directAction.label}</Button>:directAction.scheduledTarget?<p>{signalText.occupied}</p>:canPrepare?
    <div className="modal-form-grid">
     {nextTitle===null?<p>{signalText.inheritedTitle}</p>:null}
     <TextField value={proposedTitle} onChange={setNextTitle} isDisabled={locked||directAction.retryPending}><Label>{signalText.nextTitle}</Label><Input maxLength={180}/></TextField>
     <Button variant="primary" isDisabled={locked||readError||!proposedTitle.trim()||[...proposedTitle.trim()].length>180} onPress={()=>directAction.prepare(proposedTitle.trim())}>{signalText.prepareNext}</Button>
    </div>:<p role="status">{signalText.waitingPrevious}</p>}
   {directAction.scheduledTarget?<Link to={`/content/broadcasts/${directAction.scheduledTarget}`}>{studioLabels[locale].scheduled}</Link>:null}
  </section>
 }
 return <section ref={room} data-layout={modern?(desktop?'desktop':'phone'):undefined} className={`page-stack recording-editor broadcast-editor ${modern?'studio-room':''}`}>{unsaved.dialog}
  {acknowledgeEnd?<Modal isOpen onOpenChange={()=>{}}><Modal.Backdrop className="modal-backdrop" isDismissable={false}><Modal.Container placement="center" className="modal-container"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{signalText.ended}</Modal.Heading></Modal.Header><Modal.Body><p>{publicationMessage??signalText.description}</p></Modal.Body><Modal.Footer><Button variant="primary" isDisabled={Boolean(busy)||navigationBusy} onPress={()=>{const next=()=>{if(onDirectComplete)onDirectComplete();else navigate(`/content/studio/direct${studio?.sourceId?`?source=${encodeURIComponent(studio.sourceId)}`:''}`,{replace:true})};if(dirty)unsaved.confirmDiscard(next);else next()}}>{signalText.prepareNext}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>:null}
  {modern?<Modal isOpen={editing} onOpenChange={value=>{if(!value)closeEditor()}}><Modal.Backdrop className="modal-backdrop"><Modal.Container placement="center" className="modal-container studio-details-container"><Modal.Dialog className="modal-dialog studio-details-dialog"><Modal.Header><Modal.Heading>{t.details}</Modal.Heading></Modal.Header><Modal.Body>{metadataEditor}{conflict||error?<div className="error-notice" role="alert">{conflict?t.conflict:error}{conflict?<Button variant="tertiary" onPress={()=>unsaved.confirmDiscard(()=>{setEditing(false);setConflict(false);setError('');setCoverDirty(false);setCoverDraft(undefined);coverDraftRef.current=undefined;intents.current.clear();setReload(v=>v+1)})}>{t.reload}</Button>:null}</div>:null}</Modal.Body><Modal.Footer><Button variant="secondary" isDisabled={Boolean(busy)||intents.current.has('save')&&!directClosed} onPress={closeEditor}>{messages.cancel}</Button>{saveButton}</Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>:null}
  {!onDirtyChange&&!modern?<Link className="studio-back" to={analyticsReturn ?? "/content/broadcasts"}><ArrowLeft size={18} aria-hidden="true"/>{analyticsReturn ? reportLabels.back : studioLabels[locale].back}</Link>:null}
  <header className="editor-page-header studio-room-toolbar" data-phase={broadcast.phase} role="region" aria-label={roomText.actions}>
   <div className="editor-title-group">
    {modern&&!desktop&&<Link className="studio-room-back" to={analyticsReturn ?? "/content/broadcasts"} aria-label={analyticsReturn?reportLabels.back:studioLabels[locale].back}><ArrowLeft size={20} aria-hidden="true"/></Link>}
    {modern&&desktop&&<span className="studio-brand"><img src="/assets/brand/logo.png" alt=""/>{messages.brand}<span aria-hidden="true">/</span></span>}
    <h1>{modern?studioLabels[locale].studio:broadcast.title}</h1>
    <div className="studio-room-phase"><span>{roomText[mode]}</span><StatusBadge tone={phaseTone}>{phases[broadcast.phase]}</StatusBadge></div>
   </div>
   <div className="toolbar-actions">
    {modern?<StudioShare url={shareUrl} pending={sharePending} retry={retryShare} preview={sharePreview}/>:saveButton}
    {announceAction}{publicActions}{cancelScheduled}
    {directAction?.available?nextAction:null}{recordingAction}
   </div>
  </header>
  {(!modern||!desktop)&&roomNotices}
  {studio&&modern
   ? <StudioEventSource studio={{...studio,broadcast}} disabled={!canPublish||controlsDisabled||coverDirty||metadataDirty}
      onInputBusy={setInputBusy} onSelectDirect={onSelectSource??(id=>navigate(`/content/studio/direct?source=${encodeURIComponent(id)}`))}
      onDirtyChange={setKeyDirty} onChanged={()=>refreshAfterPreparation(broadcast.revision)}>
      {({controls,sourceNotices,settings})=><StudioMonitorLayout desktop={desktop} mode={mode} backHref={analyticsReturn ?? "/content/broadcasts"} backLabel={analyticsReturn?reportLabels.back:studioLabels[locale].back} panel={monitorPanel} onPanelChange={setMonitorPanel} preview={monitor(controls,sourceNotices)} information={information(settings)} chat={chat}/>}
     </StudioEventSource>
   : <div className="recording-editor-grid">
    <div className="recording-editor-main">
     <section className="bulletin-editor-section broadcast-monitor" aria-label={t.preview}>
      {preview}{signal}
      {broadcast.announced?<BroadcastShare url={shareUrl} pending={sharePending} retry={retryShare} preview={sharePreview}/>
       :<p className="form-hint">{immediateAutoStart?t.immediateArmHint:t.announceHint}</p>}
      <details className="broadcast-diagnostics"><summary>{t.diagnostics}</summary>
       {broadcast.binding?<p className="broadcast-binding">{t.bound}: {broadcast.binding.captureId}</p>:null}
       <p>{t.health}: {broadcast.health.state}</p>
       <SegmentDetails health={broadcast.health} now={now} locale={locale}/>
       {broadcast.health.reason?<p>{broadcast.health.reason}</p>:null}
       {broadcast.archive.reason?<p>{broadcast.archive.reason}</p>:null}
      </details>
     </section>
     {!terminal&&!['processing','end_pending'].includes(broadcast.phase)?<BroadcastSourceConnection key={recordingId}
      recordingId={recordingId} revision={broadcast.revision} hasBinding={Boolean(broadcast.binding)} canManage={canPublish}
      disabled={controlsDisabled||Boolean(broadcast.binding)||coverDirty} metadataDirty={metadataDirty} onDirtyChange={setKeyDirty}
      onPrepared={revision=>refreshAfterPreparation(revision??broadcast.revision)}/>:null}
    <section className="bulletin-editor-section"><h2>{t.streamSettings}</h2>
     <fieldset disabled={disabled||Boolean(broadcast.binding)} className="recording-live-cover-modes broadcast-stream-options"><legend className="sr-only">{t.streamSettings}</legend>
      {(['autoStart','autoEnd','autoPublish'] as const).map(key=><label key={key}><input type="checkbox" disabled={!canPublish&&(key!=='autoEnd'||policy.autoStart||policy.autoPublish)} checked={policy[key]} onChange={event=>{setPolicy({...policy,[key]:event.target.checked});intents.current.delete('save')}}/>{t[key]}</label>)}
     </fieldset>
     {policy.autoStart?<p className="form-hint">{!scheduledAt?t.immediateAutoWarning:t.autoWarning}</p>:null}
     {policy.autoEnd?<p className="form-hint">{t.autoEndHint}</p>:null}
     {broadcast.binding?<p className="form-hint">{t.locked}</p>:null}
    </section>
    </div>
    <div className="recording-editor-main">{chat}{metadataEditor}</div>
   </div>}
  {!modern&&cancelBoundHint}
  {studio?.mode==='legacy'&&canPublish&&!terminal&&(canCancel||canEmergency)?<details className="broadcast-other-actions"><summary>{t.otherActions}</summary>
   {canCancel?<AlertDialog trigger={<Button variant="secondary" isDisabled={disabled||dirty}>{t.cancel}</Button>} title={t.cancel} description={broadcast.title} confirmLabel={t.cancel} cancelLabel={messages.cancel} onConfirm={()=>mutate('cancel',(input,signal)=>cmsApi.cancelBroadcast(recordingId,input,signal))}/>:null}
   {canEmergency?<section className="modal-form-grid"><TextField value={reason} onChange={value=>{setReason(value);intents.current.delete('emergency')}} isDisabled={Boolean(busy)}><Label>{t.reason}</Label><Input maxLength={500}/></TextField><AlertDialog trigger={<Button variant="danger" isDisabled={Boolean(busy)||!reason.trim()}>{t.emergency}</Button>} title={t.emergency} description={locale==='en'?'Blocks new media immediately. Already buffered video cannot be recalled. OBS continues recording.':'立即阻擋新媒體請求，已緩衝內容無法撤回。OBS 繼續收錄。'} confirmLabel={t.emergency} cancelLabel={messages.cancel} onConfirm={()=>mutate('emergency',(input,signal)=>cmsApi.emergencyCloseBroadcast(recordingId,{...input,reason:input.reason!},signal),{reason:reason.trim()})}/></section>:null}
  </details>:null}
 </section>
}
function SegmentDetails({health,now,locale}:{health:StudioHealth;now:number;locale:keyof typeof directSignalLabels}) {
 const text=directSignalLabels[locale]
 const rows=[
  {label:text.lastReceived,sequence:health.lastConfirmedSequence,at:health.lastConfirmedAt},
  {label:text.lastPlayable,sequence:health.lastPublishedSequence,at:health.lastPublishedAt},
 ]
 return <dl className="studio-segment-details">{rows.map(row=>{
  const sequence=mediaSequence(row.sequence),time=mediaTime(row.at,now)
  return <div key={row.label}><dt>{row.label}</dt><dd>
   <span>{sequence===null?text.unknownSequence:sequence===-1?text.noneYet:`#${sequence}`}</span>
   {sequence!==-1 && <> · {time===null?text.unknownTime:<time dateTime={new Date(time).toISOString()}>{new Date(time).toLocaleString(locale)}</time>}</>}
  </dd></div>
 })}</dl>
}
function StudioShare({url,pending,preview,retry}:{url:string;pending:boolean;preview:ReactNode;retry:()=>void}){
 const {locale}=useLocale(),t=broadcastLabels[locale]
 const [open,setOpen]=useState(false),[copied,setCopied]=useState(false),[failed,setFailed]=useState(false)
 if(!url)return <div className="studio-share-status">
  <span role="status">{pending?t.loading:t.shareLinkError}</span>
  {!pending?<Button variant="secondary" onPress={retry}>{t.shareRetry}</Button>:null}
 </div>
 return <>
  <Button className="studio-share-trigger" aria-label={t.share} variant="secondary" onPress={()=>setOpen(true)}><Share2 size={17} aria-hidden="true"/><span className="studio-share-label">{t.share}</span></Button>
  <Modal isOpen={open} onOpenChange={setOpen}>
   <Modal.Backdrop><Modal.Container placement="center" className="modal-container"><Modal.Dialog className="modal-dialog">
    <Modal.Header><Modal.Heading>{t.share}</Modal.Heading></Modal.Header>
    <Modal.Body>
     {open?preview:null}
     <TextField value={url} isReadOnly><Label>{t.share}</Label><Input onFocus={event=>event.target.select()}/></TextField>
     {copied||failed?<p role="status">{copied?t.copied:t.copyFailed}</p>:null}
    </Modal.Body>
    <Modal.Footer>
     <Button onPress={()=>void navigator.clipboard.writeText(url).then(()=>{setCopied(true);setFailed(false)}).catch(()=>setFailed(true))}>{t.copyLink}</Button>
     <Button variant="secondary" onPress={()=>setOpen(false)}>{studioLabels[locale].close}</Button>
    </Modal.Footer>
   </Modal.Dialog></Modal.Container></Modal.Backdrop>
  </Modal>
 </>
}
function BroadcastShare({url,pending,preview,retry}:{url:string;pending:boolean;preview:ReactNode;retry:()=>void}){
 const {locale}=useLocale(),t=broadcastLabels[locale]
 const [copyState,setCopyState]=useState<'idle'|'copied'|'failed'>('idle')
 if(!url)return <div><p role="status">{pending?t.loading:t.shareLinkError}</p>{!pending?<Button variant="secondary" onPress={retry}>{t.shareRetry}</Button>:null}</div>
 const copy=async()=>{try{await navigator.clipboard.writeText(url);setCopyState('copied')}catch{setCopyState('failed')}}
 return <section className="broadcast-share" aria-label={t.share}>
  <div className="toolbar-actions"><Button variant="secondary" onPress={()=>void copy()}>{t.copyLink}</Button><a className="broadcast-recording-link" href={url} target="_blank" rel="noopener noreferrer">{t.openWatch}</a></div>
  <p className="form-hint">{t.membersOnly}</p>
  {preview}
  {copyState!=='idle'?<p role="status">{copyState==='copied'?t.copied:t.copyFailed}</p>:null}
  {copyState==='failed'?<TextField value={url} isReadOnly><Label>{t.share}</Label><Input onFocus={event=>event.target.select()}/></TextField>:null}
 </section>
}

function toLocal(iso:string){const date=new Date(iso);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)}
