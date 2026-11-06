import {act,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastControlPage} from './BroadcastControlPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const view={recordingId:'r1',revision:1,phase:'live',announced:true,scheduledAt:null,title:'Sunday worship',description:'',policy:{autoStart:false,autoEnd:true,autoPublish:true},cover:{revision:1,selection:{mode:'auto'},coverState:'waiting'},binding:{captureId:'a'.repeat(32),epoch:1,actorId:'staff'},boundaries:{startSequence:0,endSequenceExclusive:null,revision:1},health:{state:'healthy',lastConfirmedAt:null,lastPublishedAt:null,verifiedEndSeconds:0,queuedObjects:0,reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.useFakeTimers();vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:auto');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})})
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks()})
it('shows the automatic image on the original control room when cover polling wins the parent polling race',async()=>{
 const ready={...view,cover:{...view.cover,coverState:'ready',coverId:'auto-frame'}}
 const api={getRecording:vi.fn().mockResolvedValue({id:'r1',publicId:'Ab_012-xyzQ'}),getStudioBroadcast:vi.fn(async()=>({broadcast:await api.getBroadcast(),mode:'legacy',sourceId:null})),getBroadcastSource:vi.fn().mockResolvedValue({configured:true,canRotate:false,inputBusy:true,revision:1,suffix:'ABcd',targetRecordingId:'r1'}),getBroadcastStreamKey:vi.fn().mockResolvedValue({configured:false,canRotate:false,revision:1,suffix:null}),getBroadcast:vi.fn().mockResolvedValue(view),getBroadcastCoverContent:vi.fn().mockImplementation((_id,uploadId)=>uploadId?Promise.reject(new Error('Auto frame is not an upload')):Promise.resolve(new Blob(['jpeg'],{type:'image/jpeg'})))}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 const router=createMemoryRouter([{path:'/content/broadcasts/:recordingId',element:<LocaleProvider><BroadcastControlPage/></LocaleProvider>}],{initialEntries:['/content/broadcasts/r1']})
 const page=render(<RouterProvider router={router}/>);await act(async()=>{})
 expect(screen.queryByRole('img',{name:'Current thumbnail'})).toBeNull()
 // The room remains on its waiting snapshot while the editor receives ready.
 api.getBroadcast.mockResolvedValueOnce(view).mockResolvedValue(ready)
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(api.getBroadcastCoverContent).toHaveBeenCalledWith('r1',undefined,expect.any(AbortSignal))
 expect(screen.getByRole('img',{name:'Current thumbnail'})).toHaveAttribute('src','blob:auto')
 page.unmount();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:auto')
})
