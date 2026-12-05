import type {StudioSource,StudioBroadcast} from '@hallelujahhomechurch/hhc-web-client'
import {CmsApiError,type CmsApi} from './cms-api'
import {mockBroadcasts} from './mock-broadcasts'
const keys=new Map<string,string>()
const sources=new Map<string,StudioSource>(),events=new Map<string,{sourceId:string;mode:'direct'|'scheduled'}>(),direct=new Map<string,string>()
function get(id:string){const value=sources.get(id);if(!value)throw new CmsApiError(404,'broadcast_not_found','Source not found');return value}
function check(id:string,revision:number|undefined){const s=get(id);if(s.revision!==revision)throw new CmsApiError(412,'broadcast_revision_conflict','Changed');return s}
export const mockStudio={
 revealStudioSourceKey:async(id:string)=>{get(id);const streamKey=keys.get(id);if(!streamKey)throw new CmsApiError(409,'stream_key_not_retained','Key not retained');return {streamKey}},
 listStudioSources:async()=>structuredClone([...sources.values()]),
 createStudioSource:async(input:Parameters<CmsApi['createStudioSource']>[0])=>{const id=crypto.randomUUID(),s:StudioSource={id,name:input.name??'Stream',revision:1,configured:true,suffix:input.streamKey?.slice(-4)??null,targetRecordingId:null,inputBusy:false,canRotate:true,directRecordingId:null,directInputReleased:false,directHandoffEnabled:true,directEnabled:false};sources.set(id,s);keys.set(id,input.streamKey??'');return structuredClone(s)},
 renameStudioSource:async(id:string,input:Parameters<CmsApi['renameStudioSource']>[1])=>{const s=check(id,input.expectedRevision);s.name=input.name??s.name;s.revision++;return structuredClone(s)},
 deleteStudioSource:async(id:string,input:Parameters<CmsApi['deleteStudioSource']>[1])=>{const s=check(id,input.expectedRevision);if(s.inputBusy)throw new CmsApiError(409,'broadcast_source_busy','In use');sources.delete(id);keys.delete(id);return structuredClone(s)},
 setStudioSourceKey:async(id:string,input:Parameters<CmsApi['setStudioSourceKey']>[1])=>{const s=check(id,input.expectedRevision);if(s.inputBusy)throw new CmsApiError(409,'broadcast_source_busy','In use');s.suffix=input.streamKey?.slice(-4)??null;s.configured=true;keys.set(id,input.streamKey??'');s.revision++;return structuredClone(s)},
 ensureDirectBroadcast:async(id:string,input:Parameters<CmsApi['ensureDirectBroadcast']>[1]&{title?:string},signal?:AbortSignal)=>{
  signal?.throwIfAborted()
  const s=check(id,input.expectedRevision),prior=direct.get(id),previous=prior?await mockBroadcasts.getBroadcast(prior):null
  if(previous&&!['archived','cancelled','failed','processing'].includes(previous.phase)){
   if(input.title!==undefined)throw new CmsApiError(412,'broadcast_revision_conflict','Changed')
   return previous
  }
  const {broadcast}=await mockBroadcasts.createBroadcast({operationKey:input.operationKey,title:input.title??previous?.title??'直播',description:previous?.description??'',scheduledAt:null,policy:{autoStart:true,autoEnd:true,autoPublish:true},cover:previous?.cover.selection??{mode:'auto'}})
  const result=await mockBroadcasts.announceBroadcast(broadcast.recordingId,{operationKey:input.operationKey+'.announce',expectedRevision:broadcast.revision})
  events.set(broadcast.recordingId,{sourceId:id,mode:'direct'});direct.set(id,broadcast.recordingId);s.directRecordingId=broadcast.recordingId;s.directInputReleased=false;s.directEnabled=true;s.revision++;return result.broadcast
 },
 createStudioSchedule:async(input:Parameters<CmsApi['createStudioSchedule']>[0])=>{get(input.sourceId);const {broadcast}=await mockBroadcasts.createBroadcast({...input,policy:{autoStart:false,autoEnd:true,autoPublish:true}});events.set(broadcast.recordingId,{sourceId:input.sourceId,mode:'scheduled'});return {broadcast,sourceId:input.sourceId,mode:'scheduled'} as StudioBroadcast},
 getStudioBroadcast:async(id:string):Promise<StudioBroadcast>=>({broadcast:await mockBroadcasts.getBroadcast(id),sourceId:events.get(id)?.sourceId??null,mode:events.get(id)?.mode??'legacy'}),
 prepareStudioSource:async(id:string,input:Parameters<CmsApi['prepareStudioSource']>[1])=>{const s=check(id,input.expectedSourceRevision);s.targetRecordingId=input.recordingId;s.revision++;return structuredClone(s)},
 assignStudioSource:async(id:string,input:Parameters<CmsApi['assignStudioSource']>[1]):Promise<StudioBroadcast>=>{check(input.sourceId,input.expectedSourceRevision);const b=await mockBroadcasts.getBroadcast(id);if(b.binding||b.revision!==input.expectedRevision)throw new CmsApiError(409,'broadcast_source_busy','In use');events.set(id,{sourceId:input.sourceId,mode:'scheduled'});return {broadcast:b,sourceId:input.sourceId,mode:'scheduled'}},
}
