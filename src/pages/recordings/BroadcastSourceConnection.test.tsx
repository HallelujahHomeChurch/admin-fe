import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {BroadcastSourceConnection} from './BroadcastSourceConnection'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const source={revision:3,configured:true,canRotate:true,suffix:'ABcd',targetRecordingId:null,inputBusy:false}
let api:Record<string,ReturnType<typeof vi.fn>>
const prepared=vi.fn(),dirty=vi.fn()
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');prepared.mockReset().mockResolvedValue(undefined);dirty.mockReset();api={getBroadcastSource:vi.fn().mockResolvedValue(source),getBroadcastStreamKey:vi.fn().mockResolvedValue({configured:false}),getBroadcast:vi.fn().mockImplementation(async recordingId=>({recordingId,revision:1,title:'Prepared service',phase:'draft',announced:false,binding:null,boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'waiting'}})),setBroadcastSourceTarget:vi.fn().mockResolvedValue({...source,revision:4,targetRecordingId:'r1'})};vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)})
afterEach(()=>vi.useRealTimers())
function element(canManage=true,disabled=false,hasBinding=false){return <MemoryRouter><LocaleProvider><BroadcastSourceConnection recordingId="r1" revision={7} canManage={canManage} disabled={disabled} hasBinding={hasBinding} onPrepared={prepared} onDirtyChange={dirty}/></LocaleProvider></MemoryRouter>}
function show(canManage=true,disabled=false,hasBinding=false){return render(element(canManage,disabled,hasBinding))}
it('prepares the exact broadcast with both revisions and does not announce or bind',async()=>{
 show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}))
 expect(await screen.findByText('OBS will send to this broadcast.')).toBeInTheDocument()
 expect(api.setBroadcastSourceTarget).toHaveBeenCalledWith({operationKey:expect.any(String),expectedSourceRevision:3,recordingId:'r1',expectedRevision:7},expect.any(AbortSignal));expect(prepared).toHaveBeenCalledOnce();expect(screen.queryByRole('button',{name:'Prepare broadcast'})).toBeNull()
})
it('retries the same prepare operation after ambiguous failure even when polling confirms the target',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});api.setBroadcastSourceTarget.mockRejectedValueOnce(new Error('Lost'));show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await screen.findByRole('alert')
 api.getBroadcastSource.mockResolvedValue({...source,revision:4,targetRecordingId:'r1'});await act(()=>vi.advanceTimersByTimeAsync(5000))
 fireEvent.click(screen.getByRole('button',{name:'Retry preparing broadcast'}));await waitFor(()=>expect(prepared).toHaveBeenCalledOnce());expect(api.setBroadcastSourceTarget.mock.calls[0][0]).toEqual(api.setBroadcastSourceTarget.mock.calls[1][0])
})
it('blocks another active input and links to the receiving broadcast',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,inputBusy:true,canRotate:false,targetRecordingId:'other'});show();expect(await screen.findByRole('button',{name:'Prepare broadcast'})).toBeDisabled();expect(screen.getByRole('link',{name:/Open current broadcast/})).toHaveAttribute('href','/content/broadcasts/other');expect(api.setBroadcastSourceTarget).not.toHaveBeenCalled()
})
it('allows selecting a new target when the previous target is idle',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'previous'});show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await waitFor(()=>expect(prepared).toHaveBeenCalledOnce())
})
it('allows preparing a new event when the previous receiver was deleted without replacing the key',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,revision:11,targetRecordingId:'deleted'})
 api.getBroadcast.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 api.setBroadcastSourceTarget.mockResolvedValue({...source,revision:12,targetRecordingId:'r1'})
 show();await screen.findByText('The selected receiving broadcast no longer exists.')
 expect(screen.queryByRole('alert')).toBeNull();expect(screen.queryByRole('link',{name:'Open current broadcast'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Prepare broadcast'}))
 await waitFor(()=>expect(prepared).toHaveBeenCalledOnce())
 expect(api.setBroadcastSourceTarget).toHaveBeenCalledWith({operationKey:expect.any(String),expectedSourceRevision:11,recordingId:'r1',expectedRevision:7},expect.any(AbortSignal))
})
it('keeps occupied input blocked even if the receiver returns broadcast_not_found',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'deleted',inputBusy:true,canRotate:false})
 api.getBroadcast.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 show();await screen.findByText('The selected receiving broadcast no longer exists.')
 expect(screen.getByRole('button',{name:'Prepare broadcast'})).toBeDisabled()
 expect(screen.queryByText('Input is available for the next prepared broadcast.')).toBeNull()
 expect(api.setBroadcastSourceTarget).not.toHaveBeenCalled()
})
it.each([new CmsApiError(401,'unauthorized','Denied'),new CmsApiError(403,'forbidden','Denied'),new CmsApiError(404,'not_found','Unknown route'),new CmsApiError(500,'internal_error','Failed'),new Error('Network failure')])('does not treat other receiver failures as available input (%s)',async failure=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other'});api.getBroadcast.mockRejectedValue(failure)
 show();await screen.findByRole('alert');expect(screen.getByRole('button',{name:'Prepare broadcast'})).toBeDisabled()
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull()
})
it('does not treat a missing source endpoint as a deleted receiver',async()=>{
 api.getBroadcastSource.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 show();await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Prepare broadcast'})).toBeNull()
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull()
})
it('does not treat a missing current event key endpoint as a deleted receiver',async()=>{
 api.getBroadcastStreamKey.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 show();await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Prepare broadcast'})).toBeNull()
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull()
})
it('continues polling after a deleted receiver and adopts another Console destination',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true})
 api.getBroadcastSource.mockResolvedValue({...source,revision:11,targetRecordingId:'deleted'})
 api.getBroadcast.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 show();await screen.findByText('The selected receiving broadcast no longer exists.')
 api.getBroadcastSource.mockResolvedValue({...source,revision:12,targetRecordingId:'other'})
 api.getBroadcast.mockResolvedValue({recordingId:'other',revision:4,title:'Next service',phase:'draft',announced:false,binding:null,boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'waiting'}})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(await screen.findByText('Next service')).toBeInTheDocument()
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull()
 expect(screen.queryByRole('alert')).toBeNull()
})
it('does not apply a late deleted-target result to a newly prepared event',async()=>{
 let fail!:(error:Error)=>void
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'deleted'})
 api.getBroadcast.mockImplementation(()=>new Promise((_,reject)=>{fail=reject}))
 show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}))
 await screen.findByText('OBS will send to this broadcast.')
 await act(async()=>fail(new CmsApiError(404,'broadcast_not_found','Missing')))
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull()
 expect(screen.queryByRole('alert')).toBeNull()
 expect(screen.getByRole('link',{name:'Open current broadcast'})).toHaveAttribute('href','/content/broadcasts/r1')
})
it('keeps configured legacy event keys out of the normal reusable flow',async()=>{
 api.getBroadcastStreamKey.mockResolvedValue({configured:true,canRotate:true,revision:7,suffix:'K1ab'});show();await screen.findByText(/older event key/);expect(await screen.findByRole('button',{name:'Reset stream key'})).toBeEnabled();expect(screen.queryByRole('button',{name:'Prepare broadcast'})).toBeNull();expect(api.setBroadcastSourceTarget).not.toHaveBeenCalled()
})
it.each([{canManage:false,disabled:false},{canManage:true,disabled:true}])('does not mutate without permission or while the event is locked ($canManage/$disabled)',async({canManage,disabled})=>{
 show(canManage,disabled);await screen.findByText('No broadcast is selected for OBS.');const button=screen.queryByRole('button',{name:'Prepare broadcast'});if(canManage)expect(button).toBeDisabled();else expect(button).toBeNull();expect(api.setBroadcastSourceTarget).not.toHaveBeenCalled()
})
it('requires a configured reusable key without generating one automatically',async()=>{api.getBroadcastSource.mockResolvedValue({...source,configured:false});show();expect(await screen.findByRole('button',{name:'Prepare broadcast'})).toBeDisabled();expect(screen.getByText(/Set up the OBS stream key/)).toBeInTheDocument()})
it('requires explicit refresh after a revision conflict and then uses fresh revisions',async()=>{
 api.setBroadcastSourceTarget.mockRejectedValueOnce(new CmsApiError(412,'broadcast_revision_conflict','Changed'));show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Retry preparing broadcast'})).toBeNull()
 api.getBroadcastSource.mockResolvedValue({...source,revision:5});fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await waitFor(()=>expect(screen.getByRole('button',{name:'Prepare broadcast'})).toBeEnabled());fireEvent.click(screen.getByRole('button',{name:'Prepare broadcast'}));await waitFor(()=>expect(prepared).toHaveBeenCalledOnce());expect(api.setBroadcastSourceTarget.mock.calls[1][0].expectedSourceRevision).toBe(5)
})
it('does not refresh the parent from a late result after permission loss',async()=>{
 let finish!:(value:unknown)=>void;api.setBroadcastSourceTarget.mockImplementation(()=>new Promise(resolve=>{finish=resolve}));const page=show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));page.rerender(element(false));await act(async()=>finish({...source,revision:4,targetRecordingId:'r1'}));expect(prepared).not.toHaveBeenCalled();expect(dirty).toHaveBeenLastCalledWith(false)
})

