import {Button,FileUploadField,Modal} from '@hallelujahhomechurch/ui'
import {ImageIcon,LoaderCircle} from 'lucide-react'
import {useCallback,useEffect,useRef,useState} from 'react'
import Cropper,{type Area} from 'react-easy-crop'
import type {CmsApi,RecordingCoverList,RecordingCoverSelection} from '../../lib/cms-api'
import {createCroppedImageBlob} from '../../lib/banner-crop'
import {validateRecordingCoverSource} from '../../lib/recording-cover-image'
import {useLocale} from '../../preferences/locale-context'
import {coverLabels} from './cover-labels'

type CoverApi = Pick<CmsApi,'listRecordingCovers'|'uploadRecordingCover'|'getRecordingCoverContent'>
export function RecordingCoverEditor({api,id,ready,disabled,value,onChange,onBusyChange,refreshKey}:{api:CoverApi;id:string;ready:boolean;disabled:boolean;value:RecordingCoverSelection|null;onChange:(value:RecordingCoverSelection)=>void;onBusyChange:(busy:boolean)=>void;refreshKey:number}) {
 const {locale}=useLocale(),t=coverLabels[locale]
 const [list,setList]=useState<RecordingCoverList|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0)
 const [source,setSource]=useState(''),[crop,setCrop]=useState({x:0,y:0}),[zoom,setZoom]=useState(1),[area,setArea]=useState<Area|null>(null)
 const [uploading,setUploading]=useState(false),[pendingUpload,setPendingUpload]=useState('')
 const [pendingPreview,setPendingPreview]=useState('')
 const previewRef=useRef('')
 const selectionGeneration=useRef(0)
 const sourceRef=useRef(''),controller=useRef<AbortController|null>(null)
 useEffect(()=>{onBusyChange(uploading||Boolean(pendingUpload));return()=>onBusyChange(false)},[uploading,pendingUpload,onBusyChange])
 useEffect(()=>()=>{selectionGeneration.current++;controller.current?.abort();if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);if(previewRef.current)URL.revokeObjectURL(previewRef.current)},[])
 useEffect(()=>{if(!uploading&&!pendingUpload&&previewRef.current){URL.revokeObjectURL(previewRef.current);previewRef.current='';setPendingPreview('')}},[uploading,pendingUpload])
 const close=()=>{if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);sourceRef.current='';setSource('');setArea(null)}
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
 const choose=async(file:File)=>{
  const generation=++selectionGeneration.current
  try {
   const valid=await validateRecordingCoverSource(file)
   if(generation!==selectionGeneration.current)return
   if(!valid){setError(t.invalid);return}
   close();sourceRef.current=URL.createObjectURL(file);setSource(sourceRef.current)
   setCrop({x:0,y:0});setZoom(1);setArea(null);setError('')
  } catch{if(generation===selectionGeneration.current)setError(t.invalid)}
 }
 const upload=async()=>{
  if(!area||uploading)return
  const abort=new AbortController();controller.current=abort;setUploading(true)
  try {
   const blob=await createCroppedImageBlob(source,area,1280,720,0.85)
   if(abort.signal.aborted)return
   if(blob.size>5*1024*1024)throw new Error('Cover exceeds limit')
   if(previewRef.current)URL.revokeObjectURL(previewRef.current)
   previewRef.current=URL.createObjectURL(blob);setPendingPreview(previewRef.current);close();setError('')
   const result=await api.uploadRecordingCover(id,blob,crypto.randomUUID(),abort.signal)
   if(abort.signal.aborted)return
   setPendingUpload(result.uploadId);setReload(current=>current+1)
  } catch {if(!abort.signal.aborted)setError(t.failed)}
  finally{if(!abort.signal.aborted)setUploading(false);controller.current=null}
 }
 return <div className="recording-cover-editor">
  <h3>{t.title}</h3>
  {!ready?<p className="form-hint">{t.waiting}</p>:<>
   <CoverImage api={api} recordingId={id} coverId={chosen} label={t.preview}/>
   <fieldset className="recording-cover-options" disabled={disabled||uploading||Boolean(pendingUpload)}>
    <legend className="sr-only">{t.title}</legend>
    {(uploading||pendingUpload)&&pendingPreview?<div className="recording-cover-option" role="status" aria-label={t.custom} aria-busy="true">
     <div className="recording-cover-image"><img src={pendingPreview} alt="" width={1280} height={720}/></div>
     <span><LoaderCircle className="recording-cover-spinner" size={16} aria-hidden="true"/>{t.custom}</span>
     <small>{uploading?t.uploading:t.pending}</small>
    </div>:null}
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
   <FileUploadField label={t.upload} description={t.hint} accept="image/jpeg,image/png" items={[]} maxFiles={1} maxTotalBytes={5*1024*1024} isDisabled={disabled||uploading||Boolean(pendingUpload)}
    labels={{add:t.upload,drop:t.drop,selectedFiles:t.upload,tooManyFiles:t.single,totalSizeExceeded:t.invalid,filesAdded:()=>t.selected,fileRemoved:()=>t.removed}}
    removeLabel={()=>t.removed} onRemove={()=>undefined} onFilesAdded={([file])=>{if(file)void choose(file)}}/>
   {uploading||pendingUpload||auto.some(item=>['pending','processing'].includes(item.state))?<p className="form-hint" role="status">{t.pending}</p>:null}
   {error?<div role="alert" className="error-notice">{error}<Button variant="outline" size="sm" onPress={()=>{setError('');setReload(current=>current+1)}}>{t.retry}</Button></div>:null}
  </>}
  <Modal isOpen={Boolean(source)} onOpenChange={open=>{if(!open&&!uploading)close()}}>
   <Modal.Backdrop><Modal.Container className="banner-modal-container" placement="center"><Modal.Dialog>
    <Modal.Header><Modal.Heading>{t.crop}</Modal.Heading></Modal.Header>
    <Modal.Body><div className="banner-cropper"><Cropper image={source} aspect={16/9} crop={crop} zoom={zoom} minZoom={1} maxZoom={3} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_,pixels)=>setArea(pixels)}/></div>
     <label className="banner-zoom-control"><span>{t.zoom}</span><input aria-label={t.zoom} type="range" min="1" max="3" step="0.01" value={zoom} onChange={event=>setZoom(Number(event.target.value))}/></label>
    </Modal.Body>
    <Modal.Footer><Button variant="ghost" isDisabled={uploading} onPress={close}>{t.cancel}</Button><Button isPending={uploading} isDisabled={!area||disabled||uploading} onPress={()=>void upload()}>{t.apply}</Button></Modal.Footer>
   </Modal.Dialog></Modal.Container></Modal.Backdrop>
  </Modal>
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
