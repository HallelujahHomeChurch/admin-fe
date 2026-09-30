import type { MemberRecording, RecordingFile, RecordingUploadSession } from './cms-api'

const now=Date.now(), day=86400000
const records=new Map<string,MemberRecording>()
const files=new Map<string,RecordingFile[]>()
const sessions=new Map<string,RecordingUploadSession>()
const keys=new Map<string,string>()
function get(id:string) {const value=records.get(id);if(!value) throw new Error('Recording not found');return structuredClone(value)}
function update(id:string,version:number,patch:Partial<MemberRecording>) {const value=get(id);if(value.version!==version)throw new Error('Version conflict');const next={...value,...patch,version:version+1};records.set(id,next);return structuredClone(next)}
function create(title:string,key:string) {
  if(keys.has(key))return get(keys.get(key)!)
  if(!title.trim())throw new Error('Title required')
  const id=crypto.randomUUID()
  const value:MemberRecording={id,title,uploadedAt:null,expiresAt:null,status:'draft',featured:false,hidden:false,version:1}
  records.set(id,value);files.set(id,[]);keys.set(key,id);return structuredClone(value)
}
const sample=create('主日聚會','demo-seed')
records.set(sample.id,{...sample,status:'published',featured:true,primaryAssetVersionId:'demo-file',uploadedAt:new Date(now-day).toISOString(),expiresAt:new Date(now+29*day).toISOString()})
files.set(sample.id,[{assetVersionId:'demo-file',fileName:'主日聚會-720p.mp4',status:'ready',sizeBytes:1830000000,durationSeconds:9000}])

export const mockRecordings={
  async listRecordings(){return [...records.values()].map(value=>structuredClone(value))},
  async getRecording(id:string){return get(id)},
  async listRecordingFiles(id:string){return structuredClone(files.get(id)??[])},
  async createRecording(title:string,key:string){return create(title,key)},
  async updateRecordingTitle(id:string,version:number,title:string){if(!title.trim())throw new Error('Title required');return update(id,version,{title})},
  async setRecordingExposure(id:string,version:number,featured:boolean,hidden:boolean){return update(id,version,{featured,hidden})},
  async publishRecording(id:string,version:number){const record=get(id);if(!record.uploadedAt||!files.get(id)?.some(file=>file.assetVersionId===record.primaryAssetVersionId&&file.status==='ready'))throw new Error('Not ready');return update(id,version,{status:'published',hidden:false})},
  async unpublishRecording(id:string,version:number){return update(id,version,{status:'draft',hidden:false})},
  async createRecordingUpload(id:string,fileName:string,sizeBytes:number,_checksum:string,key:string):Promise<RecordingUploadSession>{
    if(keys.has(key))return structuredClone(sessions.get(keys.get(key)!)!)
    if(get(id).primaryAssetVersionId)throw new Error('Recording already has a file')
    const sessionID=crypto.randomUUID(),assetVersionId=crypto.randomUUID().replaceAll('-','')
    const value:RecordingUploadSession={id:sessionID,recordingId:id,assetVersionId,fileName,sizeBytes,status:'created',expiresAt:new Date(Date.now()+day).toISOString(),uploadedAt:null}
    sessions.set(sessionID,value);keys.set(key,sessionID);files.set(id,[...(files.get(id)??[]),{assetVersionId,fileName,sizeBytes,status:'created',durationSeconds:0}])
    const record=get(id);if(!record.primaryAssetVersionId)records.set(id,{...record,primaryAssetVersionId:assetVersionId})
    return structuredClone(value)
  },
  async getRecordingUpload(_id:string,sessionID:string){const value=sessions.get(sessionID);if(!value)throw new Error('Upload not found');return structuredClone(value)},
  async signRecordingPart(_id:string,_sessionID:string,_number:number){await new Promise(resolve=>setTimeout(resolve,500));return {url:'data:text/plain,local-demo-upload',method:'PUT' as const,headers:{}}},
  async listRecordingUploadedParts(_id:string,_sessionID:string){return [] as number[]},
  async completeRecordingUpload(id:string,sessionID:string){
    const session=sessions.get(sessionID);if(!session||session.recordingId!==id)throw new Error('Upload not found')
    if(session.uploadedAt)return structuredClone(session)
    session.status='validating';session.uploadedAt=new Date().toISOString()
    const record=get(id);records.set(id,{...record,uploadedAt:session.uploadedAt,expiresAt:new Date(new Date(session.uploadedAt).getTime()+30*day).toISOString()})
    const file=files.get(id)?.find(value=>value.assetVersionId===session.assetVersionId);if(file)file.status='validating'
    setTimeout(()=>{session.status='ready';if(file){file.status='ready';file.durationSeconds=9000}},4000)
    return structuredClone(session)
  },
}