it('retries only the read refresh after an accepted target update',async()=>{
 prepared.mockRejectedValueOnce(new Error('Read failed')).mockResolvedValue(undefined)
 show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await screen.findByText('OBS is prepared. Reload this broadcast to update its status.')
 expect(api.setBroadcastSourceTarget).toHaveBeenCalledOnce();expect(screen.queryByRole('button',{name:'Retry preparing broadcast'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await waitFor(()=>expect(prepared).toHaveBeenCalledTimes(2));expect(api.setBroadcastSourceTarget).toHaveBeenCalledOnce();expect(screen.queryByRole('alert')).toBeNull()
})

it.each([null,'other'])('keeps a bound unkeyed event on its existing OBS connection when reusable target is %s',async targetRecordingId=>{
 api.getBroadcastSource.mockResolvedValue({...source,configured:targetRecordingId!==null,targetRecordingId})
 show(true,false,true);await screen.findByText('This broadcast already has an OBS connection. Keep its existing settings.')
 expect(screen.queryByText('No broadcast is selected for OBS.')).toBeNull();expect(screen.queryByText(/Set up the OBS stream key/)).toBeNull();expect(screen.queryByRole('button',{name:'Prepare broadcast'})).toBeNull();expect(screen.queryByRole('link',{name:'Open current broadcast'})).toBeNull();expect(api.setBroadcastSourceTarget).not.toHaveBeenCalled()
})
it('continues showing the selected reusable destination after its OBS capture binds',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'r1',inputBusy:true,canRotate:false});show(true,true,true)
 await screen.findByText('OBS will send to this broadcast.');expect(screen.queryByText(/already has an OBS connection/)).toBeNull();expect(screen.queryByRole('button',{name:'Prepare broadcast'})).toBeNull()
})

