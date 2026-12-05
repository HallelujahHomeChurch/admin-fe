import type { CmsApi, RecordingSourceInput, RecordingSource, RecordingPackageStatus } from './cms-api'
import {CmsApiError,type AdminRecording,type LiveCoverSettings,type LiveCoverScope,type RecordingCoverUpload} from './cms-api'

const now=Date.now(), day=86400000
const records=new Map<string,AdminRecording>()
const sources=new Map<string,RecordingSource>()
const packages=new Map<string,RecordingPackageStatus>()
const keys=new Map<string,string>()
const covers=new Map<string,Awaited<ReturnType<CmsApi['listRecordingCovers']>>['items']>()
const coverBytes=new Map<string,Blob>()
const liveSettings=new Map<string,LiveCoverSettings>([['defaults',{revision:1,selection:{mode:'auto'},coverState:'waiting'}]])
const liveUploads=new Map<string,{scope:string;blob:Blob;state:RecordingCoverUpload['state'];key:string}>()
const liveReceipts=new Map<string,{payload:string;value:LiveCoverSettings}>()
const liveScope=(scope:LiveCoverScope)=>scope==='defaults'?'defaults':`${scope.recordingId}:${scope.captureId}`
function getLiveSettings(scope:LiveCoverScope){
 const id=liveScope(scope)
 if(!liveSettings.has(id)){
  if(scope!=='defaults')get(scope.recordingId)
  const defaults=liveSettings.get('defaults')!
  liveSettings.set(id,{...structuredClone(defaults),revision:1,inheritedRevision:defaults.revision})
 }
 return structuredClone(liveSettings.get(id)!)
}
function get(id:string) {const value=records.get(id);if(!value) throw new Error('Recording not found');return structuredClone(value)}
function update(id:string,version:number,patch:Partial<AdminRecording>) {const value=get(id);if(value.version!==version)throw new Error('Version conflict');const next={...value,...patch,version:version+1};records.set(id,next);return structuredClone(next)}
function create(title:string,key:string) {
  if(keys.has(key))return get(keys.get(key)!)
  if(!title.trim())throw new Error('Title required')
  const id=crypto.randomUUID()
  const value:AdminRecording={id,title,permanentRetention:false,uploadedAt:null,expiresAt:null,status:'draft',featured:false,hidden:false,version:1}
  records.set(id,value);keys.set(key,id);return structuredClone(value)
}
const sample=create('主日聚會','demo-seed')
records.set(sample.id,{...sample,status:'published',featured:true,primaryAssetVersionId:'demo-file',uploadedAt:new Date(now-day).toISOString(),expiresAt:new Date(now+29*day).toISOString()})
const samplePackage='c'.repeat(32)
records.set(sample.id,{...get(sample.id),primaryAssetVersionId:undefined,packageId:samplePackage,readyAt:new Date(now-day).toISOString()})
packages.set(samplePackage,{packageId:samplePackage,sessionId:samplePackage,recordingId:sample.id,state:'ready',sizeBytes:5_350_000_000,expiresAt:new Date(now+29*day).toISOString(),readyAt:new Date(now-day).toISOString(),confirmedObjects:[],nextCursor:''})

const liveSample=create('直播中的主日聚會','demo-live-seed')
records.set(liveSample.id,{...liveSample,capture:{captureId:'a'.repeat(32),liveEnabled:true,liveState:'live',autoPublish:'pending'}})
getLiveSettings({recordingId:liveSample.id,captureId:'a'.repeat(32)})

function getSource(id:string,sourceID:string) {
  const value=sources.get(sourceID)
  if(!value || value.recordingId!==id)throw new Error('Source not found')
  return {...structuredClone(value),confirmedBlocks:[],nextCursor:0}
}

