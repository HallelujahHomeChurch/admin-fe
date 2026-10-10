import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastControlPage} from './BroadcastControlPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./LiveCoverSettingsEditor',()=>({LiveCoverSettingsEditor:()=>null}))
const view={recordingId:'r1',revision:3,phase:'preview',announced:true,scheduledAt:null,title:'Sunday worship',description:'Welcome',policy:{autoStart:false,autoEnd:true,autoPublish:true},cover:{revision:3,selection:{mode:'auto'},coverState:'waiting'},binding:{captureId:'a'.repeat(32),epoch:1,actorId:'staff'},boundaries:{startSequence:null,endSequenceExclusive:null,revision:1},health:{state:'healthy',lastConfirmedAt:null,lastPublishedAt:null,verifiedEndSeconds:0,queuedObjects:0,reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
let api:Record<string,ReturnType<typeof vi.fn>>
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');api={getBroadcast:vi.fn().mockResolvedValue(view),updateBroadcast:vi.fn(),startBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'start_pending',pendingCommand:{commandId:'cmd',kind:'start',requestedAt:new Date().toISOString(),status:'pending'}}}),endBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'end_pending'}})};vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
afterEach(()=>vi.useRealTimers())
function show(){const router=createMemoryRouter([{path:'/content/broadcasts/:recordingId',element:<LocaleProvider><BroadcastControlPage/></LocaleProvider>}],{initialEntries:['/content/broadcasts/r1']});return {...render(<RouterProvider router={router}/>),router}}
it('rendersPendingUntilMarkerAndMediaReady',async()=>{show();await screen.findByDisplayValue('Sunday worship');fireEvent.click(screen.getByRole('button',{name:'Start broadcast'}));expect(await screen.findByText('Waiting for the segment marker and verified media.')).toBeInTheDocument();expect(screen.queryByText('Live')).not.toBeInTheDocument()})
it('explainsEndDoesNotStopOBS and pending is still live',async()=>{api.getBroadcast.mockResolvedValue({...view,phase:'live'});show();await screen.findByDisplayValue('Sunday worship');fireEvent.click(screen.getByRole('button',{name:'End broadcast'}));expect(await screen.findByText('Ending; members can still watch until the boundary is confirmed.')).toBeInTheDocument();expect(screen.getByText('OBS is still sending. Stop recording in OBS to complete the recording.')).toBeInTheDocument()})
it('showsConflictWithoutOverwritingTitle even after a refresh',async()=>{api.updateBroadcast.mockRejectedValue(new CmsApiError(409,'broadcast_revision_conflict','Changed'));show();const field=await screen.findByLabelText('Title');fireEvent.change(field,{target:{value:'My unsaved title'}});fireEvent.click(screen.getByRole('button',{name:'Save changes'}));expect(await screen.findByRole('alert')).toHaveTextContent('changed');expect(field).toHaveValue('My unsaved title');expect(api.updateBroadcast).toHaveBeenCalledOnce()})
it('uses the same operation key and revision after a response loss',async()=>{api.updateBroadcast.mockRejectedValueOnce(new Error('Lost')).mockResolvedValue({broadcast:{...view,title:'Retry title',revision:4}});show();fireEvent.change(await screen.findByLabelText('Title'),{target:{value:'Retry title'}});fireEvent.click(screen.getByRole('button',{name:'Save changes'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Save changes'}));await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());expect(api.updateBroadcast.mock.calls[0][1]).toEqual(api.updateBroadcast.mock.calls[1][1])})

it('drops the previous recording state before another control room loads',async()=>{const {router}=show();await screen.findByDisplayValue('Sunday worship');api.getBroadcast.mockImplementation(()=>new Promise(()=>{}));await act(()=>router.navigate('/content/broadcasts/r2'));expect(screen.queryByDisplayValue('Sunday worship')).toBeNull();expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull()})

it('ignores an older poll response after a start receipt',async()=>{vi.useFakeTimers();await act(async()=>show());let finish!:(value:unknown)=>void;api.getBroadcast.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));await act(()=>vi.advanceTimersByTimeAsync(5000));api.startBroadcast.mockResolvedValue({broadcast:{...view,revision:4,phase:'start_pending'}});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Start broadcast'})));await act(async()=>finish(view));expect(screen.getByText('Waiting for the segment marker and verified media.')).toBeInTheDocument()})

it.each(['cms:recordings:write','cms:recordings:publish'])('hides broadcast controls without both permissions (%s only)',async permission=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read',permission]}} as unknown as ReturnType<typeof useAuth>);
 show();await screen.findByDisplayValue('Sunday worship');
 expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Cancel broadcast'})).toBeNull();
});
