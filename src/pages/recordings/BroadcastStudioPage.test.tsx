import {HhcWebApiError} from '@hallelujahhomechurch/hhc-web-client'
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {VideoCreateMenu} from './VideoCreateMenu'
import {BroadcastStudioPage} from './BroadcastStudioPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
vi.mock('./BroadcastControlPage',()=>({BroadcastControlRoom:({recordingId,onDirectComplete,directAction}:{recordingId:string;onDirectComplete?:()=>void;directAction?:{available:boolean;disabled:boolean;label:string;prepare:()=>void}})=><><p>Room {recordingId}</p><button onClick={onDirectComplete}>Confirm ended</button>{directAction?.available?<button disabled={directAction.disabled} onClick={directAction.prepare}>{directAction.label}</button>:null}</>}))
const source={id:'s1',name:'Main',configured:true,revision:3}
const api={listStudioSources:vi.fn(),ensureDirectBroadcast:vi.fn(),createStudioSchedule:vi.fn(),listBroadcasts:vi.fn(),getBroadcastCoverContent:vi.fn()}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.resetAllMocks();api.listStudioSources.mockResolvedValue([source]);api.listBroadcasts.mockResolvedValue({items:[]});vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
function show(mode:string){const router=createMemoryRouter([{path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>},{path:'/content/broadcasts/:id',element:<p>Created</p>}],{initialEntries:['/content/studio/'+mode]});render(<RouterProvider router={router}/>);return router}
it('opens the current direct event without title or policy setup and retries an uncertain response with the same operation',async()=>{
 api.ensureDirectBroadcast.mockRejectedValueOnce(new Error('Response lost')).mockResolvedValue({recordingId:'existing'})
 show('direct');await screen.findByRole('alert');expect(screen.queryByLabelText('Title')).toBeNull();expect(screen.queryByRole('checkbox')).toBeNull()
 const buttons=screen.getAllByRole('button',{name:'Reload'});fireEvent.click(buttons[buttons.length-1]);await screen.findByText('Room existing')
 expect(api.ensureDirectBroadcast.mock.calls[0].slice(0,2)).toEqual(api.ensureDirectBroadcast.mock.calls[1].slice(0,2))
})
it('creates a complete scheduled event without public policy toggles and preserves the intent after response loss',async()=>{
 api.createStudioSchedule.mockRejectedValueOnce(new Error('Response lost')).mockResolvedValue({broadcast:{recordingId:'scheduled'}})
 const router=show('scheduled');fireEvent.click(await screen.findByRole('button',{name:'Schedule stream'}));fireEvent.change(await screen.findByLabelText('Title'),{target:{value:'Sunday'}});expect(screen.getByRole('combobox')).toBeEnabled()
 expect(screen.getByRole('button',{name:'Schedule stream'})).toBeDisabled();fireEvent.change(screen.getByLabelText('Scheduled time'),{target:{value:'2026-12-01T09:00'}})
 fireEvent.click(screen.getByRole('button',{name:'Schedule stream'}));await screen.findByRole('alert');expect(screen.getByLabelText('Title')).toHaveValue('Sunday');expect(screen.getByLabelText('Title')).toBeDisabled();expect(screen.getByRole('button',{name:'Start with new settings'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Schedule stream'}));await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts/scheduled'))
 expect(api.createStudioSchedule.mock.calls[0][0]).toEqual(api.createStudioSchedule.mock.calls[1][0]);expect(api.createStudioSchedule.mock.calls[0][0]).not.toHaveProperty('policy')
})

it('refreshes a confirmed revision conflict before creating a new ensure intent',async()=>{
 api.ensureDirectBroadcast.mockRejectedValueOnce(new HhcWebApiError(412,'revision_conflict','Changed')).mockResolvedValue({recordingId:'existing'})
 api.listStudioSources.mockResolvedValueOnce([source]).mockResolvedValue([{...source,revision:4}])
 show('direct');await screen.findByRole('alert');const buttons=screen.getAllByRole('button',{name:'Reload'});fireEvent.click(buttons[buttons.length-1]);await screen.findByText('Room existing')
 expect(api.ensureDirectBroadcast.mock.calls[1][1].expectedRevision).toBe(4)
 expect(api.ensureDirectBroadcast.mock.calls[1][1].operationKey).not.toBe(api.ensureDirectBroadcast.mock.calls[0][1].operationKey)
})

it('uses horizontal mode tabs and a return link to the live library',async()=>{
 api.ensureDirectBroadcast.mockResolvedValue({recordingId:'existing'})
 const router=show('direct');await screen.findByText('Room existing')
 expect(screen.getByRole('tab',{name:'Stream now'})).toHaveAttribute('aria-selected','true')
 expect(screen.getByRole('link',{name:'Back to videos'})).toHaveAttribute('href','/content/broadcasts')
 fireEvent.click(screen.getByRole('tab',{name:'Scheduled'}))
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/studio/scheduled'))
 expect(screen.getByRole('tab',{name:'Scheduled'})).toHaveAttribute('aria-selected','true')
 expect(screen.queryByRole('navigation',{name:'Live control room'})).toBeNull()
})

it('lists scheduled events without keys and keeps key selection inside the form',async()=>{
 api.listStudioSources.mockResolvedValue([])
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'event',title:'Next service',scheduledAt:'2026-12-01T09:00:00Z',phase:'scheduled'}],nextCursor:null})
 show('scheduled');await screen.findByRole('link',{name:'Next service'});expect(screen.queryByRole('combobox')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Schedule stream'}));await screen.findByText('No stream keys yet');expect(screen.getByRole('button',{name:'Schedule stream'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}));await screen.findByRole('link',{name:'Next service'})
})
it('shows history only for reuse and confirms discarding a cancelled draft',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'old',title:'Old service',description:'Welcome',cover:{selection:{mode:'auto'}}}],nextCursor:null})
 show('scheduled');fireEvent.click(await screen.findByRole('button',{name:'Schedule stream'}));expect(screen.queryByLabelText('Previous stream')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Reuse stream settings'}));await screen.findByLabelText('Previous stream');fireEvent.click(screen.getByRole('button',{name:'Copy selected settings'}));expect(screen.getByLabelText('Title')).toHaveValue('Old service')
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}));await screen.findByRole('alertdialog');fireEvent.click(screen.getByRole('button',{name:'Discard changes'}));await screen.findByText('No scheduled streams')
})
it('does not display an empty schedule list when loading fails',async()=>{
 api.listBroadcasts.mockRejectedValue(new Error('unavailable'));show('scheduled');await screen.findByRole('alert');expect(screen.queryByText('No scheduled streams')).toBeNull()
})
it('defaults to automatic thumbnail and only shows upload when enabled',async()=>{
 show('scheduled');fireEvent.click(await screen.findByRole('button',{name:'Schedule stream'}));const toggle=screen.getByRole('switch',{name:'Upload custom thumbnail'});expect(toggle).not.toBeChecked();fireEvent.click(toggle);expect(toggle).toBeChecked();expect(screen.getByRole('button',{name:'Schedule stream'})).toBeDisabled()
})

