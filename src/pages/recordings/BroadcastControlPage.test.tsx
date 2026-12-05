import type {HlsPlayerProps,PlayerBookmark} from '@hallelujahhomechurch/ui/player'
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastStudioPage} from './BroadcastStudioPage'
import {BroadcastControlPage} from './BroadcastControlPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
const previewPlayers=vi.hoisted(()=>[] as {props:HlsPlayerProps;fatal:(bookmark?:PlayerBookmark)=>void}[])
vi.mock('@hallelujahhomechurch/ui/player',async()=>{
 const {useEffect,useRef}=await import('react')
 return {HlsPlayer:(props:HlsPlayerProps)=>{
  const instance=useRef({props,fatal:(bookmark?:PlayerBookmark)=>props.onError(bookmark)});instance.current.props=props
  useEffect(()=>{previewPlayers.push(instance.current)},[])
  return <video ref={props.videoRef} aria-label={props.title} onPlaying={()=>props.onPlayingChange?.(true)}/>
 }}
})
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./BroadcastSourceConnection',()=>({BroadcastSourceConnection:({onPrepared}:{onPrepared:()=>Promise<void>})=><button onClick={()=>void onPrepared()}>Test source preparation</button>}))
vi.mock('./BroadcastCoverPreview',()=>({BroadcastCoverPreview:()=>null}))
vi.mock('./LiveCoverSettingsEditor',()=>({LiveCoverSettingsEditor:()=>null,LiveCoverPreview:()=>null}))
const view={recordingId:'r1',revision:3,phase:'preview',announced:true,scheduledAt:null,title:'Sunday worship',description:'Welcome',policy:{autoStart:false,autoEnd:true,autoPublish:true},cover:{revision:3,selection:{mode:'auto'},coverState:'waiting'},binding:{captureId:'a'.repeat(32),epoch:1,actorId:'staff'},boundaries:{startSequence:null,endSequenceExclusive:null,revision:1},health:{state:'healthy',lastConfirmedAt:null,lastPublishedAt:null,verifiedEndSeconds:0,queuedObjects:0,reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
let api:Record<string,ReturnType<typeof vi.fn>>
beforeEach(()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:404})));document.cookie=getAdminLocaleCookie('en');api={getRecording:vi.fn().mockResolvedValue({id:'r1',publicId:'Ab_012-xyzQ'}),getBroadcastPreviewAccess:vi.fn().mockRejectedValue(new CmsApiError(404,'preview_unavailable','No media')),listStudioSources:vi.fn().mockResolvedValue([]),getBroadcast:vi.fn().mockResolvedValue(view),updateBroadcast:vi.fn(),startBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'start_pending',pendingCommand:{commandId:'cmd',kind:'start',requestedAt:new Date().toISOString(),status:'pending'}}}),endBroadcast:vi.fn().mockResolvedValue({broadcast:{...view,phase:'end_pending'}})};api.getStudioBroadcast=vi.fn(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'legacy',sourceId:null}));vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})
function show(initial='/content/broadcasts/r1'){const router=createMemoryRouter([{path:'/content/broadcasts/:recordingId',element:<LocaleProvider><BroadcastControlPage/></LocaleProvider>},{path:'/content/recordings/:recordingId',element:<p>Recording settings</p>}],{initialEntries:[initial]});return {...render(<RouterProvider router={router}/>),router}}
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
 expect(screen.getByRole('link',{name:'Open watch page'})).toHaveAttribute('href','https://www.alive.org.tw/video/Ab_012-xyzQ')
 fireEvent.click(screen.getByRole('button',{name:'Copy link'}));await screen.findByText('Link copied')
 expect(writeText).toHaveBeenCalledWith('https://www.alive.org.tw/video/Ab_012-xyzQ')
 fireEvent.click(screen.getByRole('button',{name:'Copy link'}));expect(await screen.findByLabelText('Share',{selector:'input'})).toHaveValue('https://www.alive.org.tw/video/Ab_012-xyzQ')
})
it('separates the unpublished announcement from going live',async()=>{
 api.getBroadcast.mockResolvedValue({...view,phase:'draft',announced:false,binding:null})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByRole('button',{name:'Publish announcement'})).toBeEnabled()
 expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull()
 expect(screen.queryByRole('link',{name:'Open watch page'})).toBeNull()
 expect(screen.getByText('Displayed to members. This time does not start or delay the broadcast.')).toBeInTheDocument()
})
it.each(['processing','archived'])('redirects completed %s broadcasts directly to recording management',async phase=>{
 api.getBroadcast.mockResolvedValue({...view,phase,archive:{state:'published',reason:null}})
 const {router}=show();await screen.findByText('Recording settings');expect(router.state.location.pathname).toBe('/content/recordings/r1');expect(screen.queryByRole('button',{name:'Load preview'})).toBeNull()
})
it.each(['archived', 'transition'])('preserves report filters through the %s recording handoff', async phase => {
 const archive = {...view, phase:'archived', revision:4, archive:{state:'published', reason:null}}
 if (phase === 'archived') api.getBroadcast.mockResolvedValue(archive)
 api.getStudioBroadcast = vi.fn(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'direct',sourceId:'source-1'}))
 const report = new URLSearchParams({analytics:'origin=live&date=unknown&cursor=page-two'})
 const {router} = show(`/content/broadcasts/r1?${report}`)
 if (phase === 'transition') {
  expect(await screen.findByRole('link', {name:'Back to media analytics'}))
   .toHaveAttribute('href','/content/recordings/analytics?origin=live&date=unknown&cursor=page-two')
  api.getBroadcast.mockResolvedValue(archive)
  await act(async()=>document.dispatchEvent(new Event('visibilitychange')))
 }
 await screen.findByText('Recording settings')
 expect(router.state.location.search).toBe(`?${report}`)
})
it('keeps the valid report return when the broadcast detail is unavailable', async () => {
 api.getStudioBroadcast.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 const report = new URLSearchParams({analytics:'origin=live&date=unknown'})
 show(`/content/broadcasts/r1?${report}`)
 expect(await screen.findByRole('alert')).toBeInTheDocument()
 expect(screen.getByRole('link',{name:'Back to media analytics'}))
  .toHaveAttribute('href','/content/recordings/analytics?origin=live&date=unknown')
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

it.each(['cancelled','failed','end_pending'])('does not offer OBS preparation after broadcast ending (%s)',async phase=>{
 api.getBroadcast.mockResolvedValue({...view,phase});show();await screen.findByDisplayValue('Sunday worship');expect(screen.queryByRole('button',{name:'Test source preparation'})).toBeNull()
})

it('moves the original Console into recording management when finalization begins',async()=>{
 vi.useFakeTimers()
 api.getBroadcast.mockResolvedValue({...view,phase:'end_pending'})
 await act(async()=>show())
 expect(screen.getByText('Ending the broadcast…')).toBeInTheDocument()
 api.getBroadcast.mockResolvedValue({...view,revision:4,phase:'processing',archive:{state:'validating',reason:null}})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByText('Recording settings')).toBeInTheDocument()
 expect(screen.queryByText('Stop this capture in the OBS plugin to finish the recording.')).toBeNull()
})
it('preserves unsaved details at the end, then opens recording management after saving',async()=>{
 vi.useFakeTimers();await act(async()=>show())
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'My title'}})
 api.getBroadcast.mockResolvedValue({...view,revision:4,phase:'processing'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByLabelText('Title')).toHaveValue('My title')
 api.updateBroadcast.mockResolvedValue({broadcast:{...view,revision:5,phase:'processing',title:'My title'}})
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 expect(screen.getByText('Recording settings')).toBeInTheDocument()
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
 expect(screen.getByText('Could not refresh monitoring data. Showing the last known status and retrying.')).toBeInTheDocument()
 await act(()=>vi.advanceTimersByTimeAsync(10000))
 expect(screen.queryByText('Could not refresh monitoring data. Showing the last known status and retrying.')).toBeNull()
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
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'preview'},mode:'direct',sourceId:'s1'})
 show();await screen.findByRole('button',{name:'Edit'})
 expect(screen.queryByLabelText('Title')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Edit'}));expect(screen.getByRole('dialog')).toBeInTheDocument();expect(screen.getByLabelText('Title')).toBeEnabled()
})
it('edits Studio metadata inside a modal and saves without adding a public policy',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'preview',binding:null},mode:'direct',sourceId:'s1'})
 api.updateBroadcast.mockResolvedValue({broadcast:{...view,phase:'preview',binding:null,title:'Updated',revision:4}})
 show();fireEvent.click(await screen.findByRole('button',{name:'Edit'}))
 const dialog=screen.getByRole('dialog');expect(within(dialog).queryByRole('checkbox')).toBeNull()
 fireEvent.change(within(dialog).getByLabelText('Title'),{target:{value:'Updated'}})
 fireEvent.click(within(dialog).getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(api.updateBroadcast).toHaveBeenCalledOnce())
 expect(api.updateBroadcast.mock.calls[0][1]).not.toHaveProperty('policy')
})
it('keeps the mobile room toolbar return and monitoring tabs',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'preview'},mode:'scheduled',sourceId:'s1',durationSeconds:270.27,signalHistory:[{phase:'live',signal:'interrupted',observedAt:'2026-10-15T10:00:00Z'}]})
 show();await screen.findByRole('button',{name:'Edit'})
 expect(screen.getByRole('link',{name:'Back to videos'})).toHaveAttribute('href','/content/broadcasts')
 expect(screen.getByRole('button',{name:'Stream information'})).toHaveAttribute('aria-pressed','true')
 fireEvent.click(screen.getByRole('tab',{name:'Stream health'}));expect(screen.getByRole('heading',{name:'Messages'})).toBeVisible();expect(screen.getByText(/Stream interrupted/)).toBeInTheDocument()
})

