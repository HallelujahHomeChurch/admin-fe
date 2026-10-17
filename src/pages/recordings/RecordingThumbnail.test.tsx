import {Blob as NodeBlob} from 'node:buffer'
import {IDBFactory} from 'fake-indexeddb'
import {cleanup,render,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {PrivateCoverCache} from '../../lib/private-cover-cache'
import {PrivateCoverProvider} from '../../lib/use-private-cover'
import {RecordingThumbnail} from './RecordingThumbnail'
import type {AdminRecording} from '../../lib/cms-api'
const {api}=vi.hoisted(()=>({api:{getRecordingCoverContent:vi.fn()}}))
vi.mock('../../auth/auth-context',()=>({useAuth:()=>({cmsApi:api})}))
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})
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
