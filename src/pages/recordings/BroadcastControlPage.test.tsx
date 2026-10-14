import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastControlPage} from './BroadcastControlPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./BroadcastSourceConnection',()=>({BroadcastSourceConnection:({onPrepared}:{onPrepared:()=>Promise<void>})=><button onClick={()=>void onPrepared()}>Test source preparation</button>}))
vi.mock('./LiveCoverSettingsEditor',()=>({LiveCoverSettingsEditor:()=>null}))
const view={recordingId:'r1',revision:3,phase:'preview',announced:true,scheduledAt:null,title:'Sunday worship',description:'Welcome',policy:{autoStart:false,autoEnd:true,autoPublish:true},cover:{revision:3,selection:{mode:'auto'},coverState:'waiting'},binding:{captureId:'a'.repeat(32),epoch:1,actorId:'staff'},boundaries:{startSequence:null,endSequenceExclusive:null,revision:1},health:{state:'healthy',lastConfirmedAt:null,lastPublishedAt:null,verifiedEndSeconds:0,queuedObjects:0,reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
let api:Record<string,ReturnType<typeof vi.fn>>
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');api={getBroadcast:vi.fn().mockResolvedValue(view),updateBroadcast:vi.fn(),startBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'start_pending',pendingCommand:{commandId:'cmd',kind:'start',requestedAt:new Date().toISOString(),status:'pending'}}}),endBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'end_pending'}})};vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
afterEach(()=>vi.useRealTimers())
function show(){const router=createMemoryRouter([{path:'/content/broadcasts/:recordingId',element:<LocaleProvider><BroadcastControlPage/></LocaleProvider>}],{initialEntries:['/content/broadcasts/r1']});return {...render(<RouterProvider router={router}/>),router}}
it('rendersPendingUntilMarkerAndMediaReady',async()=>{show();await screen.findByDisplayValue('Sunday worship');fireEvent.click(screen.getByRole('button',{name:'Start broadcast'}));expect(await screen.findByText('Preparing to go live…')).toBeInTheDocument();expect(screen.queryByText('Live')).not.toBeInTheDocument()})
it('explainsEndDoesNotStopOBS and pending is still live',async()=>{api.getBroadcast.mockResolvedValue({...view,phase:'live'});show();await screen.findByDisplayValue('Sunday worship');fireEvent.click(screen.getByRole('button',{name:'End broadcast'}));expect(api.endBroadcast).not.toHaveBeenCalled();expect(screen.getByRole('alertdialog')).toHaveTextContent('Other OBS outputs will continue.');fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'End broadcast'}));expect(await screen.findByText('Ending the broadcast…')).toBeInTheDocument();expect(screen.queryByText('Stop this capture in the OBS plugin to finish the recording.')).toBeNull()})
it('showsConflictWithoutOverwritingTitle even after a refresh',async()=>{api.updateBroadcast.mockRejectedValue(new CmsApiError(409,'broadcast_revision_conflict','Changed'));show();const field=await screen.findByLabelText('Title');fireEvent.change(field,{target:{value:'My unsaved title'}});fireEvent.click(screen.getByRole('button',{name:'Save changes'}));expect(await screen.findByRole('alert')).toHaveTextContent('changed');expect(field).toHaveValue('My unsaved title');expect(api.updateBroadcast).toHaveBeenCalledOnce()})
it('uses the same operation key and revision after a response loss',async()=>{api.updateBroadcast.mockRejectedValueOnce(new Error('Lost')).mockResolvedValue({broadcast:{...view,title:'Retry title',revision:4}});show();fireEvent.change(await screen.findByLabelText('Title'),{target:{value:'Retry title'}});fireEvent.click(screen.getByRole('button',{name:'Save changes'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Save changes'}));await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());expect(api.updateBroadcast.mock.calls[0][1]).toEqual(api.updateBroadcast.mock.calls[1][1])})

it('drops the previous recording state before another control room loads',async()=>{const {router}=show();await screen.findByDisplayValue('Sunday worship');api.getBroadcast.mockImplementation(()=>new Promise(()=>{}));await act(()=>router.navigate('/content/broadcasts/r2'));expect(screen.queryByDisplayValue('Sunday worship')).toBeNull();expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull()})

it('ignores an older poll response after a start receipt',async()=>{vi.useFakeTimers();await act(async()=>show());let finish!:(value:unknown)=>void;api.getBroadcast.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));await act(()=>vi.advanceTimersByTimeAsync(5000));api.startBroadcast.mockResolvedValue({broadcast:{...view,revision:4,phase:'start_pending'}});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Start broadcast'})));await act(async()=>finish(view));expect(screen.getByText('Preparing to go live…')).toBeInTheDocument()})

it.each(['cms:recordings:write','cms:recordings:publish'])('hides broadcast controls without both permissions (%s only)',async permission=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read',permission]}} as unknown as ReturnType<typeof useAuth>);
 show();await screen.findByDisplayValue('Sunday worship');
 expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Cancel broadcast'})).toBeNull();
});

it('keeps a live broadcast running when end confirmation is cancelled',async()=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'live'});show();await screen.findByDisplayValue('Sunday worship')
 fireEvent.click(screen.getByRole('button',{name:'End broadcast'}))
 fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Keep broadcasting'}))
 expect(api.endBroadcast).not.toHaveBeenCalled()
})
it('copies the stable member URL and offers a selectable fallback if denied',async()=>{
 const writeText=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'))
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByRole('link',{name:'Open watch page'})).toHaveAttribute('href','https://www.alive.org.tw/en/member-videos/r1')
 fireEvent.click(screen.getByRole('button',{name:'Copy link'}));await screen.findByText('Link copied')
 expect(writeText).toHaveBeenCalledWith('https://www.alive.org.tw/en/member-videos/r1')
 fireEvent.click(screen.getByRole('button',{name:'Copy link'}));expect(await screen.findByLabelText('Share',{selector:'input'})).toHaveValue('https://www.alive.org.tw/en/member-videos/r1')
})
it('separates the unpublished announcement from going live',async()=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'draft',announced:false,binding:null})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByRole('button',{name:'Publish announcement'})).toBeEnabled()
 expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull()
 expect(screen.queryByRole('link',{name:'Open watch page'})).toBeNull()
 expect(screen.getByText('Displayed to members. This time does not start or delay the broadcast.')).toBeInTheDocument()
})
it('hands archived broadcasts to recording management without loading stream preview',async()=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'archived',archive:{state:'published',reason:null}})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByRole('link',{name:'Manage recording'})).toHaveAttribute('href','/content/recordings/r1')
 expect(screen.queryByRole('button',{name:'Load preview'})).toBeNull()
 expect(screen.queryByRole('button',{name:'End broadcast'})).toBeNull()
})
it('keeps interruption and archive attention visible when diagnostics are collapsed',async()=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'live',health:{...view.health,state:'interrupted'},archive:{state:'failed',reason:'archive_failure'}})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByText('Stream interrupted')).toBeVisible()
 expect(screen.getByRole('alert')).toHaveTextContent('The recording needs attention')
 expect(screen.getByText('archive_failure')).not.toBeVisible()
})