it('uses observed times for stream messages and puts the newest first without repeating the current state',async()=>{
 const newer='2026-10-15T10:05:00Z',older='2026-10-15T10:00:00Z'
 api.getStudioBroadcast.mockResolvedValue({broadcast:view,mode:'scheduled',sourceId:'s1',signalHistory:[
  {phase:'future_phase',signal:'waiting',observedAt:older},{phase:'preview',signal:'healthy',observedAt:newer},
 ]})
 show();fireEvent.click(await screen.findByRole('tab',{name:'Stream health'}))
 const rows=within(screen.getByRole('region',{name:'Messages'})).getAllByRole('listitem')
 expect(rows.map(row=>row.querySelector('time')?.dateTime)).toEqual([newer,older])
 expect(rows[0]).toHaveTextContent('Stream connected')
 expect(rows[1]).toHaveTextContent('Waiting for stream')
 expect(rows[1]).toHaveTextContent('Unknown broadcast status')
 expect(rows[1]).not.toHaveTextContent('future_phase')
})

it('explains the current waiting state without inventing an event time',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,binding:null,health:{state:'waiting'}},mode:'scheduled',sourceId:'s1'})
 show();fireEvent.click(await screen.findByRole('tab',{name:'Stream health'}))
 const messages=screen.getByRole('region',{name:'Messages'})
 expect(messages).toHaveTextContent('Waiting for stream')
 expect(messages).toHaveTextContent('Check that OBS is streaming')
 expect(messages.querySelector('time')).toBeNull()
})

it('does not show completed signal history as a current interruption',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'archived',health:{state:'interrupted'}},mode:'direct',sourceId:null})
 show();await screen.findByText('Recording settings');expect(screen.queryByText('Stream interrupted')).toBeNull()
})

it('waits for preview readiness automatically without a load button or false error',async()=>{
 vi.useFakeTimers()
 api.getStudioBroadcast.mockImplementation(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'direct',sourceId:null}))
 api.getBroadcastPreviewAccess.mockRejectedValue(new CmsApiError(409,'capture_conflict','Not ready'))
 await act(async()=>show())
 expect(screen.queryByRole('button',{name:'Load preview'})).toBeNull()
 expect(screen.queryByText('Preview is temporarily unavailable.')).toBeNull()
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(api.getBroadcastPreviewAccess.mock.calls.length).toBeGreaterThan(1)
})
it('does not loop preview requests after access is denied',async()=>{
 vi.useFakeTimers()
 api.getStudioBroadcast.mockImplementation(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'direct',sourceId:null}))
 api.getBroadcastPreviewAccess.mockRejectedValue(new CmsApiError(403,'forbidden','Denied'))
 await act(async()=>show())
 await act(()=>vi.advanceTimersByTimeAsync(30000))
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledOnce()
})

it('recovers separated preview failures after successful playback without exhausting a lifetime budget',async()=>{
 vi.useFakeTimers();previewPlayers.length=0
 api.getStudioBroadcast.mockImplementation(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'direct',sourceId:null}))
 api.getBroadcastPreviewAccess.mockResolvedValue({recordingId:'r1',captureId:'a'.repeat(32),epoch:1,purpose:'staff-preview',playbackScopeId:'scope',mediaUrl:`https://media-test.alive.org.tw/videos/r1/captures/${'a'.repeat(32)}/previews/scope/master.m3u8`,exchangeCredential:'fixture',expiresAt:new Date(Date.now()+600000).toISOString()})
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true}))
 const {container,unmount}=await act(async()=>show())
 for(let i=0;i<4;i++){
  await act(async()=>fireEvent.playing(container.querySelector('video')!))
  await act(async()=>previewPlayers.at(-1)!.fatal())
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  expect(previewPlayers).toHaveLength(i+2)
 }
 unmount();vi.unstubAllGlobals()
})

it('direct live has no manual start or end action',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'live'},mode:'direct',sourceId:'s1'})
 show();await screen.findByRole('button',{name:'Edit'})
 expect(screen.queryByRole('button',{name:'Start broadcast'})).toBeNull()
 expect(screen.queryByRole('button',{name:'End broadcast'})).toBeNull()
})
it.each([null,'signal_grace'])('shows a pending direct public end instead of stale signal health (%s)',async reason=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'end_pending',health:{...view.health,state:'healthy',reason},boundaries:{startSequence:0,endSequenceExclusive:12,revision:2}},mode:'direct',sourceId:'s1'})
 const {container}=show();await screen.findByRole('button',{name:'Edit'})
 expect(container.querySelector('.broadcast-signal')).toHaveTextContent('Ending')
 expect(container.querySelector('.broadcast-signal')).toHaveAttribute('data-state','interrupted')
 expect(screen.queryByText('No stream signal. Waiting to reconnect…')).toBeNull()
 expect(screen.queryByRole('dialog',{name:'Stream ended'})).toBeNull()
 expect(api.endBroadcast).not.toHaveBeenCalled()
})
it('keeps the title, phase, share and scheduled start together in the room toolbar',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:view,mode:'scheduled',sourceId:'s1'})
 show()
 const toolbar=await screen.findByRole('region',{name:'Broadcast actions'})
 expect(within(toolbar).getByRole('heading',{level:1,name:'Live control room'})).toBeVisible()
 expect(within(toolbar).getByText('Scheduled stream')).toBeVisible()
 expect(within(toolbar).getByText('Private preview')).toBeVisible()
 expect(within(toolbar).getByRole('button',{name:'Share'})).toBeVisible()
 expect(within(toolbar).getByRole('button',{name:'Start broadcast'})).toBeEnabled()
})

