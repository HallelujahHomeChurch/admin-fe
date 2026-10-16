import {AccountSessionError} from '@hallelujahhomechurch/account-client'
import {AlertDialog,Button} from '@hallelujahhomechurch/ui'
import {useEffect,useId,useMemo,useRef,useState} from 'react'
import {CmsApiError,type CmsApi,type LiveCoverScope,type LiveCoverSelection,type LiveCoverSettings} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'
import {RecordingCoverUploadField} from './RecordingCoverUploadField'

const labels={
 'zh-Hant':{defaults:'直播預設縮圖',capture:'直播縮圖',auto:'自動擷取直播畫面',custom:'上傳固定縮圖',save:'儲存縮圖設定',once:'直播開始後擷取一張畫面，並沿用至錄影。',inherited:'已帶入開播時的預設設定，可獨立修改。',waiting:'等待直播畫面',pending:'縮圖處理中',failed:'無法產生縮圖，可上傳固定圖片。',error:'縮圖操作未完成，請重試。',conflict:'設定已變更，請重新載入後再修改。',reload:'重新載入',discard:'重新載入將捨棄尚未儲存的縮圖變更。',preview:'目前縮圖',saved:'縮圖設定已儲存。'},
 'zh-Hans':{defaults:'直播默认缩略图',capture:'直播缩略图',auto:'自动截取直播画面',custom:'上传固定缩略图',save:'保存缩略图设置',once:'直播开始后截取一张画面，并沿用至录像。',inherited:'已带入开播时的默认设置，可独立修改。',waiting:'等待直播画面',pending:'缩略图处理中',failed:'无法生成缩略图，可上传固定图片。',error:'缩略图操作未完成，请重试。',conflict:'设置已变更，请重新载入后再修改。',reload:'重新载入',discard:'重新载入将放弃尚未保存的缩略图变更。',preview:'当前缩略图',saved:'缩略图设置已保存。'},
 en:{defaults:'Default live thumbnail',capture:'Live thumbnail',auto:'Capture a live frame automatically',custom:'Upload a fixed thumbnail',save:'Save thumbnail settings',once:'Capture one frame after the stream starts and keep it for the recording.',inherited:'Copied from the defaults when this event started. Changes affect this event only.',waiting:'Waiting for a live frame',pending:'Processing thumbnail',failed:'Could not create a thumbnail. Upload a fixed image instead.',error:'The thumbnail action did not finish. Please retry.',conflict:'Settings changed. Reload before editing again.',reload:'Reload',discard:'Reloading discards unsaved thumbnail changes.',preview:'Current thumbnail',saved:'Thumbnail settings saved.'},
}
type Api=Pick<CmsApi,'getLiveCoverSettings'|'setLiveCoverSettings'|'uploadLiveCover'|'getLiveCoverUpload'>&{getLiveCoverContent:(scope:LiveCoverScope,id?:string,signal?:AbortSignal,selected?:boolean)=>Promise<Blob>}
export function LiveCoverSettingsEditor({api,scope,disabled,onDirtyChange,label,isEvent=false}:{api:Api;scope:LiveCoverScope;disabled:boolean;onDirtyChange:(dirty:boolean)=>void;label?:string;isEvent?:boolean}){
 const {locale}=useLocale(),t=labels[locale],name=useId()
 const recordingId=scope==='defaults'?undefined:scope.recordingId,captureId=scope==='defaults'?undefined:scope.captureId
 const stableScope=useMemo<LiveCoverScope>(()=>recordingId&&captureId?{recordingId,captureId}:'defaults',[recordingId,captureId])
 const [settings,setSettings]=useState<LiveCoverSettings|null>(null),[choice,setChoice]=useState<LiveCoverSelection>({mode:'auto'})
 const [reload,setReload]=useState(0),[pendingUpload,setPendingUpload]=useState(''),[readyUpload,setReadyUpload]=useState('')
 const [working,setWorking]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false)
 const errorRef=useRef(t.error);errorRef.current=t.error
 const saveIntent=useRef<{revision:number;choice:LiveCoverSelection;key:string}|null>(null)
 const saveAbort=useRef<AbortController|null>(null)
 useEffect(()=>()=>saveAbort.current?.abort(),[])
 useEffect(()=>{
  const abort=new AbortController();let first=true
  setSettings(null);setError('');setSaved(false);setPendingUpload('');setReadyUpload('');saveIntent.current=null
  const load=async()=>{try{const value=await api.getLiveCoverSettings(stableScope,abort.signal);if(abort.signal.aborted)return
   setSettings(value);if(first){setChoice(value.selection);first=false}
  }catch{if(!abort.signal.aborted)setError(errorRef.current)}}
  void load();return()=>abort.abort()
 },[api,stableScope,reload])
 const coverState=settings?.coverState
 useEffect(()=>{
  if(stableScope==='defaults'&&!isEvent||!coverState||!['waiting','pending'].includes(coverState))return
  const abort=new AbortController();let timer=0
  const poll=async()=>{try{const value=await api.getLiveCoverSettings(stableScope,abort.signal);if(abort.signal.aborted)return
   setSettings(value)
   if(['waiting','pending'].includes(value.coverState))timer=window.setTimeout(()=>void poll(),5000)
  }catch{if(!abort.signal.aborted)setError(errorRef.current)}}
  timer=window.setTimeout(()=>void poll(),5000)
  return()=>{abort.abort();window.clearTimeout(timer)}
 },[api,stableScope,coverState,settings?.revision,isEvent])
 useEffect(()=>{
  if(!pendingUpload)return
  const abort=new AbortController();let timer=0,attempts=0
  const poll=async()=>{try{const value=await api.getLiveCoverUpload(stableScope,pendingUpload,abort.signal);if(abort.signal.aborted)return
   if(value.state==='ready'){setReadyUpload(value.uploadId);setPendingUpload('')}
   else if(['failed','expired'].includes(value.state)||++attempts>=120){setPendingUpload('');setError(errorRef.current)}
   else timer=window.setTimeout(()=>void poll(),5000)
  }catch{if(!abort.signal.aborted){setPendingUpload('');setError(errorRef.current)}}}
  void poll();return()=>{abort.abort();window.clearTimeout(timer)}
 },[api,stableScope,pendingUpload])
 const changed=Boolean(settings&&JSON.stringify(choice)!==JSON.stringify(settings.selection))
 const dirty=changed||working||saving||Boolean(pendingUpload)
 useEffect(()=>{onDirtyChange(dirty);return()=>onDirtyChange(false)},[dirty,onDirtyChange])
 const customReady=choice.mode==='custom'&&Boolean(choice.uploadId)&&(readyUpload===choice.uploadId||settings?.selection.mode==='custom'&&settings.selection.uploadId===choice.uploadId&&settings.coverState==='ready')
 const select=(value:LiveCoverSelection)=>{setChoice(value);setSaved(false);setError('');saveIntent.current=null}
 const save=async()=>{
  if(!settings||saving||disabled||working||pendingUpload||choice.mode==='custom'&&!customReady)return
  const intent=saveIntent.current??{revision:settings.revision,choice,key:crypto.randomUUID()};saveIntent.current=intent
  const abort=new AbortController();saveAbort.current=abort;setSaving(true);setError('');setSaved(false)
  try{const value=await api.setLiveCoverSettings(stableScope,intent.revision,intent.choice,intent.key,abort.signal);if(abort.signal.aborted)return
   setSettings(value);setChoice(value.selection);saveIntent.current=null;setSaved(true)
  }catch(e){if(!abort.signal.aborted)setError(e instanceof CmsApiError&&[409,412].includes(e.status)?t.conflict:t.error)}
  finally{if(!abort.signal.aborted)setSaving(false)}
 }
 const chosenUpload=choice.mode==='custom'?(customReady?choice.uploadId:undefined):(stableScope!=='defaults'||isEvent)&&settings?.coverState==='ready'?settings.coverId:undefined
 return <section className="recording-live-cover-settings" aria-label={scope==='defaults'?(label??t.defaults):undefined} aria-labelledby={scope==='defaults'?undefined:`${name}-title`}>
  {scope!=='defaults'?<><h3 id={`${name}-title`}>{t.capture}</h3><p className="form-hint">{t.inherited}</p></>:null}
  <fieldset className="recording-live-cover-modes" disabled={disabled||!settings||working||saving}>
   <legend className="sr-only">{label??(scope==='defaults'?t.defaults:t.capture)}</legend>
   <label><input type="radio" name={name} checked={choice.mode==='auto'} onChange={()=>select({mode:'auto'})}/><span>{t.auto}</span></label>
   <p className="form-hint">{t.once}</p>
   <label><input type="radio" name={name} checked={choice.mode==='custom'} onChange={()=>select({mode:'custom',uploadId:readyUpload||settings?.selection.mode==='custom'&&settings.selection.uploadId||''})}/><span>{t.custom}</span></label>
  </fieldset>
  {choice.mode==='custom'?<RecordingCoverUploadField disabled={disabled||saving||Boolean(pendingUpload)} pending={Boolean(pendingUpload)} onBusyChange={setWorking} uploadImage={(blob,key,signal)=>api.uploadLiveCover(stableScope,blob,key,signal)} onUploaded={result=>{select({mode:'custom',uploadId:result.uploadId});setPendingUpload(result.uploadId);setReadyUpload('')}}/>:null}
  {chosenUpload?<LiveCoverPreview api={api} scope={stableScope} uploadId={chosenUpload} selected={!changed} coverState={settings?.coverState} label={t.preview}/>:null}
  {pendingUpload||settings?.coverState==='pending'?<p role="status" className="form-hint">{t.pending}</p>:null}
  {settings?.coverState==='failed'?<p role="status" className="form-hint">{t.failed}</p>:null}
  {(isEvent||stableScope!=='defaults')&&choice.mode==='auto'&&settings?.coverState==='waiting'?<p role="status" className="form-hint">{t.waiting}</p>:null}
  {saved?<p role="status" className="form-hint">{t.saved}</p>:null}
  {error?<div className="error-notice" role="alert">{error}<AlertDialog trigger={<Button variant="outline" size="sm" isDisabled={working||saving}>{t.reload}</Button>} title={t.reload} description={t.discard} confirmLabel={t.reload} cancelLabel={locale==='en'?'Cancel':'取消'} onConfirm={()=>setReload(v=>v+1)}/></div>:null}
  <Button variant="secondary" isPending={saving} isDisabled={disabled||!settings||!changed||working||saving||Boolean(pendingUpload)||choice.mode==='custom'&&!customReady} onPress={()=>void save()}>{t.save}</Button>
 </section>
}
export function LiveCoverPreview({api,scope,uploadId,selected,coverState,label}:{api:Pick<Api,'getLiveCoverContent'>;scope:LiveCoverScope;uploadId?:string;selected:boolean;coverState?:string;label:string}){
 const [image,setImage]=useState<{api:Pick<Api,'getLiveCoverContent'>;id:string;selected:boolean;url:string}|null>(null)
 useEffect(()=>{if(!uploadId)return;const abort=new AbortController();let url='',timer=0,attempts=0
  const load=async()=>{
   attempts++
   try{
    const blob=await api.getLiveCoverContent(scope,uploadId,abort.signal,selected)
    if(abort.signal.aborted||blob.type!=='image/jpeg'||blob.size<1||blob.size>(1<<20))return
    url=URL.createObjectURL(blob);setImage({api,id:uploadId,selected,url})
   }catch(failure){
    const retryable=failure instanceof TypeError||(failure instanceof CmsApiError||failure instanceof AccountSessionError)&&([408,429].includes(failure.status)||failure.status>=500)||failure instanceof CmsApiError&&[404,409].includes(failure.status)
    if(!abort.signal.aborted&&retryable&&attempts<12)timer=window.setTimeout(()=>void load(),5000)
   }
  }
  setImage(null);void load()
  return()=>{abort.abort();window.clearTimeout(timer);if(url)URL.revokeObjectURL(url)}
 },[api,scope,uploadId,selected,coverState])
 return image?.api===api&&image.id===uploadId&&image.selected===selected?<div className="recording-cover-image"><img src={image.url} alt={label} width={1280} height={720}/></div>:null
}