it('keeps creation blocked when copying a custom thumbnail fails',async()=>{
 api.listBroadcasts.mockResolvedValue({items:[{recordingId:'old',title:'Old service',description:'Welcome',cover:{selection:{mode:'custom',uploadId:'old-cover'}}}],nextCursor:null})
 api.getBroadcastCoverContent.mockRejectedValue(new Error('unavailable'))
 show('scheduled');fireEvent.click(await screen.findByRole('button',{name:'Schedule stream'}));fireEvent.click(screen.getByRole('button',{name:'Reuse stream settings'}));await screen.findByLabelText('Previous stream');fireEvent.click(screen.getByRole('button',{name:'Copy selected settings'}));await screen.findByRole('alert')
 fireEvent.change(screen.getByLabelText('Scheduled time'),{target:{value:'2026-12-01T09:00'}});expect(screen.getByRole('switch',{name:'Upload custom thumbnail'})).toBeChecked();expect(screen.getByRole('button',{name:'Schedule stream'})).toBeDisabled()
})
it('refreshes key names when switching from direct controls to scheduling',async()=>{
 api.ensureDirectBroadcast.mockResolvedValue({recordingId:'existing'});show('direct');await screen.findByText('Room existing')
 api.listStudioSources.mockResolvedValue([{...source,name:'Renamed',revision:4}]);fireEvent.click(screen.getByRole('tab',{name:'Scheduled'}));fireEvent.click(await screen.findByRole('button',{name:'Schedule stream'}));expect(await screen.findByRole('option',{name:'Renamed'})).toBeInTheDocument();expect(screen.queryByRole('option',{name:'Main'})).toBeNull()
})