it('keeps the signal on the mobile preview and the stream key and title in settings',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:view,mode:'scheduled',sourceId:'s1'})
 api.listStudioSources.mockResolvedValue([{id:'s1',name:'Main',revision:1,configured:true,canRotate:true}])
 const {container}=show()
 const settings=within(await screen.findByRole('tabpanel',{name:'Stream settings'}))
 await settings.findByRole('button',{name:'Stream key: Main'})
 const frame=container.querySelector<HTMLElement>('.studio-preview-frame')!
 expect(frame.querySelector('.broadcast-signal')).toBeVisible()
 expect(settings.getByRole('button',{name:'Stream key: Main'})).toBeEnabled()
 expect(settings.getByRole('button',{name:'Copy'})).toBeEnabled()
 expect(within(screen.getByRole('tabpanel',{name:'Stream settings'})).getByRole('heading',{name:view.title})).toBeVisible()
})

it.each([['preview','Start broadcast'],['live','End broadcast']])('keeps %s operations available through failed share and metrics reads',async(phase,action)=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase},mode:'scheduled',sourceId:'s1'})
 api.getRecording.mockRejectedValue(new Error('offline'))
 api.getAdminRecordingMetrics=vi.fn().mockRejectedValue(new Error('offline'))
 show()
 const toolbar=await screen.findByRole('region',{name:'Broadcast actions'})
 expect(await within(toolbar).findByText('Could not load the share link. Try again.')).toBeVisible()
 expect(within(toolbar).getByRole('button',{name:'Try again'})).toBeEnabled()
 fireEvent.click(screen.getByRole('tab',{name:'Analytics'}))
 await screen.findByText('Analytics are unavailable.')
 fireEvent.click(within(toolbar).getByRole('button',{name:action}))
 if(phase==='live'){
  const confirmation=screen.getByRole('alertdialog')
  expect(api.endBroadcast).not.toHaveBeenCalled()
  fireEvent.click(within(confirmation).getByRole('button',{name:action}))
 }
 await waitFor(()=>expect(phase==='live'?api.endBroadcast:api.startBroadcast).toHaveBeenCalledTimes(1))
})

it.each(['direct', 'scheduled'])('opens stream health once when the %s broadcast goes live', async mode => {
 preparePreview()
 api.broadcastChatSetting = vi.fn().mockResolvedValue(true)
 api.broadcastChatEvents = vi.fn().mockImplementation(() => new Promise(() => {}))
 const update = (phase:string,revision:number) => api.getStudioBroadcast.mockResolvedValue({
  broadcast:{...view,phase,revision},mode,sourceId:'s1',
 })
 const refresh = () => act(async () => {document.dispatchEvent(new Event('visibilitychange'))})
 update('preview',3)
 show()
 const settings = await screen.findByRole('tab',{name:'Stream settings'})
 const health = screen.getByRole('tab',{name:'Stream health'})
 const player = await screen.findByLabelText('Stream preview',{selector:'video'})
 expect(settings).toHaveAttribute('aria-selected','true')
 update('start_pending',4)
 await refresh()
 expect(settings).toHaveAttribute('aria-selected','true')

 update('live',5)
 await refresh()
 expect(health).toHaveAttribute('aria-selected','true')
 expect(screen.getByRole('button',{name:'Stream information'})).toHaveAttribute('aria-pressed','true')
 fireEvent.click(settings)
 fireEvent.click(screen.getByRole('button',{name:'Live chat'}))
 const input = screen.getByRole('textbox',{name:'Send a channel message…'})
 fireEvent.change(input,{target:{value:'尚未送出的草稿'}})
 update('live',6)
 await refresh()
 expect(settings).toHaveAttribute('aria-selected','true')
 expect(screen.getByRole('button',{name:'Live chat'})).toHaveAttribute('aria-pressed','true')
 expect(screen.getByRole('textbox',{name:'Send a channel message…'})).toBe(input)
 expect(input).toHaveValue('尚未送出的草稿')
 expect(screen.getByLabelText('Stream preview',{selector:'video'})).toBe(player)
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(1)
 expect(api.broadcastChatEvents).toHaveBeenCalledTimes(1)
})

it('uses the desktop layout at 900px and keeps the same player, chat and draft across the breakpoint',async()=>{
 const media=new EventTarget()
 let width=899
 const original=window.matchMedia
 window.matchMedia=vi.fn(query=>Object.assign(media,{matches:query==='(min-width: 900px)'&&width>=900}) as MediaQueryList)
 try{
  preparePreview()
  api.broadcastChatSetting=vi.fn().mockResolvedValue(true)
  api.broadcastChatEvents=vi.fn().mockImplementation(()=>new Promise(()=>{}))
  api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'live'},mode:'scheduled',sourceId:'s1'})
  const {container}=show()
  const player=await screen.findByLabelText('Stream preview',{selector:'video'})
  fireEvent.click(screen.getByRole('button',{name:'Live chat'}))
  const draft=await screen.findByRole('textbox',{name:'Send a channel message…'})
  fireEvent.change(draft,{target:{value:'Keep this draft'}})
  for(const nextWidth of [900,960,899]){
   width=nextWidth
   act(()=>{media.dispatchEvent(new Event('change'))})
   expect(container.querySelector('.studio-room')).toHaveAttribute('data-layout',width>=900?'desktop':'phone')
   expect(screen.getByLabelText('Stream preview',{selector:'video'})).toBe(player)
   expect(screen.getByRole('textbox',{name:'Send a channel message…'})).toBe(draft)
   expect(draft).toHaveValue('Keep this draft')
  }
  expect(api.broadcastChatEvents).toHaveBeenCalledTimes(1)
 } finally { window.matchMedia=original }
})

it.each(['Stream settings','Analytics','Stream health'])('keeps desktop tab intent when going live from %s',async initial=>{
 const original=window.matchMedia
 window.matchMedia=vi.fn(query=>({matches:query==='(min-width: 900px)',addEventListener:vi.fn(),removeEventListener:vi.fn()} as unknown as MediaQueryList))
 try {
  preparePreview()
  const update=(phase:string,revision:number)=>api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase,revision},mode:'scheduled',sourceId:'s1'})
  const refresh=()=>act(async()=>{document.dispatchEvent(new Event('visibilitychange'))})
  update('preview',3)
  show()
  const settings=await screen.findByRole('tab',{name:'Stream settings'})
  fireEvent.click(screen.getByRole('tab',{name:initial}))
  update('start_pending',4)
  await refresh()
  expect(screen.getByRole('tab',{name:initial})).toHaveAttribute('aria-selected','true')
  update('live',5)
  await refresh()
  expect(screen.getByRole('tab',{name:initial==='Stream settings'?'Analytics':initial})).toHaveAttribute('aria-selected','true')
  fireEvent.click(settings)
  update('live',6)
  await refresh()
  expect(settings).toHaveAttribute('aria-selected','true')
 } finally { window.matchMedia=original }
})

