import {render,screen,waitFor,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter} from 'react-router-dom'
import {it,expect,vi} from 'vitest'
import {AppLayout} from './AppLayout'
import {useAuth} from '../auth/auth-context'
vi.mock('../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('../preferences/locale-context',()=>({useLocale:()=>({locale:'en',setLocale:vi.fn(),messages:{brand:'Admin',memberVideos:'Member videos',websiteContent:'Website content',liveBroadcasts:'Live',liveControlRoom:'Live control room',accountMenu:'Account menu',memberFallback:'Member',officialSite:'Official site',projectionSystem:'Projection system',projectionWindowLabel:'New window',projectionPopupBlocked:'Blocked',manageAccount:'Manage account',menuAccount:'Account',menuOrganizations:'Small group',signOut:'Sign out',closeNavigation:'Close',openNavigation:'Navigation',adminNavigation:'Admin navigation'}})}))
it.each([true,false])('shows only authorized small groups (%s) in the ordered product menu',async(allowed)=>{
 vi.mocked(useAuth).mockReturnValue({status:'authenticated',authorizationStatus:'available',isBootstrapping:false,profile:{id:'one',email:'member@example.test',permissions:['*']},logout:vi.fn(),operationsAccess:{status:'available',snapshot:{churchMembership:allowed?{membershipId:'member'}:undefined,responsibilities:allowed?[{responsibilityId:'r'}]:[],orgRoles:[],entitlements:[],memberships:[],version:'1'}}} as never)
 render(<MemoryRouter><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>)
 await userEvent.click(screen.getByRole('button',{name:'Account menu'}))
 await waitFor(()=>expect(screen.getAllByRole('menuitem').map(x=>x.textContent)).toEqual(['Official site','Account',...(allowed?['Small group']:[]),'Sign out']))
 expect(screen.queryByRole('menuitem',{name:'Admin'})).not.toBeInTheDocument()
})

it.each(['loading', 'unavailable'])('hides previously authorized small groups while session is %s', async (status) => {
 vi.mocked(useAuth).mockReturnValue({status,authorizationStatus:'available',isBootstrapping:status==='loading',profile:{id:'one',email:'member@example.test'},logout:vi.fn(),operationsAccess:{status:'available',snapshot:{churchMembership:{membershipId:'member'},responsibilities:[{responsibilityId:'r'}],orgRoles:[],entitlements:[],memberships:[],version:'1'}}} as never);
 render(<MemoryRouter><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>);
 await userEvent.click(screen.getByRole('button',{name:'Account menu'}));
 expect(screen.queryByRole('menuitem',{name:'Small group'})).not.toBeInTheDocument();
});

it.each([
 ['/content/recordings','Member videos'],
 ['/content/broadcasts','Live'],
 ['/content/studio/scheduled','Live control room'],
 ['/content/broadcasts/r1','Live control room'],
])('shows an active media branch and a contextual mobile title for %s',(pathname,title)=>{
 vi.mocked(useAuth).mockReturnValue({status:'authenticated',api:{},authorizationStatus:'available',isBootstrapping:false,profile:{id:'one',permissions:['cms:recordings:read']},logout:vi.fn(),operationsAccess:{status:'unavailable'}} as never)
 const {container}=render(<MemoryRouter initialEntries={[pathname]}><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>)
 const navigation=within(screen.getByRole('navigation'))
 expect(navigation.getByRole('link',{name:'Member videos'})).toHaveAttribute('aria-current','page')
 expect(container.querySelector('.mobile-shell-brand--context')).toHaveTextContent(title)
 expect(screen.getByRole('button',{name:'Account menu'})).toBeInTheDocument()
})
