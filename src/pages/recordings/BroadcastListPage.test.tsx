import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastListPage} from './BroadcastListPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const api={listBroadcasts:vi.fn()}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');api.listBroadcasts.mockResolvedValue({items:[],nextCursor:null});vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
function show(){const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>},{path:'/content/studio/:mode',element:<p>Studio</p>}],{initialEntries:['/content/broadcasts']});render(<RouterProvider router={router}/>);return router}
it('lists archived live events with the same URL and sends reuse to the scheduled editor',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'old',title:'Last service',description:'Welcome',scheduledAt:null,phase:'archived'}],nextCursor:null})
 const router=show();expect(await screen.findByRole('link',{name:'Last service'})).toHaveAttribute('href','/content/broadcasts/old')
 fireEvent.click(screen.getByRole('button',{name:'Reuse details'}));await waitFor(()=>expect(router.state.location.pathname).toBe('/content/studio/scheduled'));expect(router.state.location.search).toBe('?reuse=old')
})
it('keeps the empty state hidden until loading finishes',async()=>{let resolve!:(value:unknown)=>void;api.listBroadcasts.mockImplementation(()=>new Promise(done=>{resolve=done}));show();expect(screen.getByRole('status')).toHaveTextContent('Loading');expect(screen.queryByText('No broadcasts yet.')).toBeNull();resolve({items:[],nextCursor:null});await screen.findByText('No broadcasts yet.')})
it('does not expose Create to read-only staff',async()=>{vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>);show();await screen.findByText('No broadcasts yet.');expect(screen.queryByRole('button',{name:'Create'})).toBeNull()})

it('keeps drafts and active streams out of the replay library',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'draft',title:'Unused direct',phase:'draft'},{recordingId:'active',title:'Active stream',phase:'live'},{recordingId:'replay',title:'Finished stream',phase:'archived'}],nextCursor:null})
 show();await screen.findByRole('link',{name:'Finished stream'});
 expect(screen.queryByText('Unused direct')).toBeNull();expect(screen.queryByText('Active stream')).toBeNull();
 expect(screen.queryByRole('button',{name:'More video options'})).toBeNull();
 expect(screen.getByRole('button',{name:'Settings'})).toBeInTheDocument();
})

it('skips a draft-only page instead of presenting an empty replay library',async()=>{
 api.listBroadcasts.mockResolvedValueOnce({items:[{recordingId:'draft',title:'Hidden draft',phase:'draft'}],nextCursor:'next'}).mockResolvedValueOnce({items:[{recordingId:'replay',title:'Older replay',phase:'archived'}],nextCursor:null})
 show();await screen.findByRole('link',{name:'Older replay'});expect(api.listBroadcasts).toHaveBeenLastCalledWith(expect.objectContaining({cursor:'next'}));
})