it('preserves the open metadata editor draft when a live transition selects stream health', async () => {
 const studio = {mode:'scheduled',sourceId:'s1',broadcast:view}
 api.getStudioBroadcast.mockResolvedValue(studio)
 show()
 const health = await screen.findByRole('tab',{name:'Stream health'})
 fireEvent.click(screen.getByRole('button',{name:'Edit'}))
 const dialog = await screen.findByRole('dialog',{name:'Details'})
 const title = within(dialog).getByLabelText('Title')
 fireEvent.change(title,{target:{value:'草稿標題'}})
 api.getStudioBroadcast.mockResolvedValue({...studio,broadcast:{...view,revision:4,phase:'live'}})
 await act(async () => {document.dispatchEvent(new Event('visibilitychange'))})
 expect(health).toHaveAttribute('aria-selected','true')
 expect(screen.getByRole('dialog',{name:'Details'})).toBe(dialog)
 expect(within(dialog).getByLabelText('Title')).toBe(title)
 expect(title).toHaveValue('草稿標題')
 expect(api.updateBroadcast).not.toHaveBeenCalled()
})

it('keeps the player, live chat connection and IME draft mounted across workspace panel toggles',async()=>{
 preparePreview()
 api.broadcastChatSetting=vi.fn().mockResolvedValue(true)
 api.broadcastChatEvents=vi.fn().mockImplementation(()=>new Promise(()=>{}))
 api.postBroadcastChat=vi.fn()
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'live'},mode:'scheduled',sourceId:'s1'})
 show()
 const input=await screen.findByRole('textbox',{name:'Send a channel message…'})
 const player=await screen.findByLabelText('Stream preview',{selector:'video'})
 fireEvent.change(input,{target:{value:'週日平安'}})
 fireEvent.keyDown(input,{key:'Enter',isComposing:true})
 fireEvent.click(screen.getByRole('button',{name:'Stream information'}))
 fireEvent.click(screen.getByRole('button',{name:'Live chat'}))
 expect(screen.getByRole('button',{name:'Live chat'})).toHaveAttribute('aria-pressed','true')
 expect(screen.getByRole('textbox',{name:'Send a channel message…'})).toBe(input)
 expect(input).toHaveValue('週日平安')
 expect(screen.getByLabelText('Stream preview',{selector:'video'})).toBe(player)
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(1)
 expect(api.broadcastChatEvents).toHaveBeenCalledTimes(1)
 expect(api.postBroadcastChat).not.toHaveBeenCalled()
})
it('acknowledges a direct public end on the original page without ending or publishing again',async()=>{
 vi.useFakeTimers()
 const live={...view,phase:'live',boundaries:{startSequence:0,endSequenceExclusive:null,revision:2}}
 api.getStudioBroadcast.mockResolvedValue({broadcast:live,mode:'direct',sourceId:'s1'})
 const {router}=show();await act(async()=>{})
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...live,revision:4,phase:'processing',boundaries:{...live.boundaries,endSequenceExclusive:12}},mode:'direct',sourceId:'s1'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByRole('dialog',{name:'Stream ended'})).toBeVisible()
 expect(document.querySelector('.broadcast-signal')).toHaveAttribute('data-state','ended')
 expect(router.state.location.pathname).toBe('/content/broadcasts/r1')
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getAllByRole('dialog')).toHaveLength(1)
 expect(api.endBroadcast).not.toHaveBeenCalled()
})

