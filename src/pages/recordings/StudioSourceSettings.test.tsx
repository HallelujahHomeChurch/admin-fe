import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {StudioSourceSettings} from './StudioSourceSettings'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const source={id:'s1',name:'Main',configured:true,revision:3,suffix:'last',inputBusy:true,canRotate:false,targetRecordingId:'target'}
const api={getBroadcast:vi.fn(),listStudioSources:vi.fn(),createStudioSource:vi.fn(),renameStudioSource:vi.fn()}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.resetAllMocks();api.listStudioSources.mockResolvedValue([source]);api.getBroadcast.mockResolvedValue({recordingId:'target',title:'Sunday service',phase:'draft'});vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)})
async function show(){render(<MemoryRouter><LocaleProvider><StudioSourceSettings/></LocaleProvider></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Stream keys'}));await screen.findByText('Main')}
it('shows the receiving target and prevents rotating or deleting occupied inputs',async()=>{await show();expect(await screen.findByRole('link',{name:'Receiving stream: Sunday service'})).toHaveAttribute('href','/content/broadcasts/target');expect(screen.getByRole('button',{name:'Reset key'})).toBeDisabled();expect(screen.getByRole('button',{name:'Delete'})).toBeDisabled()})
it('renames a source without generating or replacing its key',async()=>{api.renameStudioSource.mockResolvedValue({...source,name:'Hall'});await show();fireEvent.click(screen.getByRole('button',{name:'Rename'}));fireEvent.change(screen.getAllByLabelText('Name')[0],{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'Save'}));await waitFor(()=>expect(api.renameStudioSource).toHaveBeenCalledOnce());expect(api.renameStudioSource.mock.calls[0][1]).toMatchObject({expectedRevision:3,name:'Hall'});expect(api.renameStudioSource.mock.calls[0][1]).not.toHaveProperty('streamKey')})
it('retries uncertain key creation with the same key and operation without allowing another action',async()=>{api.createStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({id:'s2'});await show();fireEvent.click(screen.getByRole('button',{name:'New stream key'}));fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'Create'}));await screen.findByRole('alert');expect(screen.getByRole('button',{name:'Create'})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(api.createStudioSource).toHaveBeenCalledTimes(2));expect(api.createStudioSource.mock.calls[0][0]).toEqual(api.createStudioSource.mock.calls[1][0]);expect(await screen.findByText('Stream key created')).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Cancel'})).toBeNull();expect(screen.queryByLabelText('Stream key')).toBeNull()})
it('blocks target and router navigation while a key response is uncertain',async()=>{
 api.createStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({id:'s2'})
 const {createMemoryRouter,RouterProvider}=await import('react-router-dom')
 const {useState}=await import('react')
 const {useUnsavedChanges}=await import('../../lib/use-unsaved-changes')
 function Guarded(){const [busy,setBusy]=useState(false);const guard=useUnsavedChanges(false,busy);return <>{guard.dialog}<StudioSourceSettings onBusyChange={setBusy}/></>}
 const router=createMemoryRouter([{path:'/',element:<LocaleProvider><Guarded/></LocaleProvider>},{path:'/content/broadcasts/target',element:<p>Target</p>}])
 render(<RouterProvider router={router}/>);fireEvent.click(screen.getByRole('button',{name:'Stream keys'}));await screen.findByText('Main')
 fireEvent.click(screen.getByRole('button',{name:'New stream key'}));fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'Create'}));await screen.findByRole('alert')
 expect(screen.queryByRole('link',{name:'Receiving stream: Sunday service'})).toBeNull();expect(router.state.location.pathname).toBe('/')
 await router.navigate('/content/broadcasts/target');expect(router.state.location.pathname).toBe('/')
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(api.createStudioSource).toHaveBeenCalledTimes(2));expect(api.createStudioSource.mock.calls[0][0]).toEqual(api.createStudioSource.mock.calls[1][0])
})

it('notifies the control room only after a confirmed source mutation',async()=>{
 const changed=vi.fn();api.createStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({id:'s2'})
 render(<MemoryRouter><LocaleProvider><StudioSourceSettings onChanged={changed}/></LocaleProvider></MemoryRouter>)
 fireEvent.click(screen.getByRole('button',{name:'Stream keys'}));await screen.findByText('Main')
 fireEvent.click(screen.getByRole('button',{name:'New stream key'}));fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'Create'}));await screen.findByRole('alert');expect(changed).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(changed).toHaveBeenCalledOnce())
})

it.each([new Error('offline'),new Error('unauthorized')])('keeps target read failures unavailable instead of prepared or idle',async failure=>{
 api.listStudioSources.mockResolvedValue([{...source,inputBusy:false}]);api.getBroadcast.mockRejectedValue(failure)
 await show();await screen.findByText('Receiving status unavailable')
 expect(screen.queryByText('Prepared to receive')).toBeNull();expect(screen.queryByText('No receiving stream assigned')).toBeNull();expect(screen.queryByText(/target/)).toBeNull()
})
it('shows the confirmed target phase rather than assuming a reservation is prepared',async()=>{
 api.listStudioSources.mockResolvedValue([{...source,inputBusy:false}]);api.getBroadcast.mockResolvedValue({recordingId:'target',title:'Sunday service',phase:'archived'})
 await show();await screen.findByText('Archived');expect(screen.getByRole('link',{name:'Receiving stream: Sunday service'})).toBeInTheDocument()
})
it('does not present list failure as an empty key list',async()=>{
 api.listStudioSources.mockRejectedValue(new Error('offline'))
 render(<MemoryRouter><LocaleProvider><StudioSourceSettings/></LocaleProvider></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Stream keys'}))
 await screen.findByRole('alert');expect(screen.queryByText('No stream keys yet')).toBeNull()
})
it('opens a dedicated creation form without loading or empty list messaging',async()=>{
 render(<MemoryRouter><LocaleProvider><StudioSourceSettings trigger={open=><button onClick={()=>open(true)}>Add key</button>}/></LocaleProvider></MemoryRouter>)
 fireEvent.click(screen.getByRole('button',{name:'Add key'}));await screen.findByLabelText('Name')
 expect(api.listStudioSources).not.toHaveBeenCalled();expect(screen.queryByText('No stream keys yet')).toBeNull()
 expect(screen.getByRole('button',{name:'Create'}).closest('footer')).not.toBeNull()
})
