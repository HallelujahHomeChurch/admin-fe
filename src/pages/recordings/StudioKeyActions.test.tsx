import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import type {StudioSource} from '@hallelujahhomechurch/hhc-web-client'
import {StudioKeyActions} from './StudioKeyActions'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const api={revealStudioSourceKey:vi.fn(),setStudioSourceKey:vi.fn()},changed=vi.fn(),busy=vi.fn(),copy=vi.fn()
const source={id:'s1',revision:3,name:'Main',canRotate:true} as StudioSource
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.clearAllMocks();api.revealStudioSourceKey.mockResolvedValue({streamKey:'test-only-secret'});Object.defineProperty(navigator,'clipboard',{value:{writeText:copy},configurable:true});copy.mockResolvedValue(undefined);vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)})
function show(){return render(<LocaleProvider><StudioKeyActions source={source} disabled={false} onChanged={changed} onBusyChange={busy}/></LocaleProvider>)}
it('requests a key only on explicit copy and never renders copied plaintext',async()=>{show();expect(api.revealStudioSourceKey).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Copy'}));await screen.findByRole('status');expect(copy).toHaveBeenCalledWith('test-only-secret');expect(screen.queryByDisplayValue('test-only-secret')).toBeNull()})
it('has no reveal control or key field',()=>{show();expect(screen.queryByRole('button',{name:'Show key'})).toBeNull();expect(screen.queryByRole('textbox')).toBeNull()})
it('aborts reveal when leaving the source',async()=>{let finish!:(v:unknown)=>void;api.revealStudioSourceKey.mockImplementation(()=>new Promise(resolve=>finish=resolve));const ui=show();fireEvent.click(screen.getByRole('button',{name:'Copy'}));await waitFor(()=>expect(api.revealStudioSourceKey).toHaveBeenCalled());const signal=api.revealStudioSourceKey.mock.calls[0][1] as AbortSignal;ui.unmount();finish({streamKey:'test-only-secret'});expect(signal.aborted).toBe(true);expect(copy).not.toHaveBeenCalled()})

it('does not restore a pending disclosure after hiding the tab',async()=>{
 let finish!:(v:unknown)=>void;api.revealStudioSourceKey.mockImplementation(()=>new Promise(resolve=>finish=resolve));show();fireEvent.click(screen.getByRole('button',{name:'Copy'}));
 Object.defineProperty(document,'hidden',{value:true,configurable:true});fireEvent(document,new Event('visibilitychange'));
 Object.defineProperty(document,'hidden',{value:false,configurable:true});fireEvent(document,new Event('visibilitychange'));
 finish({streamKey:'test-only-secret'});await waitFor(()=>expect(screen.getByRole('button',{name:'Copy'})).toBeEnabled());expect(copy).not.toHaveBeenCalled();
})
it('retries an uncertain reset with the same key and operation identity',async()=>{
 api.setStudioSourceKey.mockRejectedValueOnce(new Error('lost response')).mockResolvedValueOnce(source);show();
 fireEvent.click(screen.getByRole('button',{name:'Reset key'}));
 const buttons=await screen.findAllByRole('button',{name:'Reset key'});fireEvent.click(buttons[buttons.length-1]);
 await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Reload'}));
 await waitFor(()=>expect(api.setStudioSourceKey).toHaveBeenCalledTimes(2));
 expect(api.setStudioSourceKey.mock.calls[0].slice(0,2)).toEqual(api.setStudioSourceKey.mock.calls[1].slice(0,2));
})