function preparePreview(){
 const grant={recordingId:'r1',captureId:view.binding.captureId,epoch:1,purpose:'staff-preview',playbackScopeId:'scope',mediaUrl:`https://media-test.alive.org.tw/videos/r1/captures/${view.binding.captureId}/previews/scope/master.m3u8`,exchangeCredential:'fixture-staff-credential',expiresAt:new Date(Date.now()+600000).toISOString()}
 api.getStudioBroadcast.mockImplementation(async()=>({broadcast:await (api.getBroadcast as ()=>Promise<typeof view>)(),mode:'direct',sourceId:null}))
 api.getBroadcastPreviewAccess.mockResolvedValue(grant)
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true}))
 previewPlayers.length=0
 return grant
}
it('gives the shared player a muted live master after the staff-only cookie exchange',async()=>{
 const grant=preparePreview();api.getBroadcast.mockResolvedValue({...view,health:{...view.health,verifiedEndSeconds:120.12}})
 show();await waitFor(()=>expect(previewPlayers).toHaveLength(1))
 expect(fetch).toHaveBeenCalledWith(grant.mediaUrl.replace('master.m3u8','cookie'),expect.objectContaining({method:'POST',credentials:'include',redirect:'error',referrerPolicy:'no-referrer',body:JSON.stringify({credential:grant.exchangeCredential})}))
 expect(previewPlayers[0].props).toMatchObject({playbackUrl:grant.mediaUrl,playbackMode:'live',muted:true,availableQualities:['480p','720p','1080p'],live:{verifiedEnd:120.12,canFollow:true}})
 expect(previewPlayers[0].props.watermark).toBeUndefined()
 expect(previewPlayers[0].props.onBookmark).toEqual(expect.any(Function))
 expect(document.body.textContent).not.toContain(grant.exchangeCredential)
})
it('bounds consecutive media recoveries to three attempts',async()=>{
 vi.useFakeTimers();preparePreview();await act(async()=>show())
 for(let i=0;i<4;i++){
  await act(async()=>previewPlayers.at(-1)!.fatal())
  await act(()=>vi.advanceTimersByTimeAsync(5000))
 }
 expect(previewPlayers).toHaveLength(4)
 expect(screen.getByRole('alert')).toHaveTextContent('Preview is temporarily unavailable.')
})
it('ignores media errors from an old preview after capture and epoch change',async()=>{
 vi.useFakeTimers();const grant=preparePreview();await act(async()=>show());const old=previewPlayers[0]
 const binding={...view.binding,captureId:'b'.repeat(32),epoch:2}
 api.getBroadcast.mockResolvedValue({...view,revision:4,binding})
 api.getBroadcastPreviewAccess.mockResolvedValue({...grant,captureId:binding.captureId,epoch:2,mediaUrl:grant.mediaUrl.replace(view.binding.captureId,binding.captureId)})
 await act(()=>vi.advanceTimersByTimeAsync(5000));expect(previewPlayers).toHaveLength(2)
 expect(api.getBroadcastPreviewAccess.mock.calls.at(-1)![1]).not.toHaveProperty('playbackScopeId')
 await act(async()=>old.fatal());await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers).toHaveLength(2)
 expect(screen.queryByText('Preview is temporarily unavailable.')).toBeNull()
 expect(fetch).toHaveBeenCalledWith(grant.mediaUrl.replace('master.m3u8','cookie'),expect.objectContaining({method:'DELETE',credentials:'include'}))
})
it.each([
 {captureId:'b'.repeat(32)},
 {epoch:2},
 {purpose:'member-live'},
])('does not exchange a credential for a mismatched preview grant %j',async mismatch=>{
 const grant=preparePreview();api.getBroadcastPreviewAccess.mockResolvedValue({...grant,...mismatch})
 show();await screen.findByText('Preview is temporarily unavailable.')
 expect(fetch).not.toHaveBeenCalled();expect(previewPlayers).toHaveLength(0)
})
it('updates live health through polls without restarting the player or cookie exchange',async()=>{
 vi.useFakeTimers();preparePreview();await act(async()=>show())
 api.getBroadcast.mockResolvedValue({...view,revision:4,health:{...view.health,verifiedEndSeconds:150.15,state:'interrupted'}})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers).toHaveLength(1)
 expect(previewPlayers[0].props.live).toMatchObject({verifiedEnd:150.15,canFollow:false,ended:false})
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledOnce()
 api.getBroadcast.mockResolvedValue({...view,revision:5,phase:'end_pending',boundaries:{...view.boundaries,endSequenceExclusive:20}})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers[0].props.live).toMatchObject({canFollow:false,ended:true})
})
it('renews the staff cookie before expiry and stops playback after renewal denial',async()=>{
 vi.useFakeTimers();const grant=preparePreview();api.getBroadcastPreviewAccess.mockResolvedValue({...grant,expiresAt:new Date(Date.now()+35000).toISOString()})
 const {container}=await act(async()=>show());expect(container.querySelector('video')).not.toBeNull()
 api.getBroadcastPreviewAccess.mockRejectedValue(new CmsApiError(403,'forbidden','Denied'))
 await act(()=>vi.advanceTimersByTimeAsync(5000));expect(container.querySelector('video')).toBeNull()
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
 await act(()=>vi.advanceTimersByTimeAsync(30000));expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
})
it('aborts an old account preview grant before exchanging its credential',async()=>{
 vi.useFakeTimers();const grant=preparePreview();let finish!:(value:typeof grant)=>void
 api.getBroadcastPreviewAccess.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 await act(async()=>show())
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{id:'next-staff',permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 await act(()=>vi.advanceTimersByTimeAsync(1000))
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
 expect(api.getBroadcastPreviewAccess.mock.calls[0][2].aborted).toBe(true)
 await act(async()=>finish({...grant,exchangeCredential:'OLD-ACCOUNT-ONLY'}))
 expect(fetch).toHaveBeenCalledTimes(1)
 expect(vi.mocked(fetch).mock.calls[0][1]?.body).toBe(JSON.stringify({credential:grant.exchangeCredential}))
 expect(previewPlayers).toHaveLength(1)
})

const pausedPreview:PlayerBookmark={time:45,paused:true,rate:1.5,quality:'720p',intent:'dvr'}
it('preserves a paused DVR position, speed and quality when renewing a new staff scope',async()=>{
 vi.useFakeTimers();const grant=preparePreview()
 api.getBroadcastPreviewAccess.mockResolvedValueOnce({...grant,expiresAt:new Date(Date.now()+35000).toISOString()}).mockResolvedValue({...grant,playbackScopeId:'renewed',mediaUrl:grant.mediaUrl.replace('/scope/','/renewed/')})
 await act(async()=>show());const old=previewPlayers[0]
 old.props.onBookmark?.(pausedPreview)
 expect(fetch).toHaveBeenCalledTimes(1)
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers).toHaveLength(2)
 expect(previewPlayers[1].props.resume).toEqual(pausedPreview)
 expect(previewPlayers[1].props.playbackUrl).toContain('/previews/renewed/')
 old.props.onBookmark?.({...pausedPreview,time:99})
 await act(async()=>previewPlayers[1].fatal())
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers[2].props.resume).toEqual(pausedPreview)
})
it('resumes the last error bookmark after bounded media recovery',async()=>{
 vi.useFakeTimers();preparePreview();await act(async()=>show())
 await act(async()=>previewPlayers[0].fatal(pausedPreview))
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers[1].props.resume).toEqual(pausedPreview)
 expect(screen.queryByText('Preview is temporarily unavailable.')).toBeNull()
})
it.each(['capture','account','client'])('clears preview bookmarks when the %s scope changes',async scope=>{
 vi.useFakeTimers();const grant=preparePreview();await act(async()=>show());const old=previewPlayers[0]
 old.props.onBookmark?.(pausedPreview)
 if(scope==='capture'){
  const binding={...view.binding,epoch:2};api.getBroadcast.mockResolvedValue({...view,revision:4,binding})
  api.getBroadcastPreviewAccess.mockResolvedValue({...grant,epoch:2})
 }else{
  vi.mocked(useAuth).mockReturnValue({cmsApi:scope==='client'?{...api}:api,profile:{id:scope==='account'?'next-staff':undefined,permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 }
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers).toHaveLength(2)
 expect(previewPlayers[1].props.resume).toBeUndefined()
 old.props.onBookmark?.(pausedPreview)
 await act(async()=>previewPlayers[1].fatal())
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers[2].props.resume).toBeUndefined()
})
it('does not let buffered playing from a failed generation cancel or reset bounded recovery',async()=>{
 vi.useFakeTimers();preparePreview();const {container}=await act(async()=>show())
 for(let i=0;i<4;i++){
  const old=previewPlayers.at(-1)!
  await act(async()=>old.fatal())
  await act(async()=>fireEvent.playing(container.querySelector('video')!))
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  expect(previewPlayers).toHaveLength(Math.min(i+2,4))
 }
 expect(screen.getByRole('alert')).toHaveTextContent('Preview is temporarily unavailable.')
})

it('preserves the preview player through a successful scheduled renewal',async()=>{
 vi.useFakeTimers();const grant=preparePreview()
 let generation=0,issuance=0
 api.getBroadcastPreviewAccess.mockImplementation(async(_id,input)=>{
  const scope=input.playbackScopeId??`scope-${++generation}`
  return {...grant,playbackScopeId:scope,exchangeCredential:`fixture-${++issuance}`,mediaUrl:grant.mediaUrl.replace('/scope/',`/${scope}/`),expiresAt:new Date(Date.now()+300000).toISOString()}
 })
 await act(async()=>show())
 const first=previewPlayers[0]
 await act(()=>vi.advanceTimersByTimeAsync(269999))
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(1)
 await act(()=>vi.advanceTimersByTimeAsync(1))
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
 expect(previewPlayers).toHaveLength(1)
 expect(previewPlayers[0]).toBe(first)
 expect(api.getBroadcastPreviewAccess.mock.calls[1][1]).toMatchObject({playbackScopeId:'scope-1'})
 expect(fetch).toHaveBeenCalledTimes(2)
 expect(vi.mocked(fetch).mock.calls[1][0]).toBe(vi.mocked(fetch).mock.calls[0][0])
 expect(vi.mocked(fetch).mock.calls[1][1]?.body).toBe(JSON.stringify({credential:'fixture-2'}))
})

it('keeps the current player while a renewal response is delayed',async()=>{
 vi.useFakeTimers();const grant=preparePreview()
 api.getBroadcastPreviewAccess.mockResolvedValueOnce({...grant,expiresAt:new Date(Date.now()+300000).toISOString()})
 let finish!:(value:unknown)=>void
 api.getBroadcastPreviewAccess.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 await act(async()=>show())
 await act(()=>vi.advanceTimersByTimeAsync(270000))
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
 expect(previewPlayers).toHaveLength(1)
 await act(()=>vi.advanceTimersByTimeAsync(15000))
 expect(previewPlayers).toHaveLength(1)
 await act(async()=>finish({...grant,expiresAt:new Date(Date.now()+300000).toISOString()}))
 expect(previewPlayers).toHaveLength(1)
})

it('delays renewal after a transient failure without remounting or changing scope',async()=>{
 vi.useFakeTimers();const grant=preparePreview()
 api.getBroadcastPreviewAccess.mockResolvedValueOnce({...grant,expiresAt:new Date(Date.now()+300000).toISOString()})
 api.getBroadcastPreviewAccess.mockRejectedValueOnce(new CmsApiError(503,'unavailable','Retry'))
 api.getBroadcastPreviewAccess.mockImplementationOnce(async()=>({...grant,expiresAt:new Date(Date.now()+300000).toISOString()}))
 await act(async()=>show())
 await act(()=>vi.advanceTimersByTimeAsync(270000))
 expect(previewPlayers).toHaveLength(1)
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(previewPlayers).toHaveLength(1)
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(3)
 expect(api.getBroadcastPreviewAccess.mock.calls[2][1]).toMatchObject({playbackScopeId:'scope'})
})

it('does not replace an expired renewal scope with an untracked new preview',async()=>{
 vi.useFakeTimers();const grant=preparePreview()
 api.getBroadcastPreviewAccess.mockResolvedValueOnce({...grant,expiresAt:new Date(Date.now()+300000).toISOString()})
 api.getBroadcastPreviewAccess.mockRejectedValueOnce(new CmsApiError(404,'not_found','Expired'))
 const {container}=await act(async()=>show())
 // Browser scheduling can resume well after the wall-clock expiry.
 vi.setSystemTime(Date.now()+600000)
 await act(()=>vi.advanceTimersByTimeAsync(270000))
 expect(container.querySelector('video')).toBeNull()
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
 expect(api.getBroadcastPreviewAccess.mock.calls[1][1]).toMatchObject({playbackScopeId:'scope'})
 await act(()=>vi.advanceTimersByTimeAsync(300000))
 expect(api.getBroadcastPreviewAccess).toHaveBeenCalledTimes(2)
})
it('keeps live controls usable while the canonical share link loads',async()=>{
 let resolve!:(value:{publicId:string})=>void
 api.getRecording.mockReturnValue(new Promise(done=>{resolve=done}))
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.getByRole('button',{name:'Start broadcast'})).toBeEnabled()
 expect(screen.queryByRole('link',{name:'Open watch page'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Copy link'})).toBeNull()
 await act(async()=>resolve({publicId:'Ab_012-xyzQ'}))
 expect(await screen.findByRole('link',{name:'Open watch page'})).toHaveAttribute('href','https://www.alive.org.tw/video/Ab_012-xyzQ')
})
it.each([undefined,'short','../private/path'])('does not invent a share URL for invalid publicId %s',async publicId=>{
 api.getRecording.mockResolvedValue({publicId})
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.queryByRole('link',{name:'Open watch page'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Copy link'})).toBeNull()
 expect(screen.getByRole('button',{name:'Start broadcast'})).toBeEnabled()
})
it('keeps stream controls independent of share metadata failure',async()=>{
 api.getRecording.mockRejectedValue(new Error('unavailable'))
 show();await screen.findByDisplayValue('Sunday worship')
 expect(screen.queryByRole('link',{name:'Open watch page'})).toBeNull()
 expect(screen.getByRole('button',{name:'Start broadcast'})).toBeEnabled()
})
it('uses the same canonical URL in the room share dialog',async()=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:view,mode:'scheduled',sourceId:'s1'})
 show();fireEvent.click(await screen.findByRole('button',{name:'Share'}))
 expect(await screen.findByLabelText('Share',{selector:'input'})).toHaveValue('https://www.alive.org.tw/video/Ab_012-xyzQ')
})
it('ignores a previous room share request after navigating to another recording',async()=>{
 let resolve!:(value:{publicId:string})=>void
 api.getRecording.mockImplementation((id:string)=>id==='r1'?new Promise(done=>{resolve=done}):Promise.resolve({publicId:'Bb_012-xyzQ'}))
 const {router}=show();await screen.findByDisplayValue('Sunday worship')
 await act(async()=>router.navigate('/content/broadcasts/r2'))
 expect(await screen.findByRole('link',{name:'Open watch page'})).toHaveAttribute('href','https://www.alive.org.tw/video/Bb_012-xyzQ')
 await act(async()=>resolve({publicId:'Ab_012-xyzQ'}))
 expect(screen.getByRole('link',{name:'Open watch page'})).toHaveAttribute('href','https://www.alive.org.tw/video/Bb_012-xyzQ')
})

it.each(['legacy','scheduled'])('verifies the public preview in the %s share entry',async mode=>{
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'scheduled',binding:null},mode,sourceId:'s1'})
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{title:'Public saved title'}}))))
 show();if(mode==='scheduled')fireEvent.click(await screen.findByRole('button',{name:'Share'}))
 const image=await screen.findByRole('img',{name:'Public saved title'})
 expect(screen.queryByText('Public preview is ready.')).toBeNull()
 fireEvent.load(image);expect(screen.getByText('Public preview is ready.')).toBeVisible()
})
it('retries a failed share URL lookup independently of live controls',async()=>{
 api.getRecording.mockRejectedValueOnce(new Error('offline'))
 show();await screen.findByText('Could not load the share link. Try again.')
 expect(screen.getByRole('button',{name:'Start broadcast'})).toBeEnabled()
 api.getRecording.mockResolvedValue({publicId:'Ab_012-xyzQ'})
 fireEvent.click(screen.getByRole('button',{name:'Try again'}))
 expect(await screen.findByRole('link',{name:'Open watch page'})).toHaveAttribute('href','https://www.alive.org.tw/video/Ab_012-xyzQ')
})