it('refreshes source again after confirm-next refresh failure and never replays the old event intent',async()=>{
 api.ensureDirectBroadcast.mockResolvedValueOnce({recordingId:'old'}).mockResolvedValue({recordingId:'next'})
 show('direct');await screen.findByText('Room old')
 const oldIntent=api.ensureDirectBroadcast.mock.calls[0][1]
 api.listStudioSources.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([{...source,revision:5}])
 fireEvent.click(screen.getByRole('button',{name:'Confirm ended'}));await screen.findByRole('alert')
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));await screen.findByText('Room next')
 expect(api.ensureDirectBroadcast.mock.calls[1][1]).toMatchObject({expectedRevision:5})
 expect(api.ensureDirectBroadcast.mock.calls[1][1].operationKey).not.toBe(oldIntent.operationKey)
})

it('views a current direct room without preparing a stream, even when its input has been released',async()=>{
 api.listStudioSources.mockResolvedValue([{...source,directHandoffEnabled:true,directInputReleased:true,directRecordingId:'old',targetRecordingId:'scheduled'}])
 show('direct')
 await screen.findByText('Room old')
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
 api.ensureDirectBroadcast.mockImplementationOnce(async()=>{
  api.listStudioSources.mockResolvedValue([{...source,directHandoffEnabled:true,directInputReleased:false,directRecordingId:'next',revision:4}])
  return {recordingId:'next'}
 })
 fireEvent.click(screen.getByRole('button',{name:'Prepare next stream'}))
 await screen.findByText('Room next')
 expect(api.ensureDirectBroadcast.mock.calls[0][1]).toMatchObject({expectedRevision:3,prepareNext:true})
})
it('requires an explicit first preparation and retains its operation when the response was lost',async()=>{
 api.listStudioSources.mockResolvedValue([{...source,directHandoffEnabled:false,directInputReleased:false,directRecordingId:null}])
 api.ensureDirectBroadcast.mockRejectedValueOnce(new Error('Response lost')).mockImplementationOnce(async()=>{
  api.listStudioSources.mockResolvedValue([{...source,directHandoffEnabled:false,directInputReleased:false,directRecordingId:'room',revision:4}])
  return {recordingId:'room'}
 })
 show('direct')
 const prepare=await screen.findByRole('button',{name:'Prepare stream'})
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
 fireEvent.click(prepare)
 await screen.findByRole('alert')
 fireEvent.click(prepare)
 await screen.findByText('Room room')
 expect(api.ensureDirectBroadcast.mock.calls[1][1]).toEqual(api.ensureDirectBroadcast.mock.calls[0][1])
})

it('keeps the current room open when a colleague prepares the next one and lets the operator open it without writing',async()=>{
 const a={...source,directRecordingId:'session-A',directInputReleased:true,directHandoffEnabled:true}
 api.listStudioSources.mockResolvedValue([a])
 show('direct')
 await screen.findByText('Room session-A')
 await screen.findByRole('button',{name:'Prepare next stream'})
 api.listStudioSources.mockResolvedValue([{...a,revision:4,directRecordingId:'session-B',directInputReleased:false}])
 fireEvent(document,new Event('visibilitychange'))
 const open=await screen.findByRole('button',{name:'Open current stream'})
 expect(screen.getByText('Room session-A')).toBeVisible()
 fireEvent.click(open)
 await screen.findByText('Room session-B')
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
})

it('opens the source named in the URL after navigating between two direct rooms',async()=>{
 const first={...source,directRecordingId:'A',directInputReleased:false,directHandoffEnabled:true}
 api.listStudioSources.mockResolvedValue([first,{...first,id:'s2',directRecordingId:'B'}])
 const router=show('direct?source=s1')
 await screen.findByText('Room A')
 await act(async()=>router.navigate('/content/studio/direct?source=s2'))
 await screen.findByText('Room B')
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
})

