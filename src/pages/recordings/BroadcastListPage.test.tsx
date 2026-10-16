import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {CmsApiError} from '../../lib/cms-api'
import {BroadcastListPage} from './BroadcastListPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const api={listBroadcasts:vi.fn(),getBroadcastCoverContent:vi.fn(),listRecordingCovers:vi.fn(),getRecordingCoverContent:vi.fn()}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');api.listRecordingCovers.mockResolvedValue({items:[],selectedCoverId:null});api.listBroadcasts.mockResolvedValue({items:[],nextCursor:null});vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
function show(){const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>},{path:'/content/studio/:mode',element:<p>Studio</p>}],{initialEntries:['/content/broadcasts']});render(<RouterProvider router={router}/>);return router}
it('lists archived live events with the same URL and sends reuse to the scheduled editor',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'old',title:'Last service',description:'Welcome',scheduledAt:null,phase:'archived'}],nextCursor:null})
 const router=show();expect(await screen.findByRole('link',{name:'Last service'})).toHaveAttribute('href','/content/broadcasts/old')
 fireEvent.click(screen.getByRole('button',{name:'Reuse details'}));await waitFor(()=>expect(router.state.location.pathname).toBe('/content/studio/scheduled'));expect(router.state.location.search).toBe('?reuse=old')
})
it('keeps the empty state hidden until loading finishes',async()=>{let resolve!:(value:unknown)=>void;api.listBroadcasts.mockImplementation(()=>new Promise(done=>{resolve=done}));show();expect(screen.getByRole('status')).toHaveTextContent('Loading');expect(screen.queryByText('No broadcasts yet.')).toBeNull();resolve({items:[],nextCursor:null});await screen.findByText('No broadcasts yet.')})
it('does not expose Create to read-only staff',async()=>{vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>);show();await screen.findByText('No broadcasts yet.');expect(screen.queryByRole('button',{name:'Create'})).toBeNull()})

it('keeps drafts and active streams out of the replay library',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'draft',title:'Unused direct',phase:'draft'},{recordingId:'active',title:'Active stream',phase:'live'},{recordingId:'replay',title:'Finished stream',phase:'archived'}],nextCursor:null})
 show();await screen.findByRole('link',{name:'Finished stream'});
 expect(screen.queryByText('Unused direct')).toBeNull();expect(screen.queryByText('Active stream')).toBeNull();
 expect(screen.queryByRole('button',{name:'More video options'})).toBeNull();
 expect(screen.getByRole('button',{name:'Settings'})).toBeInTheDocument();
})

it('skips a draft-only page instead of presenting an empty replay library',async()=>{
 api.listBroadcasts.mockResolvedValueOnce({items:[{recordingId:'draft',title:'Hidden draft',phase:'draft'}],nextCursor:'next'}).mockResolvedValueOnce({items:[{recordingId:'replay',title:'Older replay',phase:'archived'}],nextCursor:null})
 show();await screen.findByRole('link',{name:'Older replay'});expect(api.listBroadcasts).toHaveBeenLastCalledWith(expect.objectContaining({cursor:'next'}));
})

it('presents replay status and explicitly labels available dates without inventing recording dates',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'planned',title:'Planned service',scheduledAt:'2026-10-15T01:00:00Z',phase:'archived'},{recordingId:'direct',title:'Direct service',scheduledAt:null,phase:'processing'}],nextCursor:null})
 show();await screen.findByRole('link',{name:'Planned service'});expect(screen.getByText('Replay')).toBeInTheDocument();expect(screen.getByText('Processing')).toBeInTheDocument();expect(screen.getByText('Date unavailable')).toBeInTheDocument();expect(screen.getByText('Scheduled time')).toBeInTheDocument()
})
it('loads ready thumbnails through the authenticated cover API',async()=>{
 const create=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:replay');const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 api.getBroadcastCoverContent.mockResolvedValue(new Blob(['cover'],{type:'image/jpeg'}))
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'replay',title:'Covered replay',phase:'processing',cover:{coverState:'ready',revision:1}}],nextCursor:null})
 const router=show();await waitFor(()=>expect(document.querySelector('.studio-replay-thumbnail img')).toHaveAttribute('src','blob:replay'));expect(api.getBroadcastCoverContent).toHaveBeenCalledWith('replay',undefined,expect.any(AbortSignal))
 await router.navigate('/content/studio/direct');await waitFor(()=>expect(revoke).toHaveBeenCalledWith('blob:replay'));create.mockRestore();revoke.mockRestore()
})

it('recovers a replay thumbnail after a transient missing-cover response',async()=>{
 vi.useFakeTimers()
 const create=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:recovered');const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 try{
  api.getBroadcastCoverContent.mockReset().mockRejectedValueOnce(new CmsApiError(404,'broadcast_not_found','Pending')).mockResolvedValue(new Blob(['cover'],{type:'image/jpeg'}))
  api.listBroadcasts.mockResolvedValue({items:[{recordingId:'retry',title:'Retry replay',phase:'processing',cover:{coverState:'ready',revision:1}}],nextCursor:null})
  const router=show();await act(()=>vi.advanceTimersByTimeAsync(0))
  expect(document.querySelector('.studio-replay-thumbnail img')).toBeNull()
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  expect(document.querySelector('.studio-replay-thumbnail img')).toHaveAttribute('src','blob:recovered')
  expect(api.getBroadcastCoverContent).toHaveBeenCalledTimes(2)
  await act(()=>router.navigate('/content/studio/direct'))
  expect(revoke).toHaveBeenCalledWith('blob:recovered')
 }finally{vi.useRealTimers();create.mockRestore();revoke.mockRestore()}
})
