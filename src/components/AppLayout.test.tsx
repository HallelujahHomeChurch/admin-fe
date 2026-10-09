import {render,screen,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter} from 'react-router-dom'
import {it,expect,vi} from 'vitest'
import {AppLayout} from './AppLayout'
import {useAuth} from '../auth/auth-context'
vi.mock('../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./LineBrowserNotice',()=>({LineBrowserNotice:()=>null}))
vi.mock('../preferences/locale-context',()=>({useLocale:()=>({locale:'en',setLocale:vi.fn(),messages:{brand:'Admin',accountMenu:'Account menu',memberFallback:'Member',officialSite:'Official site',projectionSystem:'Projection system',projectionWindowLabel:'New window',projectionPopupBlocked:'Blocked',manageAccount:'Manage account',menuAccount:'Account',menuOrganizations:'Small group',signOut:'Sign out',closeNavigation:'Close',openNavigation:'Navigation',adminNavigation:'Admin navigation'}})}))
it.each([true,false])('shows only authorized small groups (%s) in the ordered product menu',async(allowed)=>{
 vi.mocked(useAuth).mockReturnValue({status:'authenticated',authorizationStatus:'available',isBootstrapping:false,profile:{id:'one',email:'member@example.test',permissions:['*']},capabilities:{dsr:{enabled:false}},logout:vi.fn(),operationsAccess:{status:'available',snapshot:{churchMembership:allowed?{membershipId:'member'}:undefined,responsibilities:allowed?[{responsibilityId:'r'}]:[],orgRoles:[],entitlements:[],memberships:[],version:'1'}}} as never)
 render(<MemoryRouter><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>)
 await userEvent.click(screen.getByRole('button',{name:'Account menu'}))
 await waitFor(()=>expect(screen.getAllByRole('menuitem').map(x=>x.textContent)).toEqual(['Official site','Projection system','Account',...(allowed?['Small group']:[]),'Sign out']))
 expect(screen.queryByRole('menuitem',{name:'Admin'})).not.toBeInTheDocument()
})

it.each(['loading', 'unavailable'])('hides previously authorized small groups while session is %s', async (status) => {
 vi.mocked(useAuth).mockReturnValue({status,authorizationStatus:'available',isBootstrapping:status==='loading',profile:{id:'one',email:'member@example.test'},capabilities:{dsr:{enabled:false}},logout:vi.fn(),operationsAccess:{status:'available',snapshot:{churchMembership:{membershipId:'member'},responsibilities:[{responsibilityId:'r'}],orgRoles:[],entitlements:[],memberships:[],version:'1'}}} as never);
 render(<MemoryRouter><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>);
 await userEvent.click(screen.getByRole('button',{name:'Account menu'}));
 expect(screen.queryByRole('menuitem',{name:'Small group'})).not.toBeInTheDocument();
});
