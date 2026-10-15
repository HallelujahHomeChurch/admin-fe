import {AlertDialog,Button,Input,Label,TextField} from '@hallelujahhomechurch/ui'
import {useEffect,useRef,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {CmsApiError,type CmsApi} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'
import {broadcastSourceLabels} from './broadcast-source-labels'
import {BroadcastSourceTarget} from './BroadcastSourceTarget'

type Metadata=Awaited<ReturnType<CmsApi['getBroadcastSource']>>
type Target=Awaited<ReturnType<CmsApi['getBroadcast']>>
type Intent=Parameters<CmsApi['setBroadcastSourceStreamKey']>[0]
export function BroadcastSourceKey({canManage,onDirtyChange}:{canManage:boolean;onDirtyChange:(dirty:boolean)=>void}){
 const {cmsApi}=useAuth(),{locale,messages}=useLocale(),t=broadcastSourceLabels[locale]
 const [metadata,setMetadata]=useState<Metadata|null>(null),[secret,setSecret]=useState(''),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[pending,setPending]=useState(false),[error,setError]=useState<'load'|'retry'|'conflict'|null>(null),[reload,setReload]=useState(0),[copyState,setCopyState]=useState<'idle'|'copied'|'failed'>('idle')
 const [target,setTarget]=useState<Target|null>(null),[missingTarget,setMissingTarget]=useState<string|null>(null)
 const intent=useRef<Intent|null>(null),request=useRef<AbortController|null>(null),saving=useRef(false),permission=useRef(canManage)
 permission.current=canManage
 const availableSecret=canManage&&metadata?.configured&&metadata.suffix&&secret.endsWith(metadata.suffix)?secret:''
 useEffect(()=>{if(secret&&!availableSecret){setSecret('');setVisible(false);setCopyState('idle')}},[secret,availableSecret])
 useEffect(()=>{if(!canManage){request.current?.abort();intent.current=null;setPending(false);setBusy(false);setError(current=>current==='retry'?'conflict':current)}},[canManage])
 useEffect(()=>()=>request.current?.abort(),[])
 useEffect(()=>{onDirtyChange(pending||busy);return()=>onDirtyChange(false)},[pending,busy,onDirtyChange])
 useEffect(()=>{
  const controller=new AbortController();let timer=0,failures=0
  const load=async()=>{
   try{
    const value=await cmsApi.getBroadcastSource(controller.signal)
    if(controller.signal.aborted)return
    setMetadata(current=>!current||value.revision>=current.revision?value:current)
    let missing=false
    const receiving=value.targetRecordingId?await cmsApi.getBroadcast(value.targetRecordingId,controller.signal).catch(failure=>{if(failure instanceof CmsApiError&&failure.status===404&&failure.code==='broadcast_not_found'){missing=true;return null}throw failure}):null
    if(controller.signal.aborted)return
    setMissingTarget(missing?value.targetRecordingId:null)
    setTarget(current=>current&&receiving&&current.recordingId===receiving.recordingId&&current.revision>receiving.revision?current:receiving)
    setError(current=>current==='load'?null:current);failures=0
   }catch(failure){
    if(controller.signal.aborted)return
    setTarget(null)
    setMissingTarget(null)
    setError(current=>current??'load');failures++
    if(failure instanceof CmsApiError&&[401,403,404].includes(failure.status)){setMetadata(null);setSecret('');return}
   }
   if(!controller.signal.aborted&&failures<6)timer=window.setTimeout(()=>void load(),failures?Math.min(60000,5000*2**failures):5000)
  }
  void load()
  return()=>{controller.abort();window.clearTimeout(timer)}
 },[cmsApi,reload])
 const save=async()=>{
  if(saving.current||!canManage||!metadata||!intent.current&&!metadata.canRotate)return
  saving.current=true;setBusy(true);setError(null)
  const controller=new AbortController();request.current=controller
  try{
   if(!intent.current){
    const bytes=crypto.getRandomValues(new Uint8Array(32))
    const token=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
    intent.current={operationKey:crypto.randomUUID(),expectedSourceRevision:metadata.revision,streamKey:`hhc_stream_${token}`}
    setSecret('');setVisible(false);setCopyState('idle')
   }
   setPending(true)
   const value=await cmsApi.setBroadcastSourceStreamKey(intent.current,controller.signal)
   if(controller.signal.aborted||!permission.current)return
   setSecret(intent.current!.streamKey);setVisible(false);setCopyState('idle');setMetadata(current=>!current||value.revision>=current.revision?value:current);intent.current=null;setPending(false)
  }catch(failure){
   if(!controller.signal.aborted){
    const terminal=failure instanceof CmsApiError&&[400,403,404,409,410,412].includes(failure.status)
    if(terminal){intent.current=null;setPending(false);setSecret('')}
    setError(terminal?'conflict':'retry')
   }
  }finally{saving.current=false;if(!controller.signal.aborted)setBusy(false)}
 }
 const copy=async()=>{try{await navigator.clipboard.writeText(availableSecret);setCopyState('copied')}catch{setCopyState('failed');setVisible(true)}}
 const reloadStatus=()=>{setMetadata(null);setError(null);setReload(value=>value+1)}
 const editable=canManage&&metadata?.canRotate&&!error&&!pending
 return <section className="bulletin-editor-section broadcast-stream-key" aria-label={t.title}>
  <h2>{t.title}</h2><p className="form-hint">{t.instruction}</p>
  {!metadata&&!error?<p role="status">{t.loading}</p>:null}
  {busy?<p role="status">{t.saving}</p>:null}
  {metadata?<p>{metadata.configured?`${t.configured}${metadata.suffix?` · …${metadata.suffix}`:''}`:t.empty}</p>:null}
  {metadata?.configured?<BroadcastSourceTarget source={metadata} target={target} missing={missingTarget===metadata.targetRecordingId} error={Boolean(error)}/>:null}
  {availableSecret?<><TextField value={availableSecret} isReadOnly><Label>{t.title}</Label><Input type={visible?'text':'password'} autoComplete="off" spellCheck={false} className="sentry-mask" onFocus={event=>event.target.select()}/></TextField><div className="toolbar-actions"><Button variant="secondary" onPress={()=>void copy()}>{t.copy}</Button><Button variant="tertiary" onPress={()=>setVisible(value=>!value)}>{visible?t.hide:t.reveal}</Button></div><p className="form-hint">{t.once}</p>{copyState!=='idle'?<p role="status">{copyState==='copied'?t.copied:t.copyFailed}</p>:null}</>:metadata?.configured?<p className="form-hint">{t.unavailable}</p>:null}
  {metadata&&!metadata.canRotate?<p className="form-hint">{t.locked}</p>:null}
  {editable?metadata.configured?<AlertDialog trigger={<Button variant="secondary" isDisabled={busy}>{t.reset}</Button>} title={t.reset} description={t.resetConfirm} confirmLabel={t.reset} cancelLabel={messages.cancel} onConfirm={save}/>:<Button variant="secondary" isDisabled={busy} isPending={busy} onPress={()=>void save()}>{t.create}</Button>:null}
  {error?<div className="error-notice" role="alert"><p>{error==='retry'?t.retryHint:error==='conflict'?t.conflict:t.loadError}</p>{error==='retry'?<Button variant="outline" isDisabled={!canManage||busy} isPending={busy} onPress={()=>void save()}>{t.retry}</Button>:<Button variant="outline" onPress={reloadStatus}>{t.reload}</Button>}</div>:null}
 </section>
}
