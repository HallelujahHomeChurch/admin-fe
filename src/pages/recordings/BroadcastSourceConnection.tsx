import {Button} from '@hallelujahhomechurch/ui'
import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {CmsApiError,type CmsApi} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'
import {BroadcastStreamKey} from './BroadcastStreamKey'
import {BroadcastSourceTarget} from './BroadcastSourceTarget'
import {broadcastSourceLabels} from './broadcast-source-labels'

type Source=Awaited<ReturnType<CmsApi['getBroadcastSource']>>
type Target=Awaited<ReturnType<CmsApi['getBroadcast']>>
type Intent=Parameters<CmsApi['setBroadcastSourceTarget']>[0]
export function BroadcastSourceConnection({recordingId,revision,canManage,disabled,hasBinding=false,metadataDirty=false,onPrepared,onDirtyChange}:{recordingId:string;revision:number;canManage:boolean;disabled:boolean;hasBinding?:boolean;metadataDirty?:boolean;onPrepared:(revision?:number)=>Promise<void>;onDirtyChange:(dirty:boolean)=>void}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),t=broadcastSourceLabels[locale]
 const [legacyDirty,setLegacyDirty]=useState(false),[source,setSource]=useState<Source|null>(null),[legacy,setLegacy]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[pending,setPending]=useState(false),[reload,setReload]=useState(0),[error,setError]=useState<'load'|'retry'|'conflict'|'busy'|'refresh'|null>(null)
 const [target,setTarget]=useState<Target|null>(null),[missingTarget,setMissingTarget]=useState<string|null>(null)
 const intent=useRef<Intent|null>(null),saving=useRef(false),request=useRef<AbortController|null>(null),permission=useRef(canManage)
 permission.current=canManage
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{if(!canManage){request.current?.abort();intent.current=null;setPending(false);setBusy(false);setError(current=>current==='retry'?'conflict':current)}},[canManage])
 useEffect(()=>{onDirtyChange(pending||busy||legacyDirty);return()=>onDirtyChange(false)},[pending,busy,legacyDirty,onDirtyChange])
 useEffect(()=>{
  const controller=new AbortController();let timer=0,failures=0
  const load=async()=>{
   try{const [value,key]=await Promise.all([cmsApi.getBroadcastSource(controller.signal),cmsApi.getBroadcastStreamKey(recordingId,controller.signal)]);if(controller.signal.aborted)return;setSource(current=>!current||value.revision>=current.revision?value:current);setLegacy(key.configured)
    let missing=false
    const receiving=!key.configured&&value.targetRecordingId?await cmsApi.getBroadcast(value.targetRecordingId,controller.signal).catch(failure=>{if(failure instanceof CmsApiError&&failure.status===404&&failure.code==='broadcast_not_found'){missing=true;return null}throw failure}):null
    if(controller.signal.aborted)return;setMissingTarget(missing?value.targetRecordingId:null);setTarget(current=>current&&receiving&&current.recordingId===receiving.recordingId&&current.revision>receiving.revision?current:receiving);setError(current=>current==='load'?null:current);failures=0}
   catch(failure){if(controller.signal.aborted)return;setTarget(null);setMissingTarget(null);setError(current=>current??'load');failures++;if(failure instanceof CmsApiError&&[401,403,404].includes(failure.status))return}
   if(!controller.signal.aborted&&failures<6)timer=window.setTimeout(()=>void load(),failures?Math.min(60000,5000*2**failures):5000)
  }
  void load();return()=>{controller.abort();window.clearTimeout(timer)}
 },[cmsApi,recordingId,revision,reload])
 const refreshParent=async()=>{setBusy(true);try{await onPrepared();setError(null)}catch{setError('refresh')}finally{setBusy(false)}}
 const prepare=async()=>{
  if(saving.current||!canManage)return
  if(!intent.current){
   if(disabled||hasBinding||metadataDirty||legacy!==false||!source||!source.configured||source.inputBusy)return
   intent.current={operationKey:crypto.randomUUID(),expectedSourceRevision:source.revision,recordingId,expectedRevision:revision}
  }
  saving.current=true;setBusy(true);setError(null)
  const controller=new AbortController();request.current=controller
  setPending(true)
  try{
   const value=await cmsApi.setBroadcastSourceTarget(intent.current,controller.signal)
   if(controller.signal.aborted||!permission.current)return
   setSource(current=>!current||value.revision>=current.revision?value:current);intent.current=null;setPending(false)
   await refreshParent()
  }catch(failure){if(!controller.signal.aborted){const terminal=failure instanceof CmsApiError&&[400,401,403,404,409,410,412].includes(failure.status);if(terminal){intent.current=null;setPending(false)}setError(failure instanceof CmsApiError&&failure.code==='broadcast_source_busy'?'busy':terminal?'conflict':'retry')}}
  finally{saving.current=false;if(!controller.signal.aborted)setBusy(false)}
 }
 const prepared=source?.targetRecordingId===recordingId
 const existingConnection=legacy===false&&hasBinding&&source&&!prepared
 const reloadStatus=()=>{setSource(null);setLegacy(null);setError(null);setReload(value=>value+1)}
 return <section className="bulletin-editor-section" aria-label={t.settings}><h2>{t.settings}</h2>
  {legacy===true?<><p className="form-hint">{t.legacy}</p><BroadcastStreamKey recordingId={recordingId} revision={revision} canManage={canManage} disabled={disabled||hasBinding} onDirtyChange={setLegacyDirty} onRevision={value=>void onPrepared(value)}/></>:existingConnection?<p className="form-hint">{t.existingConnection}</p>:<>
   {!source||legacy===null?<p role="status">{t.loading}</p>:<>
    {prepared?<p>{t.prepared}</p>:!source.targetRecordingId?<p>{t.idle}</p>:null}
    {source.targetRecordingId?<BroadcastSourceTarget source={source} target={target} missing={missingTarget===source.targetRecordingId} error={Boolean(error)}/>:null}
    {!source.configured?<p className="form-hint">{t.missingKey} <Link to="/content/broadcasts">{t.settings}</Link></p>:null}
    {!prepared&&source.inputBusy?<p className="form-hint">{t.busy}</p>:null}
    {canManage&&!prepared&&!pending?<><p className="form-hint">{t.prepareHint}</p><Button variant="secondary" isDisabled={disabled||metadataDirty||busy||Boolean(error)||!source.configured||source.inputBusy} onPress={()=>void prepare()}>{t.prepare}</Button></>:null}
   </>}
  </>}
  {busy?<p role="status">{t.preparing}</p>:null}
  {error?<div className="error-notice" role="alert"><p>{error==='refresh'?t.refreshFailed:error==='retry'?t.prepareRetry:error==='busy'?t.busy:error==='conflict'?t.conflict:t.loadError}</p>{error==='refresh'?<Button variant="outline" isDisabled={busy} onPress={()=>void refreshParent()}>{t.reload}</Button>:error==='retry'?<Button variant="outline" isDisabled={!canManage||busy} onPress={()=>void prepare()}>{t.prepareAgain}</Button>:<Button variant="outline" onPress={reloadStatus}>{t.reload}</Button>}</div>:null}
 </section>
}
