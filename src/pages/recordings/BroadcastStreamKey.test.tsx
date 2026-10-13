import {fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {BroadcastStreamKey} from './BroadcastStreamKey'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const id='f3db5d0e-978c-431d-a7b1-a808323ba8a1'
const metadata={configured:false,canRotate:true,revision:3,suffix:null}
let api:Record<string,ReturnType<typeof vi.fn>>
const changed=vi.fn(),dirty=vi.fn()
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');changed.mockReset();dirty.mockReset();api={getBroadcastStreamKey:vi.fn().mockResolvedValue(metadata),setBroadcastStreamKey:vi.fn().mockImplementation(async(_id,input)=>({...metadata,configured:true,revision:4,suffix:input.streamKey.slice(-4)}))};vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>);Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue(undefined)}})})
function show(canManage=true){return render(<LocaleProvider><BroadcastStreamKey recordingId={id} revision={3} canManage={canManage} disabled={false} onRevision={changed} onDirtyChange={dirty}/></LocaleProvider>)}
it('generates 32 random bytes, keeps a confirmed secret only in memory and copies it',async()=>{
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'})
 const input=api.setBroadcastStreamKey.mock.calls[0][1]
 expect(input).toMatchObject({expectedRevision:3,operationKey:expect.any(String),streamKey:expect.stringMatching(new RegExp(`^hhc_live_${id}_[A-Za-z0-9_-]{43}$`))})
 expect(screen.getByLabelText('Stream key',{selector:'input'})).toHaveAttribute('type','password')
 fireEvent.click(screen.getByRole('button',{name:'Copy stream key'}));await screen.findByText('Stream key copied')
 expect(navigator.clipboard.writeText).toHaveBeenCalledWith(input.streamKey);expect(changed).toHaveBeenCalledWith(4)
 expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(0)
})
it('retries the exact key, operation and revision after response loss',async()=>{
 api.setBroadcastStreamKey.mockRejectedValueOnce(new Error('Lost'))
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Retry saving key'}));await screen.findByRole('button',{name:'Copy stream key'})
 expect(api.setBroadcastStreamKey.mock.calls[1][1]).toEqual(api.setBroadcastStreamKey.mock.calls[0][1])
})
it('requires confirmation to replace a configured key after reload',async()=>{
 api.getBroadcastStreamKey.mockResolvedValue({...metadata,configured:true,suffix:'ABcd'})
 show();fireEvent.click(await screen.findByRole('button',{name:'Reset stream key'}));expect(api.setBroadcastStreamKey).not.toHaveBeenCalled()
 fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Reset stream key'}));await waitFor(()=>expect(api.setBroadcastStreamKey).toHaveBeenCalledOnce())
})
it.each([false,true])('does not offer key changes when not permitted or already bound (%s)',async canManage=>{
 api.getBroadcastStreamKey.mockResolvedValue({...metadata,configured:true,canRotate:!canManage,suffix:'ABcd'})
 show(canManage);await screen.findByText(/ABcd/);expect(screen.queryByRole('button',{name:'Reset stream key'})).toBeNull()
})
it('clears a rejected intent on revision conflict and requires explicit status reload',async()=>{
 api.setBroadcastStreamKey.mockRejectedValue(new CmsApiError(409,'broadcast_revision_conflict','Changed'))
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Retry saving key'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Reload key status'}));await screen.findByRole('button',{name:'Create stream key'})
 expect(api.setBroadcastStreamKey).toHaveBeenCalledOnce()
})
it('shows a selectable key if clipboard permission is denied',async()=>{
 vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('Denied'))
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));fireEvent.click(await screen.findByRole('button',{name:'Copy stream key'}))
 await screen.findByText('Could not copy. Select the key above and copy it manually.')
 expect(screen.getByLabelText('Stream key',{selector:'input'})).toHaveAttribute('type','text')
 fireEvent.click(screen.getByRole('button',{name:'Hide key'}));expect(screen.getByLabelText('Stream key',{selector:'input'})).toHaveAttribute('type','password')
})
it('does not fabricate an unconfigured key on a failed status read',async()=>{
 api.getBroadcastStreamKey.mockRejectedValueOnce(new Error('Temporary failure'))
 show();await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Create stream key'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Reload key status'}));await screen.findByRole('button',{name:'Create stream key'})
})
it('forgets the secret on unmount and only loads metadata on returning',async()=>{
 const first=show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'});first.unmount()
 api.getBroadcastStreamKey.mockResolvedValue({...metadata,configured:true,revision:4,suffix:'ABcd'})
 show();await screen.findByRole('button',{name:'Reset stream key'});expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull();expect(screen.queryByLabelText('Stream key',{selector:'input'})).toBeNull()
})
it('removes the old copyable key as soon as replacement is submitted',async()=>{
 show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'})
 api.setBroadcastStreamKey.mockRejectedValueOnce(new Error('Lost'))
 fireEvent.click(screen.getByRole('button',{name:'Reset stream key'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Reset stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull()
})
it('discards a local secret when another control room rotates it',async()=>{
 const page=show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'})
 const prior=api.setBroadcastStreamKey.mock.calls[0][1].streamKey
 api.getBroadcastStreamKey.mockResolvedValue({...metadata,configured:true,revision:5,suffix:prior.endsWith('AAAA')?'BBBB':'AAAA'})
 page.rerender(<LocaleProvider><BroadcastStreamKey recordingId={id} revision={5} canManage disabled={false} onRevision={changed} onDirtyChange={dirty}/></LocaleProvider>)
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull())
})
it('does not expose a late saved key after management permissions are removed',async()=>{
 let finish!:(value:unknown)=>void
 api.setBroadcastStreamKey.mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
 const page=show();fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}))
 page.rerender(<LocaleProvider><BroadcastStreamKey recordingId={id} revision={3} canManage={false} disabled={false} onRevision={changed} onDirtyChange={dirty}/></LocaleProvider>)
 const input=api.setBroadcastStreamKey.mock.calls[0][1]
 finish({...metadata,configured:true,revision:4,suffix:input.streamKey.slice(-4)})
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(false))
 expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull();expect(changed).not.toHaveBeenCalled()
})
