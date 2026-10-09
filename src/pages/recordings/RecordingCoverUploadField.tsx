import {Button,FileUploadField,Modal} from '@hallelujahhomechurch/ui'
import {LoaderCircle} from 'lucide-react'
import {useEffect,useRef,useState} from 'react'
import Cropper,{type Area} from 'react-easy-crop'
import type {RecordingCoverUpload} from '../../lib/cms-api'
import {createCroppedImageBlob} from '../../lib/banner-crop'
import {validateRecordingCoverSource} from '../../lib/recording-cover-image'
import {useLocale} from '../../preferences/locale-context'
import {coverLabels} from './cover-labels'

export function RecordingCoverUploadField({uploadImage,onUploaded,onBusyChange,disabled,pending=false}:{uploadImage:(blob:Blob,key:string,signal:AbortSignal)=>Promise<RecordingCoverUpload>;onUploaded:(value:RecordingCoverUpload)=>void;onBusyChange:(busy:boolean)=>void;disabled:boolean;pending?:boolean}) {
 const {locale}=useLocale(),t=coverLabels[locale]
 const pendingUpload=pending
 const [source,setSource]=useState(''),[crop,setCrop]=useState({x:0,y:0}),[zoom,setZoom]=useState(1),[area,setArea]=useState<Area|null>(null)
 const [uploading,setUploading]=useState(false),[pendingPreview,setPendingPreview]=useState(''),[error,setError]=useState('')
 const sourceRef=useRef(''),previewRef=useRef(''),selectionGeneration=useRef(0),controller=useRef<AbortController|null>(null)
 useEffect(()=>{onBusyChange(uploading||Boolean(source));return()=>onBusyChange(false)},[uploading,source,onBusyChange])
 useEffect(()=>()=>{selectionGeneration.current++;controller.current?.abort();if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);if(previewRef.current)URL.revokeObjectURL(previewRef.current)},[])
 useEffect(()=>{if(!uploading&&!pending&&previewRef.current){URL.revokeObjectURL(previewRef.current);previewRef.current='';setPendingPreview('')}},[uploading,pending])
 const close=()=>{if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);sourceRef.current='';setSource('');setArea(null)}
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
   const result=await uploadImage(blob,crypto.randomUUID(),abort.signal)
   if(abort.signal.aborted)return
   onUploaded(result)
  } catch {if(!abort.signal.aborted)setError(t.failed)}
  finally{if(!abort.signal.aborted)setUploading(false);controller.current=null}
 }
 return <>   <FileUploadField label={t.upload} description={t.hint} accept="image/jpeg,image/png" items={[]} maxFiles={1} maxTotalBytes={5*1024*1024} isDisabled={disabled||uploading||Boolean(pendingUpload)}
    labels={{add:t.upload,drop:t.drop,selectedFiles:t.upload,tooManyFiles:t.single,totalSizeExceeded:t.invalid,filesAdded:()=>t.selected,fileRemoved:()=>t.removed}}
    removeLabel={()=>t.removed} onRemove={()=>undefined} onFilesAdded={([file])=>{if(file)void choose(file)}}/>
{(uploading||pending)&&pendingPreview?<div className="recording-cover-option" role="status" aria-label={t.custom} aria-busy="true"><div className="recording-cover-image"><img src={pendingPreview} alt="" width={1280} height={720}/></div><span><LoaderCircle size={16} aria-hidden="true"/>{uploading?t.uploading:t.pending}</span></div>:null}{error?<p className="error-notice" role="alert">{error}</p>:null}  <Modal isOpen={Boolean(source)} onOpenChange={open=>{if(!open&&!uploading)close()}}>
   <Modal.Backdrop><Modal.Container className="banner-modal-container" placement="center"><Modal.Dialog>
    <Modal.Header><Modal.Heading>{t.crop}</Modal.Heading></Modal.Header>
    <Modal.Body><div className="banner-cropper"><Cropper image={source} aspect={16/9} crop={crop} zoom={zoom} minZoom={1} maxZoom={3} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_,pixels)=>setArea(pixels)}/></div>
     <label className="banner-zoom-control"><span>{t.zoom}</span><input aria-label={t.zoom} type="range" min="1" max="3" step="0.01" value={zoom} onChange={event=>setZoom(Number(event.target.value))}/></label>
    </Modal.Body>
    <Modal.Footer><Button variant="ghost" isDisabled={uploading} onPress={close}>{t.cancel}</Button><Button isPending={uploading} isDisabled={!area||disabled||uploading} onPress={()=>void upload()}>{t.apply}</Button></Modal.Footer>
   </Modal.Dialog></Modal.Container></Modal.Backdrop>
  </Modal>
 </>
}
