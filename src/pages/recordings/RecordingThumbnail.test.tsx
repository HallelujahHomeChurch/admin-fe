import {Blob as NodeBlob} from 'node:buffer'
import {IDBFactory} from 'fake-indexeddb'
import {act,cleanup,render,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {PrivateCoverCache} from '../../lib/private-cover-cache'
import {PrivateCoverProvider} from '../../lib/use-private-cover'
import {RecordingThumbnail} from './RecordingThumbnail'
import {CmsApiError,type AdminRecording} from '../../lib/cms-api'
const draft:AdminRecording={id:'draft',title:'Draft',version:1,uploadedAt:null,expiresAt:null,featured:false,hidden:false,status:'draft'}
const {api}=vi.hoisted(()=>({api:{getRecordingCoverContent:vi.fn(),listRecordingCovers:vi.fn(),getBroadcastCoverContent:vi.fn()}}))
vi.mock('../../auth/auth-context',()=>({useAuth:()=>({cmsApi:api})}))
afterEach(()=>{cleanup();vi.useRealTimers();vi.clearAllMocks();vi.restoreAllMocks();vi.unstubAllGlobals()})
it('reuses the same selected cover after unrelated recording metadata changes',async()=>{
 vi.stubGlobal('indexedDB',new IDBFactory())
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:cover')
 vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 api.getRecordingCoverContent.mockResolvedValue(new NodeBlob(['jpeg'],{type:'image/jpeg'}))
 const cache=new PrivateCoverCache(),record={id:'r1',version:1,selectedCoverId:'cover1',readyAt:new Date().toISOString(),expiresAt:new Date(Date.now()+60_000).toISOString()} as AdminRecording
 const view=render(<PrivateCoverProvider accountId="staff" cache={cache}><RecordingThumbnail record={record}/></PrivateCoverProvider>)
 await waitFor(()=>expect(document.querySelector('img')).toHaveAttribute('src','blob:cover'))
 view.unmount()
 render(<PrivateCoverProvider accountId="staff" cache={cache}><RecordingThumbnail record={{...record,version:2}}/></PrivateCoverProvider>)
 await waitFor(()=>expect(document.querySelector('img')).toHaveAttribute('src','blob:cover'))
 expect(api.getRecordingCoverContent).toHaveBeenCalledOnce()
})

it('waits for recording readiness before listing covers, then loads the ready cover',async()=>{
 vi.useFakeTimers()
 api.listRecordingCovers.mockRejectedValue(new CmsApiError(409,'recording_conflict','Recording not ready'))
 const record:AdminRecording={...draft,id:'processing',readyAt:undefined,isBroadcast:false}
 const view=render(<RecordingThumbnail record={record}/>)
 await act(async()=>{await vi.advanceTimersByTimeAsync(60_000)})
 expect(api.listRecordingCovers).not.toHaveBeenCalled()
 api.listRecordingCovers.mockResolvedValue({selectedCoverId:'cover1',items:[{id:'cover1',state:'ready'}]})
 api.getRecordingCoverContent.mockResolvedValue(new NodeBlob(['jpeg'],{type:'image/jpeg'}))
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:ready')
 vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 await act(async()=>view.rerender(<RecordingThumbnail record={{...record,version:2,readyAt:new Date().toISOString()}}/>))
 expect(api.listRecordingCovers).toHaveBeenCalledOnce()
 expect(document.querySelector('img')).toHaveAttribute('src','blob:ready')
 vi.useRealTimers()
})
it('still loads a broadcast live thumbnail before recording readiness',async()=>{
 api.getBroadcastCoverContent.mockResolvedValue(new NodeBlob(['jpeg'],{type:'image/jpeg'}))
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:live')
 vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 render(<RecordingThumbnail record={{...draft,id:'live',readyAt:undefined,isBroadcast:true}}/>)
 await waitFor(()=>expect(document.querySelector('img')).toHaveAttribute('src','blob:live'))
 expect(api.getBroadcastCoverContent).toHaveBeenCalledOnce()
})
