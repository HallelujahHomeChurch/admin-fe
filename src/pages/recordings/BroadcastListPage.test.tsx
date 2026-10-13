import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastListPage} from './BroadcastListPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
let api:{listBroadcasts:ReturnType<typeof vi.fn>;createBroadcast:ReturnType<typeof vi.fn>}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');api={listBroadcasts:vi.fn().mockResolvedValue({items:[],nextCursor:null}),createBroadcast:vi.fn().mockRejectedValueOnce(new Error('Lost')).mockResolvedValue({broadcast:{recordingId:'created'}})};vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)})
it('creates an immediate draft with automatic start defaults and keeps its key after response loss',async()=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>},{path:'/content/broadcasts/:id',element:<p>Control room</p>}],{initialEntries:['/content/broadcasts']});render(<RouterProvider router={router}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Create broadcast'}));fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Worship'}})
 expect(screen.getByText('Create a draft, then review the thumbnail and stream settings before enabling auto-start.')).toBeInTheDocument()
 const create=screen.getByRole('button',{name:'Create broadcast'});fireEvent.click(create);await screen.findByRole('alert');fireEvent.click(create)
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts/created'))
 expect(api.createBroadcast.mock.calls[0][0]).toEqual(api.createBroadcast.mock.calls[1][0]);expect(api.createBroadcast.mock.calls[0][0]).toMatchObject({title:'Worship',scheduledAt:null,policy:{autoStart:true,autoEnd:true,autoPublish:true}})
})
it('does not expose create to read-only staff',async()=>{vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>);const router=createMemoryRouter([{path:'/',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>}]);render(<RouterProvider router={router}/>);await screen.findByText('No broadcasts yet.');expect(screen.queryByRole('button',{name:'Create broadcast'})).toBeNull()})

it('keeps the empty state hidden during loading and allows cancelling an untouched create dialog',async()=>{
 let resolve!:(value:unknown)=>void
 api.listBroadcasts.mockImplementation(()=>new Promise(done=>{resolve=done}))
 const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>}],{initialEntries:['/content/broadcasts']})
 render(<RouterProvider router={router}/>);
 expect(screen.getByRole('status')).toHaveTextContent('Loading');expect(screen.queryByText('No broadcasts yet.')).toBeNull()
 resolve({items:[],nextCursor:null});await screen.findByText('No broadcasts yet.')
 fireEvent.click(screen.getByRole('button',{name:'Create broadcast'}));expect(screen.getByRole('dialog')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect(api.createBroadcast).not.toHaveBeenCalled()
})

it('reuses details with a new identity, defaults thumbnail and no publishing escalation',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'old',title:'Last service',description:'Welcome',scheduledAt:'2026-10-01T01:00:00Z',phase:'archived',policy:{autoStart:true,autoEnd:true,autoPublish:true},cover:{selection:{mode:'custom',uploadId:'old-private-upload'}},binding:{captureId:'old-capture'}}],nextCursor:null})
 api.createBroadcast.mockReset().mockResolvedValue({broadcast:{recordingId:'created'}})
 const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>},{path:'/content/broadcasts/:id',element:<p>Control room</p>}],{initialEntries:['/content/broadcasts']})
 render(<RouterProvider router={router}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Reuse details'}))
 expect(screen.getByLabelText('Title')).toHaveValue('Last service')
 expect(screen.queryByLabelText('Scheduled time')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Create broadcast'}))
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts/created'))
 const input=api.createBroadcast.mock.calls[0][0]
 expect(input).toEqual({operationKey:expect.any(String),title:'Last service',description:'Welcome',scheduledAt:null,policy:{autoStart:false,autoEnd:true,autoPublish:false}})
})

it('requires a valid time in scheduled mode and defaults to manual start',async()=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 api.createBroadcast.mockReset().mockResolvedValue({broadcast:{recordingId:'created'}})
 const router=createMemoryRouter([{path:'/',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>},{path:'/content/broadcasts/:id',element:<p>Control room</p>}]);render(<RouterProvider router={router}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Create broadcast'}));fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Scheduled worship'}})
 fireEvent.click(screen.getByRole('radio',{name:'Schedule for later'}))
 expect(screen.getByRole('button',{name:'Create broadcast'})).toBeDisabled()
 expect(screen.getByLabelText('Auto-start')).not.toBeChecked()
 expect(screen.getByText('Create a draft, then choose a thumbnail and publish the announcement.')).toBeInTheDocument()
 fireEvent.change(screen.getByLabelText('Scheduled time'),{target:{value:'2026-12-01T09:00'}})
 fireEvent.click(screen.getByRole('button',{name:'Create broadcast'}))
 await waitFor(()=>expect(api.createBroadcast).toHaveBeenCalledOnce())
 expect(api.createBroadcast.mock.calls[0][0]).toMatchObject({scheduledAt:new Date('2026-12-01T09:00').toISOString(),policy:{autoStart:false,autoEnd:true,autoPublish:true}})
})