it('does not refresh a ready share preview for health-only revisions',async()=>{
 vi.useFakeTimers()
 const fetcher=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({data:{title:'Saved title'}}))))
 vi.stubGlobal('fetch',fetcher)
 await act(async()=>{show()})
 fireEvent.load(screen.getByRole('img',{name:'Saved title'}))
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,revision:4,health:{...view.health,lastConfirmedAt:'2026-11-07T08:00:00Z'}},mode:'legacy',sourceId:null})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(fetcher).toHaveBeenCalledTimes(1)
 expect(screen.getByText('Public preview is ready.')).toBeVisible()
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,revision:5,title:'Updated saved title'},mode:'legacy',sourceId:null})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(fetcher).toHaveBeenCalledTimes(2)
 expect(screen.queryByText('Public preview is ready.')).toBeNull()
})

it('shows viewer publication lag while input is still arriving',async()=>{
 const received=Date.now()
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'live',health:{...view.health,lastConfirmedAt:new Date(received).toISOString(),lastPublishedAt:new Date(received-45000).toISOString()}},mode:'direct',sourceId:'s1'})
 show()
 await screen.findByText('Receiving media. Viewer playback is behind.')
 expect(document.querySelector('.broadcast-signal')).toHaveAttribute('data-state','interrupted')
 fireEvent.click(screen.getByRole('tab',{name:'Stream health'}))
 expect(screen.getAllByText('Receiving media. Viewer playback is behind.')).toHaveLength(2)
})

function liveSnapshot(confirmed: number | null, published: number | null, state = 'healthy', reason: string | null = null) {
 const timestamp = (value: number | null) => value === null ? null : new Date(value).toISOString()
 return {mode:'direct', sourceId:'s1', broadcast:{
  ...view, phase:'live', binding:null,
  health:{...view.health, state, reason, lastConfirmedAt:timestamp(confirmed), lastPublishedAt:timestamp(published)},
 }}
}

