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
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');prepared.mockReset().mockResolvedValue(undefined);dirty.mockReset();api={getBroadcastSource:vi.fn().mockResolvedValue(source),getBroadcastStreamKey:vi.fn().mockResolvedValue({configured:false}),setBroadcastSourceTarget:vi.fn().mockResolvedValue({...source,revision:4,targetRecordingId:'r1'})};vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)})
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
 api.getBroadcastSource.mockResolvedValue({...source,inputBusy:true,canRotate:false,targetRecordingId:'other'});show();expect(await screen.findByRole('button',{name:'Prepare broadcast'})).toBeDisabled();expect(screen.getByRole('link',{name:'Open current broadcast'})).toHaveAttribute('href','/content/broadcasts/other');expect(api.setBroadcastSourceTarget).not.toHaveBeenCalled()
})
it('allows selecting a new target when the previous target is idle',async()=>{
 api.getBroadcastSource.mockResolvedValue({...source,targetRecordingId:'previous'});show();fireEvent.click(await screen.findByRole('button',{name:'Prepare broadcast'}));await waitFor(()=>expect(prepared).toHaveBeenCalledOnce())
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
