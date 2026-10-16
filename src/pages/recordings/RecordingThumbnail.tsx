import {useMemo} from 'react'
import {Video} from 'lucide-react'
import type {MemberRecording} from '../../lib/cms-api'
import {CmsApiError} from '../../lib/cms-api'
import {useAuth} from '../../auth/auth-context'
import {LiveCoverPreview} from './LiveCoverSettingsEditor'

export function RecordingThumbnail({record}:{record:MemberRecording}){
 const {cmsApi}=useAuth()
 const api=useMemo(()=>({getLiveCoverContent:async(_scope:unknown,_id?:string,signal?:AbortSignal)=>{
  if(record.isBroadcast&&!record.readyAt)return cmsApi.getBroadcastCoverContent(record.id,undefined,signal)
  const covers=await cmsApi.listRecordingCovers(record.id,signal)
  if(covers.selectedCoverId&&covers.items.some(item=>item.id===covers.selectedCoverId&&item.state==='ready'))return cmsApi.getRecordingCoverContent(record.id,covers.selectedCoverId,signal)
  throw new CmsApiError(404,'cover_not_ready','Cover not ready')
 }}),[cmsApi,record.id,record.isBroadcast,record.readyAt])
 return <span className="recording-list-thumbnail" aria-hidden="true"><Video size={24}/><LiveCoverPreview api={api} scope="defaults" uploadId={`${record.id}:${record.version}:${record.selectedCoverId??''}`} selected label=""/></span>
}
