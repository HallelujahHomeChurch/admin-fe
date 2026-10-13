import {webcrypto} from 'node:crypto'
import {afterEach,expect,it,vi} from 'vitest'
import {mockBroadcasts} from './mock-broadcasts'
afterEach(()=>vi.unstubAllGlobals())
it('keeps only key metadata and rejects replay after replacement in demo mode',async()=>{
 vi.stubGlobal('crypto',webcrypto)
 const created=await mockBroadcasts.createBroadcast({operationKey:crypto.randomUUID(),title:'Demo key test',description:'',scheduledAt:null,policy:{autoStart:false,autoEnd:true,autoPublish:false}})
 const id=created.broadcast.recordingId
 expect(await mockBroadcasts.getBroadcastStreamKey(id)).toEqual({configured:false,canRotate:true,revision:1,suffix:null})
 const first={operationKey:crypto.randomUUID(),expectedRevision:1,streamKey:`hhc_live_${id}_${'A'.repeat(43)}`}
 const result=await mockBroadcasts.setBroadcastStreamKey(id,first)
 expect(result).toEqual({configured:true,canRotate:true,revision:2,suffix:'AAAA'})
 expect(await mockBroadcasts.setBroadcastStreamKey(id,first)).toEqual(result)
 await mockBroadcasts.setBroadcastStreamKey(id,{operationKey:crypto.randomUUID(),expectedRevision:2,streamKey:`hhc_live_${id}_${'B'.repeat(42)}A`})
 await expect(mockBroadcasts.setBroadcastStreamKey(id,first)).rejects.toMatchObject({code:'broadcast_operation_conflict'})
 expect(await mockBroadcasts.getBroadcastStreamKey(id)).toEqual({configured:true,canRotate:true,revision:3,suffix:'BBBA'})
})
