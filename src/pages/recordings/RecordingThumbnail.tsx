import {useMemo} from 'react'
import {Video} from 'lucide-react'
import type {AdminRecording} from '../../lib/cms-api'
import {CmsApiError} from '../../lib/cms-api'
import {useAuth} from '../../auth/auth-context'
import {LiveCoverPreview} from './LiveCoverSettingsEditor'

export function RecordingThumbnail({record}:{record:AdminRecording}){
 const {cmsApi}=useAuth()
 const api=useMemo(()=>({getLiveCoverContent:async(_scope:unknown,_id?:string,signal?:AbortSignal)=>{
  if(record.isBroadcast&&!record.readyAt)return cmsApi.getBroadcastCoverContent(record.id,undefined,signal)
  if(record.selectedCoverId)return cmsApi.getRecordingCoverContent(record.id,record.selectedCoverId,signal)
  const covers=await cmsApi.listRecordingCovers(record.id,signal)
  if(covers.selectedCoverId&&covers.items.some(item=>item.id===covers.selectedCoverId&&item.state==='ready'))return cmsApi.getRecordingCoverContent(record.id,covers.selectedCoverId,signal)
  throw new CmsApiError(404,'cover_not_ready','Cover not ready')
 }}),[cmsApi,record.id,record.isBroadcast,record.readyAt,record.selectedCoverId])
 return <span className="recording-list-thumbnail" aria-hidden="true"><Video size={24}/>{(record.isBroadcast||record.readyAt)?<LiveCoverPreview api={api} scope="defaults" uploadId={`${record.id}:${record.version}:${record.selectedCoverId??''}`} selected label="" cacheResource={`recording:${record.id}`} cacheRevision={record.selectedCoverId||String(record.version)} expiresAt={record.expiresAt}/>:null}</span>
}