it('replays the accepted immutable intent after OBS binds before the lost response is retried',async()=>{
 api.setBroadcastSourceTarget.mockRejectedValueOnce(new Error('Lost response'))
 const page=show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await screen.findByRole('alert')
 const original=api.setBroadcastSourceTarget.mock.calls[0][0]
 page.rerender(element(true,true,true))
 expect(screen.getByRole('button',{name:'Retry preparing broadcast'})).toBeEnabled()
 fireEvent.click(screen.getByRole('button',{name:'Retry preparing broadcast'}));await waitFor(()=>expect(prepared).toHaveBeenCalledOnce())
 expect(api.setBroadcastSourceTarget.mock.calls[1][0]).toEqual(original);expect(api.setBroadcastSourceTarget).toHaveBeenCalledTimes(2)
})

it('does not turn a forgotten intent into a new target operation after permission returns',async()=>{
 api.setBroadcastSourceTarget.mockRejectedValueOnce(new Error('Lost'));const page=show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await screen.findByRole('button',{name:'Retry preparing broadcast'})
 page.rerender(element(false));page.rerender(element(true));expect(screen.queryByRole('button',{name:'Retry preparing broadcast'})).toBeNull();expect(screen.getByRole('button',{name:'Prepare broadcast'})).toBeDisabled()
 api.getBroadcastSource.mockResolvedValue({...source,revision:4,targetRecordingId:'r1'});fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await screen.findByText('OBS will send to this broadcast.');expect(api.setBroadcastSourceTarget).toHaveBeenCalledOnce()
})

it('identifies the receiving event and separates its signal from public state',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other',inputBusy:true,canRotate:false})
 api.getBroadcast=vi.fn().mockResolvedValue({recordingId:'other',revision:5,title:'Sunday worship',phase:'preview',announced:true,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'healthy'}})
 show();const target=await screen.findByRole('link',{name:/Open current broadcast.*Sunday worship/})
 expect(target).toHaveAttribute('href','/content/broadcasts/other')
 expect(screen.getByText('Stream connected')).toBeInTheDocument()
 expect(screen.getByText('Announced; waiting to go live')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Prepare broadcast'})).toBeDisabled()
})

it('shows a prepared future event as private even with a healthy signal',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'r1',inputBusy:true,canRotate:false})
 api.getBroadcast=vi.fn().mockResolvedValue({recordingId:'r1',revision:7,title:'Tomorrow service',phase:'preview',announced:false,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'healthy'}})
 show();await screen.findByText('Tomorrow service');expect(screen.getByText('Not announced')).toBeInTheDocument();expect(screen.queryByText('Live for members')).toBeNull()
})

