import type { MemberRecording, RecordingSourceInput, RecordingSource, RecordingPackageStatus } from './cms-api'

const now=Date.now(), day=86400000
const records=new Map<string,MemberRecording>()
const sources=new Map<string,RecordingSource>()
const packages=new Map<string,RecordingPackageStatus>()
const keys=new Map<string,string>()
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
  async deleteRecording(id:string,version:number){const value=get(id);if(value.version!==version)throw new Error('Version changed');records.delete(id);if(value.sourceId)sources.delete(value.sourceId);if(value.packageId)packages.delete(value.packageId)},
  async listRecordings(){return [...records.values()].map(value=>structuredClone(value))},
  async getRecording(id:string){return get(id)},
  async createRecording(title:string,key:string){return create(title,key)},
  async updateRecordingTitle(id:string,version:number,title:string){if(!title.trim())throw new Error('Title required');return update(id,version,{title})},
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
