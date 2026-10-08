import type { CmsApi, MemberRecording, RecordingSourceInput, RecordingSource, RecordingPackageStatus } from './cms-api'

const now=Date.now(), day=86400000
const records=new Map<string,MemberRecording>()
const sources=new Map<string,RecordingSource>()
const packages=new Map<string,RecordingPackageStatus>()
const keys=new Map<string,string>()
const covers=new Map<string,Awaited<ReturnType<CmsApi['listRecordingCovers']>>['items']>()
const coverBytes=new Map<string,Blob>()
function get(id:string) {const value=records.get(id);if(!value) throw new Error('Recording not found');return structuredClone(value)}
function update(id:string,version:number,patch:Partial<MemberRecording>) {const value=get(id);if(value.version!==version)throw new Error('Version conflict');const next={...value,...patch,version:version+1};records.set(id,next);return structuredClone(next)}
function create(title:string,key:string) {
  if(keys.has(key))return get(keys.get(key)!)
  if(!title.trim())throw new Error('Title required')
  const id=crypto.randomUUID()
  const value:MemberRecording={id,title,uploadedAt:null,expiresAt:null,status:'draft',featured:false,hidden:false,version:1}
  records.set(id,value);keys.set(key,id);return structuredClone(value)
}
const sample=create('主日聚會','demo-seed')
records.set(sample.id,{...sample,status:'published',featured:true,primaryAssetVersionId:'demo-file',uploadedAt:new Date(now-day).toISOString(),expiresAt:new Date(now+29*day).toISOString()})
const samplePackage='c'.repeat(32)
records.set(sample.id,{...get(sample.id),primaryAssetVersionId:undefined,packageId:samplePackage,readyAt:new Date(now-day).toISOString()})
packages.set(samplePackage,{packageId:samplePackage,sessionId:samplePackage,recordingId:sample.id,state:'ready',sizeBytes:5_350_000_000,expiresAt:new Date(now+29*day).toISOString(),readyAt:new Date(now-day).toISOString(),confirmedObjects:[],nextCursor:''})

function getSource(id:string,sourceID:string) {
  const value=sources.get(sourceID)
  if(!value || value.recordingId!==id)throw new Error('Source not found')
  return {...structuredClone(value),confirmedBlocks:[],nextCursor:0}
}

export const mockRecordings={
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
  async deleteRecording(id:string,version:number){const value=get(id);if(value.version!==version)throw new Error('Version changed');records.delete(id);if(value.sourceId)sources.delete(value.sourceId);if(value.packageId)packages.delete(value.packageId)},
  async listRecordings(){return [...records.values()].map(value=>structuredClone(value))},
  async closeRecordingLive(){throw new Error('OBS captures are not simulated in demo mode')} ,
  async cancelRecordingAutoPublish(){throw new Error('OBS captures are not simulated in demo mode')} ,
  async getRecording(id:string){return get(id)},
  async createRecording(title:string,key:string){return create(title,key)},
  async updateRecordingTitle(id:string,version:number,title:string,description?:string){if(!title.trim()||[...title.trim()].length>180||description!==undefined&&[...description].length>5000)throw new Error('Invalid recording details');return update(id,version,{title,...(description!==undefined?{description}:{})})},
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
      records.set(id,{...get(id),packageId,readyAt,uploadedAt:readyAt,expiresAt})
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
