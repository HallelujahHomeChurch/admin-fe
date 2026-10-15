import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {BroadcastSourceKey} from './BroadcastSourceKey'
import {MemoryRouter} from 'react-router-dom'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const metadata={configured:false,canRotate:true,revision:3,suffix:null,targetRecordingId:null}
let api:Record<string,ReturnType<typeof vi.fn>>
const dirty=vi.fn()
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');dirty.mockReset();api={getBroadcastSource:vi.fn().mockResolvedValue(metadata),setBroadcastSourceStreamKey:vi.fn().mockImplementation(async(input)=>({...metadata,configured:true,revision:4,suffix:input.streamKey.slice(-4)}))};vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>);Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue(undefined)}})})
afterEach(()=>vi.useRealTimers())
function show(canManage=true){return render(<LocaleProvider><BroadcastSourceKey canManage={canManage} onDirtyChange={dirty}/></LocaleProvider>)}
it('generates 32 random bytes, keeps a confirmed secret only in memory and copies it',async()=>{
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'})
 const input=api.setBroadcastSourceStreamKey.mock.calls[0][0]
 expect(input).toMatchObject({expectedSourceRevision:3,operationKey:expect.any(String),streamKey:expect.stringMatching(new RegExp('^hhc_stream_[A-Za-z0-9_-]{43}$'))})
 expect(screen.getByLabelText('OBS stream key',{selector:'input'})).toHaveAttribute('type','password')
 fireEvent.click(screen.getByRole('button',{name:'Copy stream key'}));await screen.findByText('Stream key copied')
 expect(navigator.clipboard.writeText).toHaveBeenCalledWith(input.streamKey)
 expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(0)
})
it('retries the exact key, operation and revision after response loss',async()=>{
 api.setBroadcastSourceStreamKey.mockRejectedValueOnce(new Error('Lost'))
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Retry saving key'}));await screen.findByRole('button',{name:'Copy stream key'})
 expect(api.setBroadcastSourceStreamKey.mock.calls[1][0]).toEqual(api.setBroadcastSourceStreamKey.mock.calls[0][0])
})
it('requires confirmation to replace a configured key after reload',async()=>{
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,suffix:'ABcd'})
 show();fireEvent.click(await screen.findByRole('button',{name:'Reset stream key'}));expect(api.setBroadcastSourceStreamKey).not.toHaveBeenCalled()
 fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Reset stream key'}));await waitFor(()=>expect(api.setBroadcastSourceStreamKey).toHaveBeenCalledOnce())
})
it.each([false,true])('does not offer key changes when not permitted or already bound (%s)',async canManage=>{
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,canRotate:!canManage,suffix:'ABcd'})
 show(canManage);await screen.findByText(/ABcd/);expect(screen.queryByRole('button',{name:'Reset stream key'})).toBeNull()
})
it('clears a rejected intent on revision conflict and requires explicit status reload',async()=>{
 api.setBroadcastSourceStreamKey.mockRejectedValue(new CmsApiError(409,'broadcast_source_revision_conflict','Changed'))
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Retry saving key'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await screen.findByRole('button',{name:'Create stream key'})
 expect(api.setBroadcastSourceStreamKey).toHaveBeenCalledOnce()
})
it('shows a selectable key if clipboard permission is denied',async()=>{
 vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('Denied'))
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));fireEvent.click(await screen.findByRole('button',{name:'Copy stream key'}))
 await screen.findByText('Could not copy. Select the key above and copy it manually.')
 expect(screen.getByLabelText('OBS stream key',{selector:'input'})).toHaveAttribute('type','text')
 fireEvent.click(screen.getByRole('button',{name:'Hide key'}));expect(screen.getByLabelText('OBS stream key',{selector:'input'})).toHaveAttribute('type','password')
})
it('does not fabricate an unconfigured key on a failed status read',async()=>{
 api.getBroadcastSource.mockRejectedValueOnce(new Error('Temporary failure'))
 show();await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Create stream key'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await screen.findByRole('button',{name:'Create stream key'})
})
it('forgets the secret on unmount and only loads metadata on returning',async()=>{
 const first=show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'});first.unmount()
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,revision:4,suffix:'ABcd'})
 show();await screen.findByRole('button',{name:'Reset stream key'});expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull();expect(screen.queryByLabelText('OBS stream key',{selector:'input'})).toBeNull()
})
it('removes the old copyable key as soon as replacement is submitted',async()=>{
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'})
 api.setBroadcastSourceStreamKey.mockRejectedValueOnce(new Error('Lost'))
 fireEvent.click(screen.getByRole('button',{name:'Reset stream key'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Reset stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull()
})
it('discards a local secret when another control room rotates it',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'})
 const prior=api.setBroadcastSourceStreamKey.mock.calls[0][0].streamKey
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,revision:5,suffix:prior.endsWith('AAAA')?'BBBB':'AAAA'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull())
})
it('does not expose a late saved key after management permissions are removed',async()=>{
 let finish!:(value:unknown)=>void
 api.setBroadcastSourceStreamKey.mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
 const page=show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}))
 page.rerender(<LocaleProvider><BroadcastSourceKey canManage={false} onDirtyChange={dirty}/></LocaleProvider>)
 const input=api.setBroadcastSourceStreamKey.mock.calls[0][0]
 finish({...metadata,configured:true,revision:4,suffix:input.streamKey.slice(-4)})
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(false))
 expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull()
})

