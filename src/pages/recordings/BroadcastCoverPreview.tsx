import {useEffect,useMemo,useState} from 'react'
import type {BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {CmsApiError,type CmsApi} from '../../lib/cms-api'
import {LiveCoverPreview} from './LiveCoverSettingsEditor'

type CoverApi=Pick<CmsApi,'getBroadcastCoverContent'|'listRecordingCovers'|'getRecordingCoverContent'>
export function BroadcastCoverPreview({api,broadcast,label}:{api:CoverApi;broadcast:BroadcastView;label:string}){
 const archived=broadcast.phase==='archived',id=broadcast.recordingId,revision=broadcast.revision
 const [selection,setSelection]=useState<{api:CoverApi;id:string;revision:number;coverId:string}|null>(null)
 useEffect(()=>{
  if(!archived)return
  const abort=new AbortController();let timer=0,attempts=0
  const load=async()=>{
   attempts++
   try{
    // The live snapshot's revision cannot identify a subsequently edited VOD cover.
    const covers=await api.listRecordingCovers(id,abort.signal)
    if(!covers.selectedCoverId||!covers.items.some(item=>item.id===covers.selectedCoverId&&item.state==='ready'))throw new CmsApiError(404,'cover_not_ready','Cover not ready')
    if(!abort.signal.aborted)setSelection({api,id,revision,coverId:covers.selectedCoverId})
   }catch(error){
    if(abort.signal.aborted)return
    setSelection(null)
    const status=typeof error==='object'&&error!==null&&'status' in error?Number(error.status):0
    if(attempts<12&&(error instanceof TypeError||[404,408,409,429].includes(status)||status>=500))timer=window.setTimeout(()=>void load(),5000)
   }
  }
  void load();return()=>{abort.abort();window.clearTimeout(timer)}
 },[api,id,revision,archived])
 const coverId=selection?.api===api&&selection.id===id&&selection.revision===revision?selection.coverId:undefined
 const previewApi=useMemo(()=>({getLiveCoverContent:async(_scope:unknown,_id?:string,signal?:AbortSignal)=>{
  if(!archived)return api.getBroadcastCoverContent(id,undefined,signal)
  return api.getRecordingCoverContent(id,coverId!,signal)
 }}),[api,id,archived,coverId])
 if(archived?!coverId:broadcast.cover?.coverState!=='ready')return null
 return <LiveCoverPreview api={previewApi} scope="defaults" uploadId={archived?coverId:`${id}:${revision}:${broadcast.cover?.revision}`} selected coverState={broadcast.phase} label={label} cacheResource={archived?`recording-cover:${id}:${coverId}`:`broadcast:${id}`} cacheRevision={archived?coverId:String(broadcast.cover?.revision??revision)}/>
}