it('allows a slow target read to finish instead of aborting it on every source poll',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true})
 api.getBroadcastSource.mockImplementation(async()=>({...source,targetRecordingId:'other'}))
 api.getBroadcast.mockImplementation(()=>new Promise(resolve=>setTimeout(()=>resolve({recordingId:'other',revision:5,title:'Slow service',phase:'preview',announced:true,binding:null,boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'waiting'}}),6000)))
 show();await screen.findByRole('button',{name:'Prepare broadcast'})
 await act(()=>vi.advanceTimersByTimeAsync(5000));await act(()=>vi.advanceTimersByTimeAsync(1000));expect(screen.getByText('Slow service')).toBeInTheDocument()
})

it('does not display a late read for the previous target after preparing this event',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});let finish!:(value:unknown)=>void
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other'})
 api.getBroadcast.mockImplementation((id:string)=>id==='other'?new Promise(resolve=>{finish=resolve}):Promise.resolve({recordingId:'r1',revision:8,title:'New receiver',phase:'draft',announced:false,binding:null,boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'waiting'}}))
 show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await screen.findByText('OBS will send to this broadcast.')
 api.getBroadcastSource.mockResolvedValue({...source,revision:4,targetRecordingId:'r1'})
 await act(async()=>finish({recordingId:'other',revision:5,title:'Old receiver',phase:'preview',announced:true,binding:null,boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'healthy'}}))
 expect(screen.queryByText('Old receiver')).toBeNull();expect(screen.getByRole('link',{name:'Open current broadcast'})).toHaveAttribute('href','/content/broadcasts/r1')
 await act(()=>vi.advanceTimersByTimeAsync(5000));expect(await screen.findByText('New receiver')).toBeInTheDocument()
})

it('clears healthy/public claims after a failed target read and recovers with explicit reload',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other',inputBusy:true,canRotate:false})
 const view={recordingId:'other',revision:5,title:'Current receiver',phase:'live',announced:true,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:0,endSequenceExclusive:null},health:{state:'healthy'}}
 api.getBroadcast.mockResolvedValue(view);show();await screen.findByText('Live for members')
 api.getBroadcast.mockRejectedValue(new CmsApiError(503,'unavailable','Temporary failure'))
 await act(()=>vi.advanceTimersByTimeAsync(5000));await screen.findByText('Could not confirm the receiving broadcast. Its signal and public state are unknown.')
 expect(screen.queryByText('Stream connected')).toBeNull();expect(screen.queryByText('Live for members')).toBeNull()
 api.getBroadcast.mockResolvedValue({...view,revision:6,health:{state:'recovering'}})
 fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await screen.findByText('Reconnecting');expect(screen.queryByRole('alert')).toBeNull()
})

it('identifies a sealed previous event as released instead of currently receiving',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other'})
 api.getBroadcast.mockResolvedValue({recordingId:'other',revision:9,title:'Previous service',phase:'processing',announced:true,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:0,endSequenceExclusive:10},health:{state:'healthy'},archive:{state:'ready'}})
 show();await screen.findByText('Previous service');expect(screen.getByText(/Previous receiving broadcast/)).toBeInTheDocument();expect(screen.getByText('Input is available for the next prepared broadcast.')).toBeInTheDocument();expect(screen.getByText('Broadcast ended')).toBeInTheDocument();expect(screen.queryByText('Stream connected')).toBeNull();expect(screen.getByRole('button',{name:'Prepare broadcast'})).toBeEnabled()
})

it.each([{phase:'processing',archive:'none'}, {phase:'processing',archive:'published'}, {phase:'failed',archive:'none'}])('never treats $phase/$archive as waiting to open or still published',async({phase,archive})=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other',inputBusy:true,canRotate:false})
 api.getBroadcast.mockResolvedValue({recordingId:'other',revision:10,title:'Closed service',phase,announced:true,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:0,endSequenceExclusive:null},health:{state:'interrupted'},archive:{state:archive}})
 show();await screen.findByText('Closed service');expect(screen.queryByText('Announced; waiting to go live')).toBeNull();expect(screen.queryByText('Recording published')).toBeNull();expect(screen.getByText('Viewing unavailable')).toBeInTheDocument()
})

it('does not infer released input when OBS binds between the source and event reads',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'other'})
 api.getBroadcast.mockResolvedValue({recordingId:'other',revision:4,title:'Newly bound',phase:'preview',announced:true,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'healthy'}})
 show();await screen.findByText('Newly bound');expect(screen.queryByText(/Previous receiving broadcast/)).toBeNull();expect(screen.queryByText('Input is available for the next prepared broadcast.')).toBeNull();expect(screen.getByText('Stream connected')).toBeInTheDocument()
})
