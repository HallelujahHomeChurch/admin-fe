import {Button} from '@hallelujahhomechurch/ui'
import {ImageIcon} from 'lucide-react'
import {useCallback,useEffect,useState} from 'react'
import type {CmsApi,RecordingCoverList,RecordingCoverSelection} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'
import {coverLabels} from './cover-labels'
import {RecordingCoverUploadField} from './RecordingCoverUploadField'

type CoverApi = Pick<CmsApi,'listRecordingCovers'|'uploadRecordingCover'|'getRecordingCoverContent'>
export function RecordingCoverEditor({api,id,ready,disabled,value,onChange,onBusyChange,refreshKey}:{api:CoverApi;id:string;ready:boolean;disabled:boolean;value:RecordingCoverSelection|null;onChange:(value:RecordingCoverSelection)=>void;onBusyChange:(busy:boolean)=>void;refreshKey:number}) {
 const {locale}=useLocale(),t=coverLabels[locale]
 const [list,setList]=useState<RecordingCoverList|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0)
 const [uploading,setUploading]=useState(false),[pendingUpload,setPendingUpload]=useState('')
 useEffect(()=>{onBusyChange(uploading||Boolean(pendingUpload));return()=>onBusyChange(false)},[uploading,pendingUpload,onBusyChange])
 useEffect(()=>{
  if(!ready)return
  const abort=new AbortController();let timer=0,attempts=0
  const load=async()=>{
   try {
    const result=await api.listRecordingCovers(id,abort.signal)
    if(abort.signal.aborted)return
    setList(result)
    if(pendingUpload||result.items.some(item=>['uploading','pending','processing'].includes(item.state))) {
     if(++attempts<120)timer=window.setTimeout(()=>void load(),5000)
     else {setPendingUpload('');setError(t.failed)}
    }
   } catch {if(!abort.signal.aborted){setPendingUpload('');setError(t.failed)}}
  }
  void load()
  return()=>{abort.abort();window.clearTimeout(timer)}
 },[api,id,ready,reload,refreshKey,t.failed,pendingUpload])
 const chosen=value?.mode==='auto'?value.candidateId:value?.mode==='custom'?list?.items.find(item=>item.uploadId===value.uploadId)?.id:list?.selectedCoverId
 const auto=list?.items.filter(item=>item.kind==='auto')??[]
 const custom=list?.items.filter(item=>item.kind==='custom'&&item.state==='ready')??[]
 const latestCustom=custom[0]
 const customChoices=custom.filter(item=>item.id===chosen||item.id===latestCustom?.id)
 const selectUpload=useCallback(()=>{
  const item=list?.items.find(item=>item.uploadId===pendingUpload)
  if(item?.state==='ready') {onChange({mode:'custom',uploadId:item.uploadId});setPendingUpload('')}
  if(item&&['failed','expired'].includes(item.state)){setPendingUpload('');setError(t.failed)}
 },[list,pendingUpload,onChange,t.failed])
 useEffect(()=>{if(pendingUpload)selectUpload()},[pendingUpload,selectUpload])
 return <div className="recording-cover-editor">
  <h3>{t.title}</h3>
  {!ready?<p className="form-hint">{t.waiting}</p>:<>
   <CoverImage api={api} recordingId={id} coverId={chosen} label={t.preview}/>
   <fieldset className="recording-cover-options" disabled={disabled||uploading||Boolean(pendingUpload)}>
    <legend className="sr-only">{t.title}</legend>
    {auto.map((item,index)=><label key={item.id} className="recording-cover-option">
     <input type="radio" name="recording-cover" checked={chosen===item.id} disabled={item.state!=='ready'} onChange={()=>{setPendingUpload('');onChange({mode:'auto',candidateId:item.id})}}/>
     <CoverImage api={api} recordingId={id} coverId={item.state==='ready'?item.id:undefined} label=""/>
     <span>{t.candidate.replace('{n}',String(index+1))}</span>
    </label>)}
    {customChoices.map(item=><label key={item.id} className="recording-cover-option">
     <input type="radio" name="recording-cover" checked={chosen===item.id} onChange={()=>{setPendingUpload('');onChange({mode:'custom',uploadId:item.uploadId})}}/>
     <CoverImage api={api} recordingId={id} coverId={item.id} label=""/><span>{t.custom}</span>
    </label>)}
   </fieldset>
   <RecordingCoverUploadField disabled={disabled||Boolean(pendingUpload)} pending={Boolean(pendingUpload)} onBusyChange={setUploading} uploadImage={(blob,key,signal)=>api.uploadRecordingCover(id,blob,key,signal)} onUploaded={result=>{setPendingUpload(result.uploadId);setReload(current=>current+1)}}/>
   {uploading||pendingUpload||auto.some(item=>['pending','processing'].includes(item.state))?<p className="form-hint" role="status">{t.pending}</p>:null}
   {error?<div role="alert" className="error-notice">{error}<Button variant="outline" size="sm" onPress={()=>{setError('');setReload(current=>current+1)}}>{t.retry}</Button></div>:null}
  </>}

 </div>
}
function CoverImage({api,recordingId,coverId,label}:{api:CoverApi;recordingId:string;coverId?:string;label:string}) {
 const [image,setImage]=useState<{id:string;url:string}|null>(null)
 useEffect(()=>{
  if(!coverId)return
  const abort=new AbortController();let url=''
  void api.getRecordingCoverContent(recordingId,coverId,abort.signal).then(blob=>{
   if(abort.signal.aborted)return
   url=URL.createObjectURL(blob);setImage({id:coverId,url})
  }).catch(()=>{})
  return()=>{abort.abort();if(url)URL.revokeObjectURL(url)}
 },[api,recordingId,coverId])
 return <div className="recording-cover-image">{image && image.id===coverId?<img src={image.url} alt={label} width={1280} height={720}/>:<ImageIcon aria-hidden="true" size={24}/>}</div>
}
