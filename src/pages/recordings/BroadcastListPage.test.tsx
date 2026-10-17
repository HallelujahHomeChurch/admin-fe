import {ToastProvider} from '@hallelujahhomechurch/ui'
import {act,render,screen,waitFor,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach,expect,it,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {BroadcastListPage} from './BroadcastListPage'
import {RecordingListPage} from './RecordingListPage'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const api={listRecordings:vi.fn(),listRecordingCovers:vi.fn(),getRecordingCoverContent:vi.fn(),getBroadcastCoverContent:vi.fn(),deleteRecording:vi.fn()}
const record={id:'old',title:'Last service',status:'published' as const,version:3,isBroadcast:true,uploadedAt:'2026-10-15T05:00:00Z',broadcastStartedAt:'2026-10-15T01:00:00Z',expiresAt:'2099-11-14T05:00:00Z',featured:false,hidden:false}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.resetAllMocks();api.listRecordings.mockResolvedValue([]);api.listRecordingCovers.mockResolvedValue({items:[],selectedCoverId:null});api.deleteRecording.mockResolvedValue(undefined);vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)})
function show(){const router=createMemoryRouter([{path:'/content/broadcasts',element:<LocaleProvider><ToastProvider dismissLabel="Close"><BroadcastListPage/></ToastProvider></LocaleProvider>},{path:'/content/recordings',element:<LocaleProvider><ToastProvider dismissLabel="Close"><RecordingListPage/></ToastProvider></LocaleProvider>},{path:'/content/recordings/:id',element:<p>Recording settings</p>}],{initialEntries:['/content/broadcasts']});render(<RouterProvider router={router}/>);return router}
it('opens completed broadcasts in recording settings with publication, start and expiry',async()=>{
 api.listRecordings.mockResolvedValue([record]);show();expect(await screen.findByRole('link',{name:'Last service'})).toHaveAttribute('href','/content/recordings/old')
 expect(api.listRecordings).toHaveBeenCalledWith(expect.any(AbortSignal),'live')
 expect(screen.getByRole('link',{name:'Open'})).toHaveAttribute('href','/content/recordings/old');expect(screen.getByText('Published')).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Reuse details'})).toBeNull();expect(screen.getByRole('columnheader',{name:/Live started/})).toBeInTheDocument()
 expect(document.querySelector('time')).toHaveAttribute('datetime',record.broadcastStartedAt)
 expect(document.querySelectorAll('time')[1]).toHaveAttribute('datetime',record.expiresAt)
})
it('does not invent a live date or publish a draft merely because it is completed',async()=>{
 api.listRecordings.mockResolvedValue([{...record,status:'draft',broadcastStartedAt:undefined}]);show();await screen.findByText('Not recorded');expect(screen.getByText('Draft')).toBeInTheDocument();expect(document.querySelectorAll('time')).toHaveLength(1)
})
it('keeps loading distinct from an empty library',async()=>{let resolve!:(value:unknown)=>void;api.listRecordings.mockImplementation(()=>new Promise(done=>{resolve=done}));show();expect(screen.getByRole('status')).toHaveTextContent('Loading');await act(async()=>resolve([]));expect(screen.queryByRole('status')).toBeNull()})
it('allows read-only staff to open recording settings without creation controls',async()=>{api.listRecordings.mockResolvedValue([record]);vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read']}} as unknown as ReturnType<typeof useAuth>);show();expect(await screen.findByRole('link',{name:'Open'})).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Create'})).toBeNull()})
it('loads the selected recording cover and revokes its local object URL on navigation',async()=>{
 const create=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:cover'),revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 api.listRecordings.mockResolvedValue([{...record,readyAt:record.uploadedAt}]);api.listRecordingCovers.mockResolvedValue({items:[{id:'cover',state:'ready'}],selectedCoverId:'cover'});api.getRecordingCoverContent.mockResolvedValue(new Blob(['cover'],{type:'image/jpeg'}))
 const router=show();await waitFor(()=>expect(document.querySelector('.recording-list-thumbnail img')).toHaveAttribute('src','blob:cover'))
 await act(()=>router.navigate('/content/recordings/old'));expect(revoke).toHaveBeenCalledWith('blob:cover');create.mockRestore();revoke.mockRestore()
})
it('retries a transient cover response without requiring a page reload',async()=>{
 vi.useFakeTimers();const create=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:recovered'),revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
 try{api.listRecordings.mockResolvedValue([record]);api.getBroadcastCoverContent.mockRejectedValueOnce(new CmsApiError(404,'broadcast_not_found','Pending')).mockResolvedValue(new Blob(['cover'],{type:'image/jpeg'}));const router=show();await act(()=>vi.advanceTimersByTimeAsync(0));expect(document.querySelector('.recording-list-thumbnail img')).toBeNull();await act(()=>vi.advanceTimersByTimeAsync(5000));expect(document.querySelector('.recording-list-thumbnail img')).toHaveAttribute('src','blob:recovered');await act(()=>router.navigate('/content/recordings/old'))}finally{vi.useRealTimers();create.mockRestore();revoke.mockRestore()}
})
it('supports multi-select deletion in the live recordings library and isolates selection when switching libraries',async()=>{
 const liveRow={...record,id:'live-1',title:'Sunday live archive',version:4}
 const uploadRow={...record,id:'upload-1',title:'Uploaded sermon',isBroadcast:false,version:2}
 api.listRecordings.mockImplementation(async(_signal:AbortSignal,origin?:'upload'|'live')=>origin==='live'?[liveRow]:[uploadRow])
 show()
 const liveCheckbox=await screen.findByRole('checkbox',{name:'Select Sunday live archive'})
 await userEvent.click(liveCheckbox)
 expect(screen.getByRole('toolbar',{name:'Delete selected'})).toHaveTextContent('1 selected')
 await userEvent.click(screen.getByRole('tab',{name:'Recordings'}))
 expect(await screen.findByText('Uploaded sermon')).toBeInTheDocument()
 expect(screen.queryByRole('toolbar',{name:'Delete selected'})).not.toBeInTheDocument()
 await userEvent.click(screen.getByRole('tab',{name:'Live'}))
 await userEvent.click(await screen.findByRole('checkbox',{name:'Select Sunday live archive'}))
 await userEvent.click(screen.getByRole('button',{name:'Delete selected'}))
 const dialog=await screen.findByRole('dialog',{name:'Delete 1 recording?'})
 await userEvent.click(within(dialog).getByRole('checkbox',{name:'I understand this action cannot be undone'}))
 await userEvent.click(within(dialog).getByRole('button',{name:'Delete 1 recording'}))
 expect(await screen.findByRole('status')).toHaveTextContent('Deleted 1 recording.')
 expect(api.deleteRecording).toHaveBeenCalledWith('live-1',4)
})