export const mockRecordings={
  async createBroadcastRecording(title:string,key:string){const record=create(title,key);records.set(record.id,{...get(record.id),isBroadcast:true});return get(record.id)},
  async getLiveCoverSettings(scope:LiveCoverScope){return getLiveSettings(scope)},
  async setLiveCoverSettings(scope:LiveCoverScope,revision:number,selection:LiveCoverSettings['selection'],key:string){
    const target=liveScope(scope),payload=JSON.stringify({target,revision,selection}),previous=liveReceipts.get(key)
    if(previous){if(previous.payload!==payload)throw new CmsApiError(409,'conflict','Operation changed');return structuredClone(previous.value)}
    const value=getLiveSettings(scope)
    if(value.revision!==revision)throw new CmsApiError(412,'precondition_failed','Settings changed')
    if(selection.mode==='custom'){const upload=liveUploads.get(selection.uploadId);if(!upload||upload.scope!==target&&!(value.selection.mode==='custom'&&value.selection.uploadId===selection.uploadId)||upload.state!=='ready')throw new CmsApiError(409,'conflict','Thumbnail is not ready')}
    const result:LiveCoverSettings={revision:revision+1,selection,coverState:selection.mode==='custom'?'ready':'waiting',...(selection.mode==='custom'?{coverId:selection.uploadId}:{}),...(value.inheritedRevision?{inheritedRevision:value.inheritedRevision}:{})}
    liveSettings.set(target,result);liveReceipts.set(key,{payload,value:structuredClone(result)});return structuredClone(result)
  },
  async uploadLiveCover(scope:LiveCoverScope,blob:Blob,key:string):Promise<RecordingCoverUpload>{
    getLiveSettings(scope);const target=liveScope(scope)
    const previous=[...liveUploads].find(([,v])=>v.scope===target&&v.key===key)
    if(previous)return {uploadId:previous[0],state:previous[1].state}
    const uploadId=crypto.randomUUID().replaceAll('-','');liveUploads.set(uploadId,{scope:target,blob,state:'pending',key})
    window.setTimeout(()=>{const value=liveUploads.get(uploadId);if(value)value.state='ready'},1500)
    return {uploadId,state:'pending'}
  },
  async getLiveCoverUpload(scope:LiveCoverScope,uploadId:string):Promise<RecordingCoverUpload>{const value=liveUploads.get(uploadId),settings=getLiveSettings(scope);if(!value||value.scope!==liveScope(scope)&&!(settings.selection.mode==='custom'&&settings.selection.uploadId===uploadId))throw new CmsApiError(404,'not_found','Thumbnail unavailable');return {uploadId,state:value.state}},
  async getLiveCoverContent(scope:LiveCoverScope,uploadId?:string){const settings=getLiveSettings(scope),id=uploadId??settings.coverId,value=id?liveUploads.get(id):undefined;if(!value||value.state!=='ready'||value.scope!==liveScope(scope)&&!(settings.selection.mode==='custom'&&settings.selection.uploadId===id))throw new CmsApiError(404,'not_found','Thumbnail unavailable');return value.blob},
  async listRecordingCovers(id:string) {
    const record=get(id)
    if(record.readyAt&&!covers.has(id))covers.set(id,[1,2,3].map(n=>({id:`${record.packageId}-${n}`,uploadId:record.packageId!,kind:'auto',state:'ready'})))
    return {items:structuredClone(covers.get(id)??[]),selectedCoverId:record.selectedCoverId??covers.get(id)?.[0]?.id,recordingVersion:record.version}
  },
  async uploadRecordingCover(id:string,blob:Blob,key:string) {
    get(id)
    const items=covers.get(id)??[],previous=items.find(item=>item.operationKey===key)
    if(previous)return {uploadId:previous.uploadId,state:previous.state}
    const uploadId=crypto.randomUUID().replaceAll('-',''),coverId=`${uploadId}-0`
    items.unshift({id:coverId,uploadId,kind:'custom',state:'ready',operationKey:key})
    covers.set(id,items);coverBytes.set(coverId,blob)
    return {uploadId,state:'ready' as const}
  },
  async setRecordingCover(id:string,version:number,selection:Parameters<CmsApi['setRecordingCover']>[2]) {
    const item=covers.get(id)?.find(item=>selection.mode==='auto'?item.id===selection.candidateId:item.uploadId===selection.uploadId)
    if(!item||item.state!=='ready')throw new Error('Cover not ready')
    const recording=update(id,version,{selectedCoverId:item.id})
    return {recording,coverId:item.id,outcome:'selected' as const,receipt:{coverId:item.id,recordingVersion:recording.version}}
  },
  async getRecordingCoverContent(id:string,coverId:string) {
    get(id)
    if(covers.get(id)?.some(item=>item.id===coverId&&item.kind==='auto')&&!coverBytes.has(coverId)) {
      const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720
      const context=canvas.getContext('2d')!
      context.fillStyle=['#334155','#475569','#64748b'][Number(coverId.at(-1))-1];context.fillRect(0,0,1280,720)
      context.fillStyle='#fff';context.font='48px sans-serif';context.fillText(`HHC · Demo ${coverId.at(-1)}`,80,380)
      coverBytes.set(coverId,await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image unavailable')),'image/jpeg')))
    }
    const blob=covers.get(id)?.some(item=>item.id===coverId)?coverBytes.get(coverId):undefined
    if(!blob)throw new Error('Cover not found')
    return blob
  },
  async deleteRecording(id:string,version:number){const value=records.get(id);if(!value)throw new CmsApiError(404,'recording_not_found','Recording not found');if(value.version!==version)throw new CmsApiError(412,'version_conflict','Version changed');records.delete(id);if(value.sourceId)sources.delete(value.sourceId);if(value.packageId)packages.delete(value.packageId)},
  async listRecordings(){return [...records.values()].map(value=>structuredClone(value))},
  async closeRecordingLive(id:string){const value=get(id);if(!value.capture)throw new Error('Capture unavailable');value.capture.liveEnabled=false;records.set(id,value);return {capture:value.capture}},
  async cancelRecordingAutoPublish(id:string){const value=get(id);if(!value.capture)throw new Error('Capture unavailable');value.capture.autoPublish='cancelled';records.set(id,value);return {capture:value.capture}},
  async getRecording(id:string){return get(id)},
  async createRecording(title:string,key:string){return create(title,key)},
  async updateRecordingTitle(id:string,version:number,title:string,description?:string){if(!title.trim()||[...title.trim()].length>180||description!==undefined&&[...description].length>5000)throw new Error('Invalid recording details');return update(id,version,{title,...(description!==undefined?{description}:{})})},
  async setPermanentRetention(id: string, version: number, permanentRetention: boolean, days: number) {
    const value = get(id)
    if (value.version !== version) throw new CmsApiError(412, 'version_conflict', 'Version changed')
    if (value.permanentRetention === permanentRetention) return value
    const expiresAt = permanentRetention || !value.readyAt ? null : new Date(Date.now() + days * day).toISOString()
    return update(id, version, {permanentRetention, expiresAt})
  },
  async setRecordingExposure(id:string,version:number,featured:boolean,hidden:boolean){return update(id,version,{featured,hidden})},
  async publishRecording(id:string,version:number){const record=get(id);if(!record.uploadedAt||!record.packageId||packages.get(record.packageId)?.state!=='ready')throw new Error('Not ready');return update(id,version,{status:'published',hidden:false})},
  async unpublishRecording(id:string,version:number){return update(id,version,{status:'draft',hidden:false})},
  async createRecordingSource(id:string,input:RecordingSourceInput,key:string) {
    const previous=keys.get(key)
    if(previous)return getSource(id,previous)
    const record=get(id)
    if(record.sourceId||record.packageId)throw new Error('Recording already has media')
    const sourceId=crypto.randomUUID().replaceAll('-',''), accepted=new Date().toISOString()
    const source:RecordingSource={...input,sourceId,recordingId:id,blockCount:Math.ceil(input.sizeBytes/(16<<20)),state:'finalizing',createdAt:accepted,completedAt:accepted,expiresAt:new Date(Date.now()+day).toISOString(),retryUntil:new Date(Date.now()+7*day).toISOString()}
    sources.set(sourceId,source);keys.set(key,sourceId);records.set(id,{...record,sourceId})
    // Demo mode never sends selected media to an external upload service.
    setTimeout(()=>{
      if(!records.has(id))return
      const readyAt=new Date().toISOString(), expiresAt=new Date(Date.now()+30*day).toISOString(), packageId=crypto.randomUUID().replaceAll('-','')
      source.state='ready';source.packageId=packageId
      const current = get(id)
      records.set(id,{...current,packageId,readyAt,uploadedAt:readyAt,expiresAt:current.permanentRetention ? null : expiresAt})
      packages.set(packageId,{packageId,sessionId:packageId,recordingId:id,state:'ready',sizeBytes:input.sizeBytes,expiresAt,readyAt,mediaExpiresAt:expiresAt,confirmedObjects:[],nextCursor:''})
    },4000)
    return getSource(id,sourceId)
  },
  async getRecordingSource(id:string,sourceID:string,_options?:{cursor?:number;limit?:number;signal?:AbortSignal}) {return getSource(id,sourceID)},
  async signRecordingSource(_id:string,_sourceID:string,_numbers:number[],_signal?:AbortSignal):Promise<never> {throw new Error('Demo source is already accepted')},
  async completeRecordingSource(id:string,sourceID:string) {return getSource(id,sourceID)},
  async retryRecordingSource(id:string,sourceID:string) {return getSource(id,sourceID)},
  async getRecordingPackage(id:string,packageID:string,_signal?:AbortSignal) {const value=packages.get(packageID);if(!value||value.recordingId!==id)throw new Error('Package not found');return structuredClone(value)},
}
