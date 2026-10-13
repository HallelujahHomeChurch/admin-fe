import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {BroadcastSourceSettings} from './BroadcastSourceSettings'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
let source={revision:1,configured:false,suffix:null as string|null,canRotate:true,inputBusy:false,targetRecordingId:null}
let api:Record<string,ReturnType<typeof vi.fn>>
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');source={...source,revision:1,configured:false,suffix:null};api={getBroadcastSource:vi.fn().mockImplementation(async()=>source),setBroadcastSourceStreamKey:vi.fn().mockImplementation(async input=>{source={...source,revision:2,configured:true,suffix:input.streamKey.slice(-4)};return source})};vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
function show(){return render(<LocaleProvider><BroadcastSourceSettings onDirtyChange={vi.fn()} confirmDiscard={action=>action()}/></LocaleProvider>)}
it('forgets the full key when the dialog closes and leaves the OBS configuration intact',async()=>{
 show();fireEvent.click(screen.getByRole('button',{name:'OBS connection'}));fireEvent.click(await screen.findByRole('button',{name:'Create stream key'}));await screen.findByRole('button',{name:'Copy stream key'});fireEvent.click(screen.getByRole('button',{name:'Cancel'}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());fireEvent.click(screen.getByRole('button',{name:'OBS connection'}));await screen.findByText(/If OBS already has the key/);expect(screen.queryByRole('button',{name:'Copy stream key'})).toBeNull();expect(api.setBroadcastSourceStreamKey).toHaveBeenCalledOnce()
})
it('shows connection information without allowing read-only staff to create a key',async()=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>);show();fireEvent.click(screen.getByRole('button',{name:'OBS connection'}));await screen.findByText('Create a key and save it in the HHC panel in OBS.');expect(screen.queryByRole('button',{name:'Create stream key'})).toBeNull()
})
