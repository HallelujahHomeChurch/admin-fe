import {expect,it} from 'vitest'
import {MockCmsApi} from './mock-cms-api'
it('keeps active broadcast drafts out of both recording libraries and retains completed origin',async()=>{
 const api=new MockCmsApi(),created=await api.createBroadcast({title:'Broadcast fixture',description:'',scheduledAt:null,policy:{autoStart:false,autoEnd:true,autoPublish:true},operationKey:crypto.randomUUID()})
 const id=created.broadcast.recordingId
 expect((await api.listRecordings(undefined,'upload')).some(record=>record.id===id)).toBe(false)
 expect((await api.listRecordings(undefined,'live')).some(record=>record.id===id)).toBe(false)
 await api.emergencyCloseBroadcast(id,{expectedRevision:created.broadcast.revision,operationKey:crypto.randomUUID(),reason:'Fixture completion'})
 expect((await api.listRecordings(undefined,'live')).find(record=>record.id===id)).toMatchObject({isBroadcast:true,status:'draft'})
 const record=await api.getRecording(id)
 expect(record).toMatchObject({isBroadcast:true})
 expect(await api.updateRecordingTitle(id,record.version,'Updated broadcast','Details')).toMatchObject({isBroadcast:true})
})
