import {render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import type {BroadcastView} from '@hallelujahhomechurch/hhc-web-client'
import {CmsApiError} from '../../lib/cms-api'
import {BroadcastCoverPreview} from './BroadcastCoverPreview'
afterEach(()=>vi.restoreAllMocks())
const archived={recordingId:'recording',revision:3,phase:'archived',cover:{revision:2,coverState:'failed',coverId:null,selection:{mode:'auto'}}} as unknown as BroadcastView
it('uses the selected VOD thumbnail when the old live snapshot has no image',async()=>{
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:vod');const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 const api={getBroadcastCoverContent:vi.fn(),listRecordingCovers:vi.fn().mockResolvedValue({selectedCoverId:'selected',items:[{id:'other',state:'ready'},{id:'selected',state:'ready'}]}),getRecordingCoverContent:vi.fn().mockResolvedValue(new Blob(['jpeg'],{type:'image/jpeg'}))}
 const {unmount}=render(<BroadcastCoverPreview api={api} broadcast={archived} label="Replay cover"/>);
 expect(await screen.findByRole('img',{name:'Replay cover'})).toHaveAttribute('src','blob:vod');expect(api.getRecordingCoverContent).toHaveBeenCalledWith('recording','selected',expect.any(AbortSignal));expect(api.getBroadcastCoverContent).not.toHaveBeenCalled();unmount();expect(revoke).toHaveBeenCalledWith('blob:vod')
})
it('does not substitute an unselected thumbnail or bypass a forbidden VOD read',async()=>{
 const api={getBroadcastCoverContent:vi.fn(),listRecordingCovers:vi.fn().mockRejectedValue(new CmsApiError(403,'forbidden','Forbidden')),getRecordingCoverContent:vi.fn()}
 render(<BroadcastCoverPreview api={api} broadcast={archived} label="Replay cover"/>);await waitFor(()=>expect(api.listRecordingCovers).toHaveBeenCalledOnce());expect(screen.queryByRole('img')).toBeNull();expect(api.getRecordingCoverContent).not.toHaveBeenCalled();expect(api.getBroadcastCoverContent).not.toHaveBeenCalled()
})
it('keeps active streams on the live thumbnail endpoint',async()=>{
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:live');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 const api={getBroadcastCoverContent:vi.fn().mockResolvedValue(new Blob(['jpeg'],{type:'image/jpeg'})),listRecordingCovers:vi.fn(),getRecordingCoverContent:vi.fn()}
 render(<BroadcastCoverPreview api={api} broadcast={{...archived,phase:'live',cover:{...archived.cover,coverState:'ready'}}} label="Live cover"/>);await screen.findByRole('img',{name:'Live cover'});expect(api.getBroadcastCoverContent).toHaveBeenCalled();expect(api.listRecordingCovers).not.toHaveBeenCalled()
})
