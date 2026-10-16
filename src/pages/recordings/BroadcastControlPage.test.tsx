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
vi.mock('./BroadcastCoverPreview',()=>({BroadcastCoverPreview:()=>null}))
vi.mock('./LiveCoverSettingsEditor',()=>({LiveCoverSettingsEditor:()=>null,LiveCoverPreview:()=>null}))
const view={recordingId:'r1',revision:3,phase:'preview',announced:true,scheduledAt:null,title:'Sunday worship',description:'Welcome',policy:{autoStart:false,autoEnd:true,autoPublish:true},cover:{revision:3,selection:{mode:'auto'},coverState:'waiting'},binding:{captureId:'a'.repeat(32),epoch:1,actorId:'staff'},boundaries:{startSequence:null,endSequenceExclusive:null,revision:1},health:{state:'healthy',lastConfirmedAt:null,lastPublishedAt:null,verifiedEndSeconds:0,queuedObjects:0,reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
let api:Record<string,ReturnType<typeof vi.fn>>
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');api={listStudioSources:vi.fn().mockResolvedValue([]),getBroadcast:vi.fn().mockResolvedValue(view),updateBroadcast:vi.fn(),startBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'start_pending',pendingCommand:{commandId:'cmd',kind:'start',requestedAt:new Date().toISOString(),status:'pending'}}}),endBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'end_pending'}})};api.getStudioBroadcast=vi.fn(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'legacy',sourceId:null}));vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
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

it('blocks a dirty form when another Console changes metadata, but keeps the draft',async()=>{
 vi.useFakeTimers();await act(async()=>show())
 fireEvent.change(screen.getByLabelText('Description'),{target:{value:'My local description'}})
 api.getBroadcast.mockResolvedValue({...view,revision:4,title:'Another operator title'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByRole('alert')).toHaveTextContent('changed')
 expect(screen.getByLabelText('Title')).toHaveValue('Sunday worship')
 expect(screen.getByLabelText('Description')).toHaveValue('My local description')
 expect(screen.getByRole('button',{name:'Save changes'})).toBeDisabled()
 expect(api.updateBroadcast).not.toHaveBeenCalled()
})
it('accepts status-only revisions while metadata is dirty',async()=>{
 vi.useFakeTimers();await act(async()=>show())
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Local title'}})
 api.getBroadcast.mockResolvedValue({...view,revision:4,health:{...view.health,state:'recovering'}})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 api.updateBroadcast.mockResolvedValue({broadcast:{...view,revision:5,title:'Local title'}})
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 expect(api.updateBroadcast.mock.calls[0][1]).toMatchObject({expectedRevision:4,title:'Local title'})
 expect(screen.queryByRole('alert')).toBeNull()
})
it('clears a recovered poll error without losing a dirty form or a write retry',async()=>{
 vi.useFakeTimers();vi.spyOn(Math,'random').mockReturnValue(.5)
 await act(async()=>show())
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Retry title'}})
 api.updateBroadcast.mockRejectedValueOnce(new Error('Lost')).mockResolvedValue({broadcast:{...view,revision:4,title:'Retry title'}})
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 api.getBroadcast.mockRejectedValueOnce(new Error('Offline'))
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByText('Could not update the broadcast status. Retrying automatically.')).toBeInTheDocument()
 await act(()=>vi.advanceTimersByTimeAsync(10000))
 expect(screen.queryByText('Could not update the broadcast status. Retrying automatically.')).toBeNull()
 expect(screen.getByRole('alert')).toHaveTextContent('action did not finish')
 expect(screen.getByLabelText('Title')).toHaveValue('Retry title')
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 expect(api.updateBroadcast.mock.calls[1][1]).toEqual(api.updateBroadcast.mock.calls[0][1])
 vi.mocked(Math.random).mockRestore()
})
it('does not offer cancellation while an input is bound',async()=>{
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.queryByRole('button',{name:'Cancel broadcast'})).toBeNull()
 expect(screen.getByText('Stop the HHC stream output to cancel this private preview. Other OBS outputs can continue.')).toBeInTheDocument()
})
it('still offers cancellation for an unbound draft',async()=>{
 api.getBroadcast.mockResolvedValue({...view,binding:null,phase:'draft',announced:false})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByRole('button',{name:'Cancel broadcast'})).toBeEnabled()
})
it.each([
 ['auto_publish_disabled','Automatic publication is off. Publish the recording from recording management.'],
 ['auto_publish_cancelled','Automatic publication was cancelled. Review the recording before publishing.'],
 ['auto_publish_blocked','Automatic publication was blocked. Review permissions and the recording in recording management.'],
 ['auto_publish_retrying','Automatic publication is being retried. No action is required.'],
])('explains %s without a generic archive failure',async(reason,message)=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'processing',archive:{state:'ready',reason}})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByText(message)).toBeVisible()
 expect(screen.queryByText('The recording needs attention. Open technical details for the reason.')).toBeNull()
 expect(screen.getByRole('link',{name:'Manage recording'})).toBeInTheDocument()
})

