import {useMemo} from 'react'
import type {BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {CmsApiError,type CmsApi} from '../../lib/cms-api'
import {LiveCoverPreview} from './LiveCoverSettingsEditor'

type CoverApi=Pick<CmsApi,'getBroadcastCoverContent'|'listRecordingCovers'|'getRecordingCoverContent'>
export function BroadcastCoverPreview({api,broadcast,label}:{api:CoverApi;broadcast:BroadcastView;label:string}){
 const archived=broadcast.phase==='archived'
 const previewApi=useMemo(()=>({getLiveCoverContent:async(_scope:unknown,_id?:string,signal?:AbortSignal)=>{
  if(!archived)return api.getBroadcastCoverContent(broadcast.recordingId,undefined,signal)
  const covers=await api.listRecordingCovers(broadcast.recordingId,signal)
  if(!covers.selectedCoverId||!covers.items.some(item=>item.id===covers.selectedCoverId&&item.state==='ready'))throw new CmsApiError(404,'cover_not_ready','Cover not ready')
  return api.getRecordingCoverContent(broadcast.recordingId,covers.selectedCoverId,signal)
 }}),[api,broadcast.recordingId,archived])
 if(!archived&&broadcast.cover?.coverState!=='ready')return null
 return <LiveCoverPreview api={previewApi} scope="defaults" uploadId={`${broadcast.recordingId}:${broadcast.revision}:${broadcast.cover?.revision}`} selected coverState={broadcast.phase} label={label}/>
}