it('does not require resetting a stored OBS key after reload',async()=>{api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,suffix:'ABcd'});show();expect(await screen.findByText('If OBS already has the key, no action is needed. Reset it only if you need a new copy.')).toBeInTheDocument();expect(api.setBroadcastSourceStreamKey).not.toHaveBeenCalled()})

it('requires fresh status after permission loss instead of generating a new retry key',async()=>{
 api.setBroadcastSourceStreamKey.mockRejectedValueOnce(new Error('Lost'));const page=show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Retry saving key'})
 page.rerender(<LocaleProvider><BroadcastSourceKey canManage={false} onDirtyChange={dirty}/></LocaleProvider>);page.rerender(<LocaleProvider><BroadcastSourceKey canManage onDirtyChange={dirty}/></LocaleProvider>)
 expect(screen.queryByRole('button',{name:'Retry saving key'})).toBeNull();expect(screen.queryByRole('button',{name:'Create stream key'})).toBeNull()
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,revision:4,suffix:'ABcd'});fireEvent.click(screen.getByRole('button',{name:'Reload connection'}));await screen.findByRole('button',{name:'Reset stream key'});expect(api.setBroadcastSourceStreamKey).toHaveBeenCalledOnce()
})

it('shows the named receiver and its private signal state in reusable key settings',async()=>{
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,targetRecordingId:'current',inputBusy:true,canRotate:false,suffix:'ABcd'})
 api.getBroadcast=vi.fn().mockResolvedValue({recordingId:'current',revision:3,title:'Current worship',phase:'preview',announced:false,binding:{captureId:'capture',epoch:1},boundaries:{startSequence:null,endSequenceExclusive:null},health:{state:'healthy'}})
 render(<MemoryRouter><LocaleProvider><BroadcastSourceKey canManage onDirtyChange={dirty}/></LocaleProvider></MemoryRouter>)
 expect(await screen.findByRole('link',{name:/Open current broadcast.*Current worship/})).toHaveAttribute('href','/content/broadcasts/current')
 expect(screen.getByText('Stream connected')).toBeInTheDocument();expect(screen.getByText('Not announced')).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Reset stream key'})).toBeNull()
})
it('keeps reusable key metadata available when its previous receiving event was deleted',async()=>{
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,revision:11,targetRecordingId:'deleted',inputBusy:false,suffix:'ABcd'})
 api.getBroadcast=vi.fn().mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 render(<MemoryRouter><LocaleProvider><BroadcastSourceKey canManage onDirtyChange={dirty}/></LocaleProvider></MemoryRouter>)
 await screen.findByText('The selected receiving broadcast no longer exists.')
 expect(screen.getByText(/OBS key configured.*ABcd/)).toBeInTheDocument();expect(screen.queryByRole('alert')).toBeNull()
 expect(screen.queryByRole('link',{name:'Open current broadcast'})).toBeNull();expect(api.setBroadcastSourceStreamKey).not.toHaveBeenCalled()
})
it('continues refreshing key metadata after a deleted target is cleared',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true})
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,revision:11,targetRecordingId:'deleted',inputBusy:false,suffix:'ABcd'})
 api.getBroadcast=vi.fn().mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 render(<MemoryRouter><LocaleProvider><BroadcastSourceKey canManage onDirtyChange={dirty}/></LocaleProvider></MemoryRouter>)
 await screen.findByText('The selected receiving broadcast no longer exists.')
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,revision:12,targetRecordingId:null,inputBusy:false,suffix:'ABcd'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(await screen.findByText('No broadcast is selected for OBS.')).toBeInTheDocument()
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull();expect(screen.queryByRole('alert')).toBeNull()
 expect(api.setBroadcastSourceStreamKey).not.toHaveBeenCalled()
})
it.each([new CmsApiError(401,'unauthorized','Denied'),new CmsApiError(403,'forbidden','Denied'),new CmsApiError(404,'not_found','Unknown route'),new CmsApiError(500,'internal_error','Failed'),new Error('Network failure')])('keeps other receiver errors explicit in key settings (%s)',async failure=>{
 api.getBroadcastSource.mockResolvedValue({...metadata,configured:true,targetRecordingId:'other',suffix:'ABcd'})
 api.getBroadcast=vi.fn().mockRejectedValue(failure)
 render(<MemoryRouter><LocaleProvider><BroadcastSourceKey canManage onDirtyChange={dirty}/></LocaleProvider></MemoryRouter>)
 await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Reset stream key'})).toBeNull()
 expect(screen.queryByText('The selected receiving broadcast no longer exists.')).toBeNull()
})