it('updates the revision after saving a key without replacing unsaved metadata',async()=>{
 api.getBroadcast.mockResolvedValue({...view,binding:null})
 api.updateBroadcast.mockResolvedValue({broadcast:{...view,revision:5,title:'Unsaved title'}})
 show();fireEvent.change(await screen.findByLabelText('Title'),{target:{value:'Unsaved title'}})
 api.getBroadcast.mockResolvedValue({...view,binding:null,revision:4})
 fireEvent.click(screen.getByRole('button',{name:'Test source preparation'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Save changes'})).toBeEnabled())
 expect(screen.getByLabelText('Title')).toHaveValue('Unsaved title')
 fireEvent.click(screen.getByRole('button',{name:'Save changes'}));await waitFor(()=>expect(api.updateBroadcast).toHaveBeenCalledOnce())
 expect(api.updateBroadcast.mock.calls[0][1]).toMatchObject({expectedRevision:4,title:'Unsaved title'})
})
it.each([
 {scheduledAt:null,autoStart:true,action:'Enable auto-start'},
 {scheduledAt:'2026-12-01T01:00:00Z',autoStart:true,action:'Publish announcement'},
 {scheduledAt:null,autoStart:false,action:'Publish announcement'},
])('labels the existing announcement action for $scheduledAt / autoStart=$autoStart',async({scheduledAt,autoStart,action})=>{
 const draft={...view,phase:'draft',announced:false,binding:null,scheduledAt,policy:{...view.policy,autoStart}}
 api.getBroadcast.mockResolvedValue(draft)
 api.announceBroadcast=vi.fn().mockResolvedValue({broadcast:{...draft,announced:true,revision:4,phase:'scheduled'}})
 show();fireEvent.click(await screen.findByRole('button',{name:action}))
 await waitFor(()=>expect(api.announceBroadcast).toHaveBeenCalledOnce())
 expect(api.announceBroadcast.mock.calls[0][1]).toMatchObject({expectedRevision:3,operationKey:expect.any(String)})
 expect(api.startBroadcast).not.toHaveBeenCalled()
})

it.each(['archived','cancelled','failed','processing','end_pending'])('does not offer OBS preparation after broadcast ending (%s)',async phase=>{
 api.getBroadcast.mockResolvedValue({...view,phase});show();await screen.findByDisplayValue('Sunday worship');expect(screen.queryByRole('button',{name:'Test source preparation'})).toBeNull()
})

it('updates the original Console through finalization without asking to stop OBS',async()=>{
 vi.useFakeTimers()
 api.getBroadcast.mockResolvedValue({...view,phase:'end_pending'})
 await act(async()=>show())
 expect(screen.getByText('Ending the broadcast…')).toBeInTheDocument()
 for(const [state,message] of [['validating','Processing recording…'],['ready','Recording ready; awaiting publication.'],['published','Recording available']]){
  api.getBroadcast.mockResolvedValue({...view,revision:4,phase:state==='published'?'archived':'processing',archive:{state,reason:null}})
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  expect(screen.getAllByText(message).length).toBeGreaterThan(0)
  expect(screen.queryByText('Stop this capture in the OBS plugin to finish the recording.')).toBeNull()
 }
})