it.each([['Stream now','direct',''],['Schedule stream','scheduled','?create=1']])('opens %s from the library creation menu',async(label,mode,search)=>{
 api.ensureDirectBroadcast.mockResolvedValue({recordingId:'existing'})
 const router=createMemoryRouter([
  {path:'/content/recordings',element:<LocaleProvider><VideoCreateMenu/></LocaleProvider>},
  {path:'/content/studio/:mode',element:<LocaleProvider><BroadcastStudioPage/></LocaleProvider>},
 ],{initialEntries:['/content/recordings']})
 render(<RouterProvider router={router}/>)
 fireEvent.click(screen.getByRole('button',{name:'Create'}))
 fireEvent.click(await screen.findByRole('menuitem',{name:label}))
 await waitFor(()=>expect(router.state.location).toMatchObject({pathname:'/content/studio/'+mode,search}))
 if(mode==='scheduled')expect(await screen.findByLabelText('Title')).toBeVisible()
})

it('cleans the create parameter only after confirming a dirty scheduled draft',async()=>{
 const router=show('scheduled?create=1&keep=1')
 fireEvent.change(await screen.findByLabelText('Title'),{target:{value:'Dirty draft'}})
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 await screen.findByRole('alertdialog')
 fireEvent.click(screen.getByRole('button',{name:'Keep editing'}))
 expect(screen.getByLabelText('Title')).toHaveValue('Dirty draft')
 expect(router.state.location.search).toBe('?create=1&keep=1')
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 fireEvent.click(await screen.findByRole('button',{name:'Discard changes'}))
 await screen.findByText('No scheduled streams')
 expect(router.state.location.search).toBe('?keep=1')
})

it('opens the current direct room read-only and never prepares another broadcast',async()=>{
 api.listStudioSources.mockResolvedValue([{...source,directHandoffEnabled:true,directRecordingId:'current',directInputReleased:true}])
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>)
 show('direct')
 expect(await screen.findByText('Room current')).toBeVisible()
 expect(screen.queryByRole('button',{name:'Prepare next stream'})).toBeNull()
 expect(api.ensureDirectBroadcast).not.toHaveBeenCalled()
})

it('keeps the scheduled list read-only even when a writer sends a creation link',async()=>{
 api.listStudioSources.mockResolvedValue([])
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>)
 show('scheduled?create=1')
 await screen.findByText('No scheduled streams')
 expect(screen.queryByRole('button',{name:'Schedule stream'})).toBeNull()
 expect(screen.queryByRole('button',{name:'New stream key'})).toBeNull()
 expect(screen.queryByLabelText('Title')).toBeNull()
 expect(api.createStudioSchedule).not.toHaveBeenCalled()
})

it('shows the Simplified Chinese scheduled creation entry',async()=>{
 document.cookie=getAdminLocaleCookie('zh-Hans')
 const router=createMemoryRouter([
  {path:'/content/recordings',element:<LocaleProvider><VideoCreateMenu/></LocaleProvider>},
 ],{initialEntries:['/content/recordings']})
 render(<RouterProvider router={router}/>)
 fireEvent.click(screen.getByRole('button',{name:'创建'}))
 expect(await screen.findByRole('menuitem',{name:'预排直播'})).toBeVisible()
})

it('keeps a replayed preparation receipt separate from the newer current stream',async()=>{
 const sourceA={...source,directHandoffEnabled:true,directRecordingId:'A',directInputReleased:true}
 api.listStudioSources.mockResolvedValue([sourceA])
 api.ensureDirectBroadcast.mockRejectedValueOnce(new Error('Lost response')).mockImplementationOnce(async()=>{
  api.listStudioSources.mockResolvedValue([{...sourceA,revision:6,directRecordingId:'C',directInputReleased:false}])
  return {recordingId:'B'}
 })
 show('direct')
 fireEvent.click(await screen.findByRole('button',{name:'Prepare next stream'}))
 await screen.findByRole('alert')
 fireEvent.click(screen.getByRole('button',{name:'Prepare next stream'}))
 const open=await screen.findByRole('button',{name:'Open current stream'})
 expect(screen.getByText('Room A')).toBeVisible()
 expect(screen.queryByText('Room B')).toBeNull()
 fireEvent.click(open)
 expect(await screen.findByText('Room C')).toBeVisible()
 expect(api.ensureDirectBroadcast).toHaveBeenCalledTimes(2)
})
