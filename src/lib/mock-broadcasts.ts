import type {BroadcastView,BroadcastMutationInput,BroadcastMutationResult,BroadcastUpdateInput} from '@hallelujahhomechurch/hhc-web-client'
import {CmsApiError,type CmsApi} from './cms-api'
import {mockRecordings} from './mock-recordings'
const broadcasts=new Map<string,BroadcastView>(),receipts=new Map<string,{payload:string;result:BroadcastMutationResult}>(),uploads=new Map<string,{recordingId:string;blob:Blob}>()
const streamKeys=new Map<string,{digest:string;suffix:string}>(),keyReceipts=new Map<string,{id:string;digest:string;revision:number;result:{configured:boolean;canRotate:boolean;revision:number;suffix:string|null}}>()
function keyStatus(id:string){const broadcast=get(id);return {configured:streamKeys.has(id),canRotate:!broadcast.binding&&['draft','scheduled'].includes(broadcast.phase),revision:broadcast.revision,suffix:streamKeys.get(id)?.suffix??null}}
function get(id:string){const value=broadcasts.get(id);if(!value)throw new CmsApiError(404,'broadcast_not_found','Broadcast not found');return structuredClone(value)}
function mutation(id:string,input:BroadcastMutationInput,operation:BroadcastMutationResult['receipt']['operation'],patch:Partial<BroadcastView>){
 const payload=JSON.stringify({id,input,operation,patch}),prior=receipts.get(input.operationKey)
 if(prior){if(prior.payload!==payload)throw new CmsApiError(409,'broadcast_operation_conflict','Operation changed');return structuredClone(prior.result)}
 const current=get(id);if(current.revision!==input.expectedRevision)throw new CmsApiError(409,'broadcast_revision_conflict','Changed')
 const broadcast={...current,...patch,revision:current.revision+1},result:BroadcastMutationResult={broadcast,receipt:{operationKey:input.operationKey,operation,state:'completed'}}
 broadcasts.set(id,broadcast);receipts.set(input.operationKey,{payload,result});return structuredClone(result)
}
export const mockBroadcasts={
 getBroadcastCapabilities:async()=>({protocolVersions:['b1-2026-10-10.rc1' as const],maxActiveCaptures:1 as const,markerMode:'next-common-segment' as const}),
 listBroadcasts:async()=>({items:[...broadcasts.values()].map(value=>structuredClone(value)),nextCursor:null}),
 getBroadcastStreamKey:async(id:string)=>keyStatus(id),
 setBroadcastStreamKey:async(id:string,input:Parameters<CmsApi['setBroadcastStreamKey']>[1])=>{
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.streamKey))),value=>value.toString(16).padStart(2,'0')).join('')
  const status=keyStatus(id),prior=keyReceipts.get(input.operationKey)
  if(!status.canRotate)throw new CmsApiError(409,'broadcast_state_conflict','Already bound or ended')
  if(prior){if(prior.id!==id||prior.digest!==digest||prior.revision!==input.expectedRevision||streamKeys.get(id)?.digest!==digest)throw new CmsApiError(409,'broadcast_operation_conflict','Changed');return structuredClone(prior.result)}
  if(status.revision!==input.expectedRevision)throw new CmsApiError(409,'broadcast_revision_conflict','Changed')
  streamKeys.set(id,{digest,suffix:input.streamKey.slice(-4)});broadcasts.set(id,{...get(id),revision:status.revision+1})
  const result=keyStatus(id);keyReceipts.set(input.operationKey,{id,digest,revision:input.expectedRevision,result});return result
 },
 getBroadcast:async(id:string)=>get(id),
 createBroadcast:async(input:Parameters<CmsApi['createBroadcast']>[0])=>{
  const prior=receipts.get(input.operationKey);if(prior)return structuredClone(prior.result)
  const record=await mockRecordings.createRecording(input.title,input.operationKey)
  const broadcast:BroadcastView={recordingId:record.id,revision:1,title:input.title,description:input.description,scheduledAt:input.scheduledAt,policy:input.policy,announced:false,phase:'draft',cover:{revision:1,selection:input.cover??{mode:'auto'},coverState:'waiting'},binding:null,boundaries:{startSequence:null,endSequenceExclusive:null,revision:1},health:{state:'waiting',lastConfirmedAt:null,lastPublishedAt:null,verifiedEndSeconds:null,queuedObjects:0,reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
  const result:BroadcastMutationResult={broadcast,receipt:{operationKey:input.operationKey,operation:'create',state:'completed'}};broadcasts.set(record.id,broadcast);receipts.set(input.operationKey,{payload:JSON.stringify(input),result});return structuredClone(result)
 },
 updateBroadcast:async(id:string,input:BroadcastUpdateInput)=>{const {operationKey,expectedRevision,cover,...fields}=input;return mutation(id,{operationKey,expectedRevision},'update',{...fields,...(cover?{cover:{revision:expectedRevision+1,selection:cover,coverState:cover.mode==='custom'?'ready':'waiting'}}:{})})},
 announceBroadcast:async(id:string,input:BroadcastMutationInput)=>mutation(id,input,'announce',{announced:true,phase:get(id).binding?'preview':'scheduled'}),
 cancelBroadcast:async(id:string,input:BroadcastMutationInput)=>mutation(id,input,'cancel',{phase:'cancelled'}),
 startBroadcast:async(id:string,input:BroadcastMutationInput)=>{const b=get(id);if(!b.binding||!b.announced)throw new CmsApiError(409,'broadcast_state_conflict','Bind and announce first');return mutation(id,input,'start',{phase:'start_pending',pendingCommand:{commandId:crypto.randomUUID(),kind:'start',captureId:b.binding.captureId,epoch:b.binding.epoch,requestedAt:new Date().toISOString(),status:'pending',boundarySequence:null}})},
 endBroadcast:async(id:string,input:BroadcastMutationInput)=>mutation(id,input,'end',{phase:'end_pending'}),
 emergencyCloseBroadcast:async(id:string,input:Parameters<CmsApi['emergencyCloseBroadcast']>[1])=>mutation(id,input,'emergency-close',{phase:'processing',archive:{state:'none',reason:input.reason}}),
 cancelBroadcastCommand:async(id:string,_commandId:string,input:BroadcastMutationInput)=>mutation(id,input,'cancel-command',{phase:'preview',pendingCommand:null}),
 bindBroadcast:async()=>{throw new CmsApiError(503,'demo_unavailable','OBS is paused in demo')},
 getBroadcastPreviewAccess:async():Promise<Awaited<ReturnType<CmsApi['getBroadcastPreviewAccess']>>>=>{throw new CmsApiError(503,'demo_unavailable','No media in demo')},
 uploadBroadcastCover:async(id:string,blob:Blob,key:string)=>{get(id);const uploadId=key;uploads.set(uploadId,{recordingId:id,blob});return {uploadId,state:'ready' as const}},
 getBroadcastCoverUpload:async(id:string,uploadId:string)=>{if(uploads.get(uploadId)?.recordingId!==id)throw new CmsApiError(404,'cover_not_found','Not found');return {uploadId,state:'ready' as const}},
 getBroadcastCoverContent:async(id:string,uploadId?:string)=>{const coverId=uploadId??get(id).cover.coverId,value=coverId&&uploads.get(coverId);if(!value||value.recordingId!==id)throw new CmsApiError(404,'cover_not_found','Not found');return value.blob},
}