it('keeps retrying an immutable save receipt after polling observes its accepted result',async()=>{
 vi.useFakeTimers();await act(async()=>show())
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Accepted title'}})
 const accepted={...view,title:'Accepted title',revision:4}
 api.updateBroadcast.mockRejectedValueOnce(new Error('Lost response')).mockResolvedValue({broadcast:accepted})
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 api.getBroadcast.mockResolvedValue(accepted)
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByRole('alert')).toHaveTextContent('action did not finish')
 expect(screen.getByRole('button',{name:'Save changes'})).toBeEnabled()
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 expect(api.updateBroadcast.mock.calls[1][1]).toEqual(api.updateBroadcast.mock.calls[0][1])
})

it('accepts its own schedule save with canonical server timestamps',async()=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'draft',announced:false,binding:null})
 show();await screen.findByLabelText('Scheduled time')
 fireEvent.change(screen.getByLabelText('Scheduled time'),{target:{value:'2026-12-01T09:00'}})
 api.updateBroadcast.mockImplementation(async(_id,input)=>({broadcast:{...view,phase:'draft',announced:false,binding:null,revision:4,scheduledAt:input.scheduledAt.replace('.000Z','Z')}}))
 fireEvent.click(screen.getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(api.updateBroadcast).toHaveBeenCalledOnce())
 await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull())
 expect(screen.getByLabelText('Title')).toBeEnabled()
})

it('shows Studio details as an information card and edits in a dialog without policy toggles',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'archived'},mode:'direct',sourceId:'s1'})
 show();await screen.findByRole('button',{name:'Edit'})
 expect(screen.queryByLabelText('Title')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Edit'}));expect(screen.getByRole('dialog')).toBeInTheDocument();expect(screen.getByLabelText('Title')).toBeEnabled()
})
it('edits Studio metadata inside a modal and saves without adding a public policy',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'processing',binding:null},mode:'direct',sourceId:'s1'})
 api.updateBroadcast.mockResolvedValue({broadcast:{...view,phase:'processing',binding:null,title:'Updated',revision:4}})
 show();fireEvent.click(await screen.findByRole('button',{name:'Edit'}))
 const dialog=screen.getByRole('dialog');expect(within(dialog).queryByRole('checkbox')).toBeNull()
 fireEvent.change(within(dialog).getByLabelText('Title'),{target:{value:'Updated'}})
 fireEvent.click(within(dialog).getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(api.updateBroadcast).toHaveBeenCalledOnce())
 expect(api.updateBroadcast.mock.calls[0][1]).not.toHaveProperty('policy')
})
it('keeps standalone scheduled control rooms on the same mode tabs with a visible return',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'archived'},mode:'scheduled',sourceId:'s1',durationSeconds:270.27,signalHistory:[{phase:'live',signal:'interrupted',observedAt:'2026-10-15T10:00:00Z'}]})
 show();await screen.findByRole('button',{name:'Edit'})
 expect(screen.getByRole('link',{name:'Back to videos'})).toHaveAttribute('href','/content/broadcasts')
 expect(screen.getByRole('tab',{name:'Scheduled'})).toHaveAttribute('aria-selected','true')
 expect(screen.getByText('Replay duration：00:04:30')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('tab',{name:'Stream health'}));expect(screen.getByText('Stream activity')).toBeInTheDocument();expect(screen.getByText(/Stream interrupted/)).toBeInTheDocument()
})

it('shows archived status instead of a current signal interruption after completion',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'archived',health:{state:'interrupted'}},mode:'direct',sourceId:null})
 show();await screen.findByRole('button',{name:'Edit'});fireEvent.click(screen.getByRole('tab',{name:'Stream health'}))
 const panel=screen.getByRole('tabpanel',{name:'Stream health'});expect(panel).toHaveTextContent('Archived');expect(panel).not.toHaveTextContent('Stream interrupted')
})
