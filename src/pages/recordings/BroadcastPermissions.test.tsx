import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastControlPage} from './BroadcastControlPage'
import {BroadcastListPage} from './BroadcastListPage'
import {useAuth} from '../../auth/auth-context'
import {CmsApi} from '../../lib/cms-api'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const view={recordingId:'r1',revision:3,phase:'draft',announced:false,scheduledAt:null,title:'Sunday worship',description:'Welcome',policy:{autoStart:false,autoEnd:true,autoPublish:true},cover:{revision:3,selection:{mode:'auto'},coverState:'waiting'},binding:null,boundaries:{startSequence:null,endSequenceExclusive:null,revision:1},health:{state:'healthy',reason:null},pendingCommand:null,archive:{state:'none',reason:null}}
const autoStart='Auto-start'
const autoPublish='Publish recording after the broadcast'
let current:typeof view,permissions:string[],mutations:Record<string,unknown>[]
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');current=structuredClone(view);permissions=['cms:recordings:read','cms:recordings:write'];mutations=[]})
function show(list=false){
 const api=new CmsApi({baseUrl:'https://admin.example/api',getAccessToken:()=>null,fetcher:async input=>{
  const request=input as Request
  if(request.method==='GET'&&request.url.endsWith('/broadcast-source'))return Response.json({data:{configured:true,canRotate:true,inputBusy:false,revision:1,suffix:'ABcd',targetRecordingId:null}})
  if(request.method==='GET'&&request.url.endsWith('/stream-key'))return Response.json({data:{configured:false,canRotate:!current.binding,revision:current.revision,suffix:null}})
  if(request.method==='GET')return Response.json({data:request.url.endsWith('/r1')?current:{items:[],nextCursor:null}})
  const body=await request.json() as Record<string,unknown>;mutations.push(body)
  const policy=body.policy as typeof view.policy|undefined
  if(!permissions.includes('cms:recordings:write')||!permissions.includes('cms:recordings:publish')&&(current.announced||body.cover||policy?.autoStart||policy?.autoPublish))return Response.json({error:{code:'forbidden',message:'Publish required'}},{status:403})
  current={...current,...body,revision:current.revision+1} as typeof view
  return Response.json({data:{broadcast:current,receipt:{operationKey:body.operationKey}}})
 }})
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions}} as unknown as ReturnType<typeof useAuth>)
 const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><BroadcastListPage/></LocaleProvider>},{path:'/content/broadcasts/:recordingId',element:<LocaleProvider><BroadcastControlPage/></LocaleProvider>}],{initialEntries:[list?'/content/broadcasts':'/content/broadcasts/r1']})
 render(<RouterProvider router={router}/>);return router
}
it.each(['cms:recordings:write','cms:recordings:publish'])('disables the real thumbnail editor with only %s',async permission=>{
 permissions=['cms:recordings:read',permission];show()
 await screen.findByText('Waiting for a live frame')
 expect(await screen.findByRole('radio',{name:'Upload a fixed thumbnail'})).toBeDisabled()
 expect(screen.getByRole('radio',{name:'Capture a live frame automatically'})).toBeDisabled()
 expect(screen.getByRole('button',{name:'Save thumbnail settings'})).toBeDisabled()
 expect(mutations).toHaveLength(0)
})
it('keeps announced metadata read-only for a writer without publish',async()=>{
 current.announced=true;show()
 expect(await screen.findByLabelText('Title')).toBeDisabled()
 expect(screen.getByLabelText('Description')).toBeDisabled()
 expect(screen.getByLabelText('Scheduled time')).toBeDisabled()
 expect(screen.getByRole('button',{name:'Save changes'})).toBeDisabled()
})
it('saves write-only draft metadata without resubmitting an unchanged publishing policy',async()=>{
 show();fireEvent.change(await screen.findByLabelText('Title'),{target:{value:'Edited draft'}})
 fireEvent.click(screen.getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Save changes'})).toBeDisabled())
 expect(mutations).toHaveLength(1);expect(mutations[0]).toMatchObject({title:'Edited draft',expectedRevision:3});expect(mutations[0]).not.toHaveProperty('policy')
 expect(screen.queryByRole('alert')).toBeNull()
 expect(screen.getByRole('checkbox',{name:autoPublish})).toBeDisabled()
 expect(screen.getByRole('checkbox',{name:autoStart})).toBeDisabled()
 expect(screen.getByRole('checkbox',{name:'Auto-stop'})).toBeDisabled()
})
it('sends an edited safe policy for a write-only draft',async()=>{
 current.policy.autoPublish=false;show();await screen.findByLabelText('Title')
 fireEvent.click(screen.getByRole('checkbox',{name:'Auto-stop'}));fireEvent.click(screen.getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(mutations).toHaveLength(1));expect(mutations[0].policy).toEqual({autoStart:false,autoEnd:false,autoPublish:false});expect(screen.queryByRole('alert')).toBeNull()
})
it('creates write-only broadcasts with publishing options disabled and false',async()=>{
 const router=show(true);fireEvent.click(await screen.findByRole('button',{name:'Create broadcast'}));fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Draft'}})
 expect(screen.getByRole('checkbox',{name:autoStart})).toBeDisabled();expect(screen.getByRole('checkbox',{name:autoPublish})).toBeDisabled();expect(screen.getByRole('checkbox',{name:autoPublish})).not.toBeChecked()
 fireEvent.click(screen.getByRole('button',{name:'Create broadcast'}));await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts/r1'))
 expect(mutations[0].policy).toEqual({autoStart:false,autoEnd:true,autoPublish:false})
})
it('allows staff with both permissions to edit announced metadata and thumbnail selection',async()=>{
 permissions.push('cms:recordings:publish');current.announced=true;show()
 const title=await screen.findByLabelText('Title');expect(title).toBeEnabled()
 await waitFor(()=>expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeEnabled())
 fireEvent.change(title,{target:{value:'Updated announcement'}});fireEvent.click(screen.getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Save changes'})).toBeDisabled());expect(mutations[0].title).toBe('Updated announcement');expect(screen.queryByRole('alert')).toBeNull()
})
