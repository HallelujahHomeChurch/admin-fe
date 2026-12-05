import {Button,Input,Label,Switch,Tabs,TextField} from '@hallelujahhomechurch/ui'
import {HhcWebApiError,type BroadcastView,type StudioSource,type StudioScheduleInput,type LiveCoverSelection} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useRef,useState} from 'react'
import {ArrowLeft} from 'lucide-react'
import {Link,Navigate,useNavigate,useParams,useSearchParams} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {useUnsavedChanges} from '../../lib/use-unsaved-changes'
import {useLocale} from '../../preferences/locale-context'
import {DirectStudioRoom} from './DirectStudioRoom'
import {BroadcastControlRoom} from './BroadcastControlPage'
import {StudioSourceSettings} from './StudioSourceSettings'
import {RecordingCoverUploadField} from './RecordingCoverUploadField'
import {broadcastPhases} from './broadcast-labels'
import {studioLabels,studioRoomLabels} from './studio-labels'
import {directSignalLabels} from './direct-signal-labels'
import './studio-schedule.css'

export function BroadcastStudioPage(){
 const {mode='direct'}=useParams(),navigate=useNavigate(),{cmsApi,profile}=useAuth(),{locale}=useLocale(),t=studioLabels[locale]
 const [params,setParams]=useSearchParams()
 const [keyBusy,setKeyBusy]=useState(false)
 const [,setChildDirty]=useState(false)
 const [sourcesLoading,setSourcesLoading]=useState(true)
 const [sources,setSources]=useState<StudioSource[]>([]),[error,setError]=useState(false),[reload,setReload]=useState(0)
 useEffect(()=>{const c=new AbortController();setSourcesLoading(true);void cmsApi.listStudioSources(c.signal).then(v=>{if(c.signal.aborted)return;setSources(v);setError(false)}).catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setSourcesLoading(false)});return()=>c.abort()},[cmsApi,reload,mode])
 if(!['direct','scheduled'].includes(mode))return <Navigate to="/content/studio/direct" replace/>
 const requestedSource=params.get('source')
 const source=sources.find(s=>s.configured&&(!requestedSource||s.id===requestedSource)),canPublish=hasPermission(profile,'cms:recordings:write')&&hasPermission(profile,'cms:recordings:publish')
 const DirectRoom=canPublish&&source?.directHandoffEnabled===undefined?StudioDirect:DirectStudioRoom
 const content=<div className="studio-content">
 {mode==='scheduled'?<StudioScheduled sources={sources} sourcesLoading={sourcesLoading} sourcesError={error} onReloadSources={()=>setReload(v=>v+1)} canPublish={canPublish} onDirtyChange={setChildDirty} navigationBusy={keyBusy}/>:<>
 {sourcesLoading?<p role="status">{t.loading}</p>:error?<p role="alert" className="error-notice">{t.error}<Button onPress={()=>setReload(v=>v+1)}>{t.retry}</Button></p>:!source?<p>{requestedSource?t.unavailable:t.empty}</p>:null}
 {!sourcesLoading&&!error&&source&&(canPublish||source.directRecordingId)
  ?<DirectRoom key={JSON.stringify([profile?.id,source.id,canPublish])} source={source} canPrepare={canPublish}
    onSelectSource={id=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('source',id);return next})}
    onDirtyChange={setChildDirty} navigationBusy={keyBusy}/>
  :<><StudioNavigationGuard busy={keyBusy}/>{!sourcesLoading&&!error&&source&&!canPublish?<p>{studioRoomLabels[locale].readOnly}</p>:null}</>}</>}

 </div>
 return <section className="page-stack studio-entry"><header className="list-toolbar"><div className="studio-heading"><Link className="studio-back" to="/content/broadcasts"><ArrowLeft size={18} aria-hidden="true"/>{t.back}</Link><h1 className="sr-only">{t.studio}</h1></div><StudioSourceSettings trigger={open=>canPublish&&!sourcesLoading&&!error&&!source?<Button variant="secondary" onPress={()=>open(true)}>{t.newKey}</Button>:null} onBusyChange={setKeyBusy} onChanged={()=>setReload(v=>v+1)}/></header><Tabs label={t.studio} selectedKey={mode} onSelectionChange={key=>navigate(`/content/studio/${key}`)} items={[{id:'direct',label:t.direct,content:mode==='direct'?content:null},{id:'scheduled',label:t.scheduled,content:mode==='scheduled'?content:null}]}/></section>
}
function StudioDirect({source,onDirtyChange,navigationBusy,onSelectSource}:{onSelectSource:(id:string)=>void;source:StudioSource;onDirtyChange:(v:boolean)=>void;navigationBusy:boolean}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=studioLabels[locale],updated=directSignalLabels[locale].updated
 const [broadcast,setBroadcast]=useState<BroadcastView|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0)
 const intent=useRef({operationKey:crypto.randomUUID(),expectedRevision:source.revision}),conflicted=useRef(false)
 useEffect(()=>{const c=new AbortController();const load=async()=>{
  try{
   if(conflicted.current){const sources=await cmsApi.listStudioSources(c.signal);if(c.signal.aborted)return;const fresh=sources.find(s=>s.id===source.id);if(!fresh)throw new Error('Source unavailable');intent.current={operationKey:crypto.randomUUID(),expectedRevision:fresh.revision};conflicted.current=false}
   const value=await cmsApi.ensureDirectBroadcast(source.id,intent.current,c.signal);if(!c.signal.aborted){setBroadcast(value);setError('')}
  }catch(e){if(!c.signal.aborted){conflicted.current=conflicted.current||e instanceof HhcWebApiError&&[409,412].includes(e.status);setError(e instanceof HhcWebApiError&&e.code==='broadcast_studio_update_required'?updated:conflicted.current?t.conflict:t.error)}}
 };void load();return()=>c.abort()},[cmsApi,source.id,retry,t.conflict,t.error,updated])
 if(broadcast)return <BroadcastControlRoom key={broadcast.recordingId} recordingId={broadcast.recordingId} onDirectComplete={()=>{conflicted.current=true;setBroadcast(null);setRetry(v=>v+1)}} onSelectSource={onSelectSource} onDirtyChange={onDirtyChange} navigationBusy={navigationBusy}/>
 return <div role={error?'alert':'status'}><StudioNavigationGuard busy={navigationBusy}/>{error||t.loading}{error?<Button onPress={()=>{if(error===updated)window.location.reload();else setRetry(v=>v+1)}}>{t.retry}</Button>:null}</div>
}
type ScheduleSourcesProps={sources:StudioSource[];sourcesLoading:boolean;sourcesError:boolean;onReloadSources:()=>void}
function StudioScheduled({sources,sourcesLoading,sourcesError,onReloadSources,canPublish,onDirtyChange,navigationBusy}:ScheduleSourcesProps&{canPublish:boolean;onDirtyChange:(v:boolean)=>void;navigationBusy:boolean}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=studioLabels[locale],phases=broadcastPhases[locale],[params,setParams]=useSearchParams()
 const creating=params.get('create')==='1'||Boolean(params.get('reuse'))
 const [items,setItems]=useState<BroadcastView[]>([]),[cursor,setCursor]=useState<string|null>(null),[query,setQuery]=useState<string>(),[reload,setReload]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(false)
 useEffect(()=>{const c=new AbortController();setLoading(true);void cmsApi.listBroadcasts({filter:'selectable',limit:20,cursor:query,signal:c.signal}).then(v=>{if(c.signal.aborted)return;setItems(old=>query?[...old,...v.items.filter(item=>!old.some(existing=>existing.recordingId===item.recordingId))]:v.items);setCursor(v.nextCursor);setError(false)}).catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cmsApi,query,reload])
 const closeSchedule=()=>{
  const next=new URLSearchParams(params)
  next.delete('create')
  next.delete('reuse')
  setParams(next,{replace:true})
 }
 if(creating&&canPublish)return <StudioSchedule sources={sources} sourcesLoading={sourcesLoading} sourcesError={sourcesError} onReloadSources={onReloadSources} onCancel={closeSchedule} onDirtyChange={onDirtyChange} navigationBusy={navigationBusy}/>
 const scheduled=items.filter(item=>item.scheduledAt)
 return <section className="bulletin-editor-section"><StudioNavigationGuard busy={navigationBusy}/><div className="list-toolbar"><h2>{t.scheduled}</h2>{canPublish?<Button onPress={()=>{const next=new URLSearchParams(params);next.set('create','1');setParams(next)}}>{t.newSchedule}</Button>:null}</div>
 {error?<p role="alert">{t.error}<Button onPress={()=>setReload(v=>v+1)}>{t.retry}</Button></p>:null}
 <ul className="studio-schedule-list">{scheduled.map(item=><li key={item.recordingId}><Link to={`/content/broadcasts/${item.recordingId}`}>{item.title}</Link><time dateTime={item.scheduledAt!}>{new Date(item.scheduledAt!).toLocaleString(locale)}</time><span>{phases[item.phase]}</span></li>)}</ul>
 {loading?<p role="status">{t.loading}</p>:!error&&!scheduled.length?<p>{t.noScheduled}</p>:null}
 {cursor?<Button isDisabled={loading} onPress={()=>setQuery(cursor)}>{t.more}</Button>:null}</section>
}
function StudioSchedule({sources,sourcesLoading,sourcesError,onReloadSources,onCancel,onDirtyChange,navigationBusy}:ScheduleSourcesProps&{onCancel:()=>void;onDirtyChange:(v:boolean)=>void;navigationBusy:boolean}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=studioLabels[locale],navigate=useNavigate(),[params]=useSearchParams()
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[schedule,setSchedule]=useState(''),[cover,setCover]=useState<LiveCoverSelection>({mode:'auto'}),[preview,setPreview]=useState(''),[uploading,setUploading]=useState(false),[coverReady,setCoverReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reuse,setReuse]=useState(Boolean(params.get('reuse'))),[prior,setPrior]=useState<BroadcastView|null>(null)
 const [history,setHistory]=useState<BroadcastView[]>([]),[historyCursor,setHistoryCursor]=useState<string>(),[historyLoading,setHistoryLoading]=useState(false)
 const [sourceId,setSourceId]=useState('')
 const selectedSource=sourceId||sources.find(s=>s.configured)?.id||''
 const [coverRetry,setCoverRetry]=useState(0)
 const intent=useRef<StudioScheduleInput|null>(null),pending=useRef(false),request=useRef<AbortController|null>(null)
 const dirty=Boolean(sourceId||title||description||schedule||uploading||cover.mode==='custom'),unsaved=useUnsavedChanges(dirty,busy||Boolean(intent.current)||navigationBusy)
 useEffect(()=>{onDirtyChange(dirty||busy);return()=>onDirtyChange(false)},[dirty,busy,onDirtyChange])
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{if(!reuse)return;const c=new AbortController();setHistoryLoading(true);const id=params.get('reuse');void Promise.all([cmsApi.listBroadcasts({limit:20,signal:c.signal}),id?cmsApi.getBroadcast(id,c.signal):Promise.resolve(null)]).then(([page,selected])=>{if(c.signal.aborted)return;setHistory(selected&&!page.items.some(v=>v.recordingId===selected.recordingId)?[selected,...page.items]:page.items);setHistoryCursor(page.nextCursor??undefined);setPrior(selected??page.items[0]??null)}).catch(()=>{if(!c.signal.aborted)setError(t.error)}).finally(()=>{if(!c.signal.aborted)setHistoryLoading(false)});return()=>c.abort()},[cmsApi,params,t.error,reuse])
 const moreHistory=async()=>{if(!historyCursor||historyLoading)return;setHistoryLoading(true);try{const page=await cmsApi.listBroadcasts({cursor:historyCursor,limit:20});setHistory(items=>[...items,...page.items.filter(v=>!items.some(old=>old.recordingId===v.recordingId))]);setHistoryCursor(page.nextCursor??undefined)}catch{setError(t.error)}finally{setHistoryLoading(false)}}
 useEffect(()=>{setCoverReady(false);setPreview('');if(cover.mode!=='custom'||!cover.uploadId)return;const c=new AbortController();let timer=0,url='',attempts=0;const load=async()=>{try{const upload=await cmsApi.getLiveCoverUpload('defaults',cover.uploadId,c.signal);if(c.signal.aborted)return;if(upload.state==='pending'&&++attempts<120){timer=window.setTimeout(()=>void load(),2000);return}if(upload.state!=='ready')throw Error('Cover failed');const blob=await cmsApi.getLiveCoverContent('defaults',cover.uploadId,c.signal);if(c.signal.aborted)return;url=URL.createObjectURL(blob);setPreview(url);setCoverReady(true)}catch{if(!c.signal.aborted)setError(t.error)}};void load();return()=>{c.abort();clearTimeout(timer);if(url)URL.revokeObjectURL(url)}},[cmsApi,cover,t.error,coverRetry])
 const reusePrevious=async()=>{if(!prior||pending.current)return;pending.current=true;setBusy(true);setError('');setReuse(true);const c=new AbortController();request.current=c
  try{setTitle(prior.title);setDescription(prior.description);if(prior.cover.selection.mode==='custom'){setCoverReady(false);setCover({mode:'custom',uploadId:''});const blob=await cmsApi.getBroadcastCoverContent(prior.recordingId,undefined,c.signal);const upload=await cmsApi.uploadLiveCover('defaults',blob,crypto.randomUUID(),c.signal);if(!c.signal.aborted)setCover({mode:'custom',uploadId:upload.uploadId})}else setCover({mode:'auto'});intent.current=null}catch{if(!c.signal.aborted)setError(t.error)}finally{pending.current=false;if(!c.signal.aborted)setBusy(false)}}
 const create=async()=>{if(pending.current)return;pending.current=true;setBusy(true);setError('');const c=new AbortController();request.current=c
  const input=intent.current??{operationKey:crypto.randomUUID(),sourceId:selectedSource,title:title.trim(),description,scheduledAt:new Date(schedule).toISOString(),cover};intent.current=input
  try{const value=await cmsApi.createStudioSchedule(input,c.signal);if(!c.signal.aborted)unsaved.allowNavigation(()=>navigate(`/content/broadcasts/${value.broadcast.recordingId}`))}catch(e){if(!c.signal.aborted){if(e instanceof HhcWebApiError&&e.status>=400&&e.status<500&&![408,429].includes(e.status))intent.current=null;setError(t.error)}}finally{pending.current=false;if(!c.signal.aborted)setBusy(false)}}
 const locked=busy||Boolean(intent.current)
 const change=()=>{intent.current=null}
 return <section className="bulletin-editor-section modal-form-grid studio-schedule-form">{unsaved.dialog}<h2>{t.newSchedule}</h2><div className="toolbar-actions"><Button variant={!reuse?'secondary':'tertiary'} isDisabled={locked} onPress={()=>unsaved.confirmDiscard(()=>{setReuse(false);setTitle('');setDescription('');setCover({mode:'auto'});change()})}>{t.fresh}</Button><Button variant={reuse?'secondary':'tertiary'} isDisabled={locked} onPress={()=>setReuse(true)}>{locale==='en'?'Reuse stream settings':locale==='zh-Hans'?'沿用历史直播设置':'沿用歷史直播設定'}</Button></div>
 {reuse?<div className="studio-reuse-settings"><p>{locale==='en'?'Copy the title, description and thumbnail. Choose a new time below.':'複製標題、說明及縮圖，並在下方設定新的預定時間。'}</p>{historyLoading?<p role="status">{t.loading}</p>:null}{history.length?<><label className="operations-field"><span>{locale==='en'?'Previous stream':'選擇歷史直播'}</span><select value={prior?.recordingId??''} disabled={locked} onChange={e=>setPrior(history.find(v=>v.recordingId===e.target.value)??null)}>{history.map(v=><option key={v.recordingId} value={v.recordingId}>{v.title}</option>)}</select></label><Button variant="secondary" isDisabled={!prior||locked} onPress={()=>unsaved.confirmDiscard(()=>void reusePrevious())}>{locale==='en'?'Copy selected settings':'複製所選直播設定'}</Button></>:!historyLoading&&!error?<p>{locale==='en'?'No previous streams':'尚無歷史直播'}</p>:null}{historyCursor?<Button variant="tertiary" isDisabled={locked||historyLoading} onPress={()=>void moreHistory()}>{locale==='en'?'More previous streams':'更多歷史直播'}</Button>:null}</div>:null}
 {sourcesLoading?<p role="status">{t.loading}</p>:sourcesError?<p role="alert">{t.error}<Button onPress={onReloadSources}>{t.retry}</Button></p>:<label className="operations-field"><span>{t.selectKey}</span><select value={selectedSource} disabled={locked} onChange={e=>{setSourceId(e.target.value);change()}}><option value="">{t.selectKey}</option>{sources.filter(s=>s.configured).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>{!sources.some(s=>s.configured)?<span>{t.empty}</span>:null}</label>}

 <TextField value={title} isDisabled={locked} onChange={v=>{setTitle(v);change()}}><Label>{t.title}</Label><Input maxLength={180}/></TextField><label className="operations-field"><span>{t.description}</span><textarea rows={4} maxLength={5000} value={description} disabled={locked} onChange={e=>{setDescription(e.target.value);change()}}/></label><TextField value={schedule} isDisabled={locked} onChange={v=>{setSchedule(v);change()}}><Label>{t.schedule}</Label><Input type="datetime-local"/></TextField>
 <Switch label={locale==='en'?'Upload custom thumbnail':locale==='zh-Hans'?'上传自定义缩略图':'上傳自訂縮圖'} isSelected={cover.mode==='custom'} isDisabled={locked||uploading} onChange={v=>{setCoverReady(false);setCover(v?{mode:'custom',uploadId:''}:{mode:'auto'});change()}}/>

 {cover.mode==='custom'?<RecordingCoverUploadField disabled={locked} uploadImage={(blob,key,signal)=>cmsApi.uploadLiveCover('defaults',blob,key,signal)} onUploaded={v=>{setCoverReady(false);setCover({mode:'custom',uploadId:v.uploadId});change()}} onBusyChange={setUploading}/>:null}{preview?<img className="studio-cover-preview" src={preview} alt={t.cover}/>:null}
 {cover.mode==='custom'&&cover.uploadId&&!coverReady?<div role="status">{!error?t.loading:null}{error?<Button onPress={()=>{setError('');setCoverRetry(v=>v+1)}}>{t.retry}</Button>:null}</div>:null}
 {error?<p role="alert" className="error-notice">{error}</p>:null}<div className="studio-schedule-footer"><Button variant="tertiary" isDisabled={locked||uploading} onPress={()=>unsaved.confirmDiscard(onCancel)}>{t.cancel}</Button><Button isPending={busy} isDisabled={busy||uploading||sourcesLoading||sourcesError||!sources.some(s=>s.id===selectedSource&&s.configured)||!title.trim()||!schedule||!Number.isFinite(Date.parse(schedule))||cover.mode==='custom'&&!coverReady} onPress={()=>void create()}>{t.newSchedule}</Button></div></section>
}

function StudioNavigationGuard({busy}:{busy:boolean}){const guard=useUnsavedChanges(false,busy);return guard.dialog}
