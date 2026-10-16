import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {StudioSourceSettings} from './StudioSourceSettings'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const source={id:'s1',name:'Main',configured:true,revision:3,suffix:'last',inputBusy:true,canRotate:false,targetRecordingId:'target'}
const api={listStudioSources:vi.fn(),createStudioSource:vi.fn(),renameStudioSource:vi.fn()}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.resetAllMocks();api.listStudioSources.mockResolvedValue([source]);vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)})
async function show(){render(<MemoryRouter><LocaleProvider><StudioSourceSettings/></LocaleProvider></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Stream keys'}));await screen.findByText('Main')}
it('shows the receiving target and prevents rotating or deleting occupied inputs',async()=>{await show();expect(screen.getByRole('link',{name:'Receiving stream: target'})).toHaveAttribute('href','/content/broadcasts/target');expect(screen.getByRole('button',{name:'Reset key'})).toBeDisabled();expect(screen.getByRole('button',{name:'Delete'})).toBeDisabled()})
it('renames a source without generating or replacing its key',async()=>{api.renameStudioSource.mockResolvedValue({...source,name:'Hall'});await show();fireEvent.click(screen.getByRole('button',{name:'Rename'}));fireEvent.change(screen.getAllByLabelText('Name')[0],{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'Save'}));await waitFor(()=>expect(api.renameStudioSource).toHaveBeenCalledOnce());expect(api.renameStudioSource.mock.calls[0][1]).toMatchObject({expectedRevision:3,name:'Hall'});expect(api.renameStudioSource.mock.calls[0][1]).not.toHaveProperty('streamKey')})
it('retries uncertain key creation with the same key and operation without allowing another action',async()=>{api.createStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({id:'s2'});await show();fireEvent.click(screen.getByRole('button',{name:'New stream key'}));fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'New stream key'}));await screen.findByRole('alert');expect(screen.getByRole('button',{name:'New stream key'})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(api.createStudioSource).toHaveBeenCalledTimes(2));expect(api.createStudioSource.mock.calls[0][0]).toEqual(api.createStudioSource.mock.calls[1][0]);expect(screen.getByLabelText('Stream key')).toHaveAttribute('type','password')})
it('blocks target and router navigation while a key response is uncertain',async()=>{
 api.createStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({id:'s2'})
 const {createMemoryRouter,RouterProvider}=await import('react-router-dom')
 const {useState}=await import('react')
 const {useUnsavedChanges}=await import('../../lib/use-unsaved-changes')
 function Guarded(){const [busy,setBusy]=useState(false);const guard=useUnsavedChanges(false,busy);return <>{guard.dialog}<StudioSourceSettings onBusyChange={setBusy}/></>}
 const router=createMemoryRouter([{path:'/',element:<LocaleProvider><Guarded/></LocaleProvider>},{path:'/content/broadcasts/target',element:<p>Target</p>}])
 render(<RouterProvider router={router}/>);fireEvent.click(screen.getByRole('button',{name:'Stream keys'}));await screen.findByText('Main')
 fireEvent.click(screen.getByRole('button',{name:'New stream key'}));fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'New stream key'}));await screen.findByRole('alert')
 expect(screen.queryByRole('link',{name:'Receiving stream: target'})).toBeNull();expect(router.state.location.pathname).toBe('/')
 await router.navigate('/content/broadcasts/target');expect(router.state.location.pathname).toBe('/')
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(api.createStudioSource).toHaveBeenCalledTimes(2));expect(api.createStudioSource.mock.calls[0][0]).toEqual(api.createStudioSource.mock.calls[1][0])
})

it('notifies the control room only after a confirmed source mutation',async()=>{
 const changed=vi.fn();api.createStudioSource.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({id:'s2'})
 render(<MemoryRouter><LocaleProvider><StudioSourceSettings onChanged={changed}/></LocaleProvider></MemoryRouter>)
 fireEvent.click(screen.getByRole('button',{name:'Stream keys'}));await screen.findByText('Main')
 fireEvent.click(screen.getByRole('button',{name:'New stream key'}));fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Hall'}});fireEvent.click(screen.getByRole('button',{name:'New stream key'}));await screen.findByRole('alert');expect(changed).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));await waitFor(()=>expect(changed).toHaveBeenCalledOnce())
})
