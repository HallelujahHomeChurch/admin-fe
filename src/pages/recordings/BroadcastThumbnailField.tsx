import {Button,Switch} from '@hallelujahhomechurch/ui'
import type {BroadcastView,LiveCoverSelection} from '@hallelujahhomechurch/hhc-web-client'
import {useEffect,useState} from 'react'
import {useAuth} from '../../auth/auth-context'
import {useLocale} from '../../preferences/locale-context'
import {RecordingCoverUploadField} from './RecordingCoverUploadField'
import {LiveCoverPreview} from './LiveCoverSettingsEditor'

type PreviewApi=Parameters<typeof LiveCoverPreview>[0]['api']
export type ThumbnailDraft={selection:LiveCoverSelection;changed:boolean;blocked:boolean}
// Uploading stages bytes; the parent commits selection with the rest of the details.
export function BroadcastThumbnailField({recordingId,initial,api,disabled,onDraftChange}:{recordingId:string;initial:BroadcastView['cover'];api:PreviewApi;disabled:boolean;onDraftChange:(draft:ThumbnailDraft)=>void}){
 const {cmsApi}=useAuth(),{locale}=useLocale(),en=locale==='en'
 const [original]=useState(initial),[choice,setChoice]=useState(initial.selection),[pending,setPending]=useState(''),[ready,setReady]=useState(initial.selection.mode==='custom'&&initial.coverState==='ready'?initial.selection.uploadId:''),[working,setWorking]=useState(false),[error,setError]=useState(false),[retry,setRetry]=useState(0)
 useEffect(()=>{
  if(!pending)return
  const abort=new AbortController();let timer=0,attempts=0
  setError(false)
  const poll=async()=>{try{const value=await cmsApi.getBroadcastCoverUpload(recordingId,pending,abort.signal);if(abort.signal.aborted)return
   if(value.state==='ready'){setReady(value.uploadId);setPending('')}
   else if(['failed','expired'].includes(value.state)||++attempts>=120){setError(true)}
   else timer=window.setTimeout(()=>void poll(),5000)
  }catch{if(!abort.signal.aborted)setError(true)}}
  void poll();return()=>{abort.abort();clearTimeout(timer)}
 },[cmsApi,recordingId,pending,retry])
 useEffect(()=>{if(initial.selection.mode==='custom'&&initial.coverState==='ready'&&choice.mode==='custom'&&choice.uploadId===initial.selection.uploadId)setReady(initial.selection.uploadId)},[initial.selection,initial.coverState,choice])
 const changed=JSON.stringify(choice)!==JSON.stringify(original.selection)
 const blocked=working||Boolean(pending)||changed&&choice.mode==='custom'&&(!choice.uploadId||ready!==choice.uploadId)
 useEffect(()=>{onDraftChange({selection:choice,changed,blocked})},[choice,changed,blocked,onDraftChange])
 const uploadId=choice.mode==='custom'&&ready===choice.uploadId?choice.uploadId:undefined
 return <section className="studio-thumbnail-field">
  <Switch label={en?'Upload a custom thumbnail':locale==='zh-Hans'?'上传自定义缩略图':'上傳自訂縮圖'} isSelected={choice.mode==='custom'} isDisabled={disabled||working} onChange={custom=>{setChoice(custom?{mode:'custom',uploadId:ready}:{mode:'auto'});setPending('');setError(false)}}/>
  {choice.mode==='custom'?<><RecordingCoverUploadField disabled={disabled} pending={Boolean(pending)&&!error} onBusyChange={setWorking} uploadImage={(blob,key,signal)=>cmsApi.uploadBroadcastCover(recordingId,blob,key,signal)} onUploaded={value=>{setChoice({mode:'custom',uploadId:value.uploadId});setReady('');setPending(value.uploadId)}}/>
   {uploadId?<LiveCoverPreview api={api} scope="defaults" uploadId={uploadId} selected={!changed} coverState="ready" label={en?'Thumbnail':'縮圖'}/>:null}
   {pending&&!error?<p role="status" className="form-hint">{en?'Processing thumbnail…':'縮圖處理中…'}</p>:null}
   {error?<p role="alert" className="error-notice">{en?'Could not prepare the thumbnail. Retry or choose another image.':'無法完成縮圖處理，請重試或選擇其他圖片。'}<Button variant="tertiary" onPress={()=>setRetry(v=>v+1)}>{en?'Retry':'重試'}</Button></p>:null}
  </>:null}
 </section>
}