it('keeps the studio connected across the observed 42.6s to 8.3s projection refresh', async () => {
 vi.useFakeTimers()
 const now = Date.now()
 api.getStudioBroadcast.mockResolvedValueOnce(liveSnapshot(now - 42600, now - 36000))
  .mockResolvedValue(liveSnapshot(now + 5000 - 8300, now - 5200))
 await act(async () => { show() })
 fireEvent.click(screen.getByRole('tab', {name:'Stream health'}))
 const signal = document.querySelector('.broadcast-signal')
 expect(signal).toHaveAttribute('data-state', 'live')
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText('Stream connected')).toBeVisible()
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(signal).toHaveAttribute('data-state', 'live')
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText('Stream connected')).toBeVisible()
})

it('warns at 90s even when repeated polls succeed with frozen data, and clears on progress', async () => {
 vi.useFakeTimers()
 const start = Date.now()
 api.getStudioBroadcast.mockResolvedValue(liveSnapshot(start - 84000, start - 85000))
 await act(async () => { show() })
 fireEvent.click(screen.getByRole('tab', {name:'Stream health'}))
 await act(() => vi.advanceTimersByTimeAsync(5999))
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText('Stream connected')).toBeVisible()
 await act(() => vi.advanceTimersByTimeAsync(1))
 expect(screen.getAllByText('No recent stream updates. Check the encoder and viewer playback.')).toHaveLength(2)
 api.getStudioBroadcast.mockResolvedValue(liveSnapshot(start + 6000, start + 6000))
 await act(() => vi.advanceTimersByTimeAsync(4000))
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText('Stream connected')).toBeVisible()
})

it.each([
 ['interrupted', 'signal_grace', 'No stream signal'],
 ['interrupted', null, 'Stream interrupted'],
 ['recovering', null, 'Reconnecting'],
] as const)('shows backend %s (%s) on the next poll and preserves it across a failed poll', async (state, reason, label) => {
 vi.useFakeTimers()
 const now = Date.now()
 api.getStudioBroadcast.mockResolvedValueOnce(liveSnapshot(now, now))
  .mockResolvedValueOnce(liveSnapshot(now, now - 45000, state, reason))
  .mockRejectedValueOnce(new Error('offline'))
  .mockResolvedValue(liveSnapshot(now, now))
 await act(async () => { show() })
 fireEvent.click(screen.getByRole('tab', {name:'Stream health'}))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText(label)).toBeVisible()
 expect(document.querySelector('.broadcast-signal')).toHaveTextContent(label)
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText(label)).toBeVisible()
 expect(document.querySelector('.broadcast-signal')).toHaveTextContent(label)
 expect(screen.getByText('Could not refresh monitoring data. Showing the last known status and retrying.')).toBeVisible()
 await act(() => vi.advanceTimersByTimeAsync(13000))
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText('Stream connected')).toBeVisible()
 expect(screen.queryByText(/Showing the last known status/)).toBeNull()
})

it.each([
 [null, 5000, 'Recent segments were published. Input signal unconfirmed.'],
 [95000, 5000, 'Recent segments were published. Input signal unconfirmed.'],
 [null, null, 'No signal timestamps available.'],
 [5000, null, 'Receiving media. Waiting for playable segments.'],
] as const)('distinguishes input age %s from publication age %s', async (inputAge, publicationAge, label) => {
 const now = Date.now()
 api.getStudioBroadcast.mockResolvedValue(liveSnapshot(inputAge !== null ? now - inputAge : null, publicationAge !== null ? now - publicationAge : null))
 show()
 expect(await screen.findByText(label)).toBeVisible()
})

it('keeps a transient read failure separate from healthy media and still ages a hung request', async () => {
 vi.useFakeTimers()
 const now = Date.now()
 api.getStudioBroadcast.mockResolvedValueOnce(liveSnapshot(now - 80000, now - 81000))
  .mockRejectedValueOnce(new Error('offline'))
  .mockImplementation(() => new Promise(() => {}))
 await act(async () => { show() })
 fireEvent.click(screen.getByRole('tab', {name:'Stream health'}))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(within(screen.getByRole('tabpanel',{name:'Stream health'})).getByText('Stream connected')).toBeVisible()
 expect(screen.getByText(/Showing the last known status/)).toBeVisible()
 await act(() => vi.advanceTimersByTimeAsync(15000))
 expect(screen.getAllByText('No recent stream updates. Check the encoder and viewer playback.')).toHaveLength(2)
})

it('does not treat malformed or implausibly future timestamps as evidence of a live stream', async () => {
 const snapshot = liveSnapshot(null, Date.now() + 3600000)
 snapshot.broadcast.health.lastConfirmedAt = 'invalid'
 api.getStudioBroadcast.mockResolvedValue(snapshot)
 show()
 expect(await screen.findByText('No signal timestamps available.')).toBeVisible()
})

it('can open the next room when the previous room is unreadable',async()=>{
 const source={id:'s1',configured:true,revision:1,directHandoffEnabled:true,directRecordingId:'A',directInputReleased:false}
 api.listStudioSources.mockResolvedValueOnce([source]).mockResolvedValue([{...source,revision:2,directRecordingId:'B'}])
 api.getStudioBroadcast.mockImplementation(async(id:string)=>{
  if(id==='A')throw new Error('Previous room expired')
  return {broadcast:{...view,recordingId:id,title:'Second room'},mode:'direct',sourceId:'s1'}
 })
 api.getBroadcast.mockRejectedValue(new Error('Previous room expired'))
 api.ensureDirectBroadcast=vi.fn()
 const router=createMemoryRouter([{path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>}],{initialEntries:['/content/studio/direct']})
 render(<RouterProvider router={router}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Open current stream'}))
 await screen.findByRole('heading',{level:3,name:'Second room'})
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
})

it('opens next-stream preparation on reentry and saves the new title only through prepare',async()=>{
 const source={id:'s1',configured:true,revision:1,directHandoffEnabled:true,directRecordingId:'A',directInputReleased:true}
 api.listStudioSources.mockResolvedValue([source])
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,recordingId:'A',phase:'live'},mode:'direct',sourceId:'s1'})
 api.ensureDirectBroadcast=vi.fn(()=>new Promise(()=>{}))
 const router=createMemoryRouter([{path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>}],{initialEntries:['/content/studio/direct']})
 render(<RouterProvider router={router}/>)
 const title=await screen.findByLabelText('Title for the next stream')
 expect(title).toHaveValue('Sunday worship')
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
 fireEvent.change(title,{target:{value:'New service'}})
 fireEvent.click(screen.getByRole('button',{name:'Prepare next stream'}))
 await waitFor(()=>expect(api.ensureDirectBroadcast).toHaveBeenCalledTimes(1))
 expect(api.ensureDirectBroadcast.mock.calls[0][1]).toMatchObject({prepareNext:true,title:'New service',expectedRevision:1})
 expect(api.updateBroadcast).not.toHaveBeenCalled()
 expect(title).toBeDisabled()
 expect(screen.queryByRole('button',{name:'Edit'})).toBeNull()
})

it.each([
 ['en', 'Stream health', 'Last received segment', 'Last playable segment', 'Receiving media. Viewer publication has stalled.', 'Publishing playable segments. Viewer playback is catching up.'],
 ['zh-Hant', '串流狀況', '最後收到的片段', '最後可播放的片段', '持續收到片段，觀眾端的片段發布已停滯。', '正在發布片段，觀眾端正在追趕。'],
 ['zh-Hans', '串流状况', '最后收到的片段', '最后可播放的片段', '持续收到片段，观众端的片段发布已停滞。', '正在发布片段，观众端正在追赶。'],
] as const)('tracks playable progress in %s', async (locale, tab, receivedLabel, playableLabel, stalled, catchingUp) => {
 document.cookie = getAdminLocaleCookie(locale)
 vi.useFakeTimers()
 const start = Date.now()
 const snapshot = (confirmed:number, published:number, elapsed:number) => {
  const receivedAt = start + elapsed
  const sample = liveSnapshot(receivedAt, published === 100 ? start : receivedAt)
  return {...sample, broadcast:{...sample.broadcast, binding:view.binding, health:{
   ...sample.broadcast.health, lastConfirmedSequence:confirmed, lastPublishedSequence:published,
  }}}
 }
 api.getStudioBroadcast.mockResolvedValue(snapshot(100, 100, 0))
 await act(async () => { show() })
 fireEvent.click(screen.getByRole('tab', {name:tab}))
 const details = screen.getByText(receivedLabel).closest('details')!
 expect(details.open).toBe(false)
 fireEvent.click(details.querySelector('summary')!)
 expect(screen.getByText(receivedLabel)).toBeVisible()
 expect(screen.getByText(playableLabel)).toBeVisible()
 expect(screen.getAllByText('#100')).toHaveLength(2)
 expect(document.querySelectorAll('time[datetime="' + new Date(start).toISOString() + '"]')).toHaveLength(2)
 await act(() => vi.advanceTimersByTimeAsync(25000))
 expect(screen.queryByText(stalled)).toBeNull()
 api.getStudioBroadcast.mockResolvedValue(snapshot(106, 100, 30000))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(screen.getAllByText(stalled)).toHaveLength(2)
 api.getStudioBroadcast.mockResolvedValue(snapshot(107, 103, 35000))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(screen.getAllByText(catchingUp)).toHaveLength(2)
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(screen.getAllByText(catchingUp)).toHaveLength(2)
 api.getStudioBroadcast.mockResolvedValue(snapshot(108, 107, 45000))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(document.querySelector('.broadcast-signal')).toHaveAttribute('data-state','live')
})

it('keeps a failed poll separate from a stalled publication until its media evidence ages out', async () => {
 vi.useFakeTimers()
 const start = Date.now()
 const snapshot = (confirmed:number, elapsed:number) => {
  const sample = liveSnapshot(start + elapsed, null)
  return {...sample, broadcast:{...sample.broadcast, binding:view.binding, health:{
   ...sample.broadcast.health, lastConfirmedSequence:confirmed, lastPublishedSequence:-1,
  }}}
 }
 api.getStudioBroadcast.mockResolvedValue(snapshot(100, 0))
 await act(async () => { show() })
 fireEvent.click(screen.getByRole('tab', {name:'Stream health'}))
 fireEvent.click(screen.getByText('Technical details'))
 expect(screen.getByText('No segments yet')).toBeVisible()
 await act(() => vi.advanceTimersByTimeAsync(25000))
 api.getStudioBroadcast.mockResolvedValue(snapshot(103, 30000))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(screen.getAllByText('Receiving media. Viewer publication has stalled.')).toHaveLength(2)
 api.getStudioBroadcast.mockRejectedValue(new Error('offline'))
 await act(() => vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByText(/Showing the last known status/)).toBeVisible()
 expect(screen.getAllByText('Receiving media. Viewer publication has stalled.')).toHaveLength(2)
 await act(() => vi.advanceTimersByTimeAsync(85000))
 expect(screen.getAllByText('No recent stream updates. Check the encoder and viewer playback.')).toHaveLength(2)
})

it('keeps next-stream preparation unavailable while a finished direct input is still reserved',async()=>{
 const source={id:'s1',name:'Main',configured:true,revision:1,directHandoffEnabled:true,directRecordingId:'r1',directInputReleased:false}
 api.listStudioSources.mockResolvedValue([source])
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...view,phase:'processing',archive:{state:'validating',reason:null}},mode:'direct',sourceId:'s1'})
 api.ensureDirectBroadcast=vi.fn()
 const router=createMemoryRouter([{path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>}],{initialEntries:['/content/studio/direct']})
 render(<RouterProvider router={router}/>)
 expect(await screen.findByRole('link',{name:'Manage recording'}, {timeout:5000})).toHaveAttribute('href','/content/recordings/r1')
 expect(screen.queryByRole('button',{name:'Prepare next stream'})).toBeNull()
 expect(screen.getByText('Waiting for the previous upload to finish before receiving a new stream.')).toBeVisible()
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
})

it('hands a read-only direct viewer to the same recording when the broadcast ends',async()=>{
 vi.useFakeTimers()
 const source={id:'s1',name:'Main',configured:true,revision:1,directHandoffEnabled:true,directRecordingId:'r1',directInputReleased:false}
 const live={...view,phase:'live',boundaries:{startSequence:0,endSequenceExclusive:null,revision:2}}
 api.listStudioSources.mockResolvedValue([source])
 api.getStudioBroadcast.mockResolvedValue({broadcast:live,mode:'direct',sourceId:'s1'})
 api.ensureDirectBroadcast=vi.fn()
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>)
 const router=createMemoryRouter([
  {path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>},
  {path:'/content/recordings/:recordingId',element:<p>Recording settings</p>},
 ],{initialEntries:['/content/studio/direct?source=s1']})
 await act(async()=>render(<RouterProvider router={router}/>))
 expect(within(screen.getByRole('region',{name:'Broadcast actions'})).getByRole('heading',{level:1,name:'Live control room'})).toBeVisible()
 api.getStudioBroadcast.mockResolvedValue({broadcast:{...live,phase:'processing',revision:4,archive:{state:'validating',reason:null}},mode:'direct',sourceId:'s1'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(router.state.location.pathname).toBe('/content/recordings/r1')
 expect(screen.getByText('Recording settings')).toBeVisible()
 expect(screen.queryByRole('dialog')).toBeNull()
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
 expect(api.startBroadcast).not.toHaveBeenCalled()
 expect(api.endBroadcast).not.toHaveBeenCalled()
 expect(api.updateBroadcast).not.toHaveBeenCalled()
})

it('lets the operator discard an uncertain save after another tab changes rooms',async()=>{
 vi.useFakeTimers()
 const source={id:'s1',name:'Main',configured:true,revision:1,directHandoffEnabled:true,directRecordingId:'r1',directInputReleased:false}
 api.listStudioSources.mockResolvedValue([source])
 api.getStudioBroadcast.mockResolvedValue({broadcast:view,mode:'direct',sourceId:'s1'})
 api.updateBroadcast.mockRejectedValue(new Error('Response lost'))
 const router=createMemoryRouter([{path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>}],{initialEntries:['/content/studio/direct']})
 await act(async()=>render(<RouterProvider router={router}/>))
 fireEvent.click(screen.getByRole('button',{name:'Edit'}))
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Unsaved draft'}})
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save changes'})))
 api.listStudioSources.mockResolvedValue([{...source,directRecordingId:'next',revision:2}])
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByLabelText('Title')).toHaveValue('Unsaved draft')
 expect(screen.getByRole('button',{name:'Save changes'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Discard changes'})))
 expect(screen.getByRole('button',{name:'Open current stream'})).toBeEnabled()
 expect(api.updateBroadcast).toHaveBeenCalledTimes(1)
})
