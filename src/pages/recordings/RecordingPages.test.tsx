import {AccountSessionError} from '@hallelujahhomechurch/account-client'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { uploadRecording } from '../../lib/recording-upload'
import { CmsApiError, type RecordingSource } from '../../lib/cms-api'
import { LocaleProvider, useLocale } from '../../preferences/locale-context'
import { getAdminLocaleCookie } from '../../preferences/preferences'
import { RecordingDetailPage } from './RecordingDetailPage'
import { RecordingListPage } from './RecordingListPage'
import { rememberRecordingFile } from './pending-file'
import {useEffect} from 'react'

vi.mock('../../auth/auth-context', () => ({useAuth: vi.fn()}))
vi.mock('../../lib/recording-upload', () => ({uploadRecording: vi.fn()}))
vi.mock('../../lib/recording-cover-image',()=>({validateRecordingCoverSource:async()=>true}))
vi.mock('../../lib/banner-crop',()=>({createCroppedImageBlob:async()=>new Blob(['jpeg'],{type:'image/jpeg'})}))
vi.mock('react-easy-crop',()=>({default:function MockCropper({onCropComplete}:{onCropComplete:(a:object,b:object)=>void}){
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{onCropComplete({},{x:0,y:0,width:1280,height:720})},[])
 return <span>Crop preview</span>
}}))
const draft = {id: 'r1', title: 'service', uploadedAt: null, expiresAt: null, featured: false, hidden: false, status: 'draft', version: 1}

it('shows CMS owner-bound progress without requesting uploader capabilities', async () => {
  const at = new Date(Date.now()-6*60_000).toISOString()
  api.getRecording.mockResolvedValue({...draft,sourceId:'source-1',processingProgress:{attempt:2,phase:'package_validation',objectsVerified:0,objectsTotal:100,attemptStartedAt:at,phaseStartedAt:at,lastProgressAt:at,heartbeatAt:new Date().toISOString()}})
  show()
  expect(await screen.findByText(/0 \/ 100/)).toBeInTheDocument()
  expect(screen.getByText(/No progress for five minutes/)).toBeInTheDocument()
  expect(api.getRecordingSource).not.toHaveBeenCalled()
  expect(api.getRecordingPackage).not.toHaveBeenCalled()
  expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
})
it('updates processing summaries on each poll without overwriting edited metadata',async()=>{
  const at=new Date().toISOString()
  const summary={attempt:1,phase:'package_validation' as const,objectsVerified:0,objectsTotal:100,attemptStartedAt:at,phaseStartedAt:at,lastProgressAt:at,heartbeatAt:at}
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId,processingProgress:summary})
  api.updateRecordingTitle.mockImplementationOnce(()=>new Promise(()=>{}))
  vi.useFakeTimers()
  try{
    await act(async()=>{show()})
    expect(screen.getByText(/0 \/ 100/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox',{name:'Recording title'}),{target:{value:'Unsaved title'}})
    api.getRecording.mockResolvedValue({...draft,title:'Server title',sourceId:source.sourceId,processingProgress:{...summary,attempt:2,objectsVerified:10}})
    await act(()=>vi.advanceTimersByTimeAsync(5000))
    expect(screen.getByText(/10 \/ 100/)).toBeInTheDocument()
    expect(screen.getByRole('textbox',{name:'Recording title'})).toHaveValue('Unsaved title')
    expect(api.getRecordingSource).not.toHaveBeenCalled()
    api.getRecording.mockRejectedValueOnce(new TypeError('temporary network failure'))
    await act(()=>vi.advanceTimersByTimeAsync(5000))
    expect(screen.getByText(/10 \/ 100/)).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
  }finally{vi.useRealTimers()}
})
it('restores uploader retry controls when processing becomes failed',async()=>{
  const at=new Date().toISOString()
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId,processingProgress:{attempt:1,phase:'encoding',attemptStartedAt:at,phaseStartedAt:at,lastProgressAt:at,heartbeatAt:at}})
  vi.useFakeTimers()
  try{
    await act(async()=>{show()})
    expect(screen.getByText('Encoding')).toBeInTheDocument()
    api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
    api.getRecordingSource.mockResolvedValue({...source,state:'failed',failureCode:'retry',retryUntil:new Date(Date.now()+86400000).toISOString()})
    await act(()=>vi.advanceTimersByTimeAsync(5000))
    expect(screen.getByRole('button',{name:'Retry processing'})).toBeEnabled()
    expect(screen.queryByText('Encoding')).not.toBeInTheDocument()
    expect(uploadRecording).not.toHaveBeenCalled()
  }finally{vi.useRealTimers()}
})
const api = {getBroadcast:vi.fn(),getLiveCoverSettings:vi.fn(),closeRecordingLive:vi.fn(),cancelRecordingAutoPublish:vi.fn(),listRecordingCovers:vi.fn(),setRecordingCover:vi.fn(),uploadRecordingCover:vi.fn(),getRecordingCoverContent:vi.fn(),deleteRecording:vi.fn(),unpublishRecording:vi.fn(),listRecordings: vi.fn(), getRecordingSource:vi.fn(), getRecordingPackage:vi.fn(), retryRecordingSource:vi.fn(), createRecording: vi.fn(), getRecording: vi.fn(), listRecordingFiles: vi.fn(), updateRecordingTitle: vi.fn(), setRecordingExposure: vi.fn(), publishRecording: vi.fn()}
function ChangeLocale() {
  const {setLocale} = useLocale()
  return <button onClick={()=>setLocale('zh-Hant')}>Change language</button>
}
function show(path = '/content/recordings/r1') {
  const wrap = (element: React.ReactNode) => <LocaleProvider><ToastProvider dismissLabel="Close"><ChangeLocale />{element}</ToastProvider></LocaleProvider>
  const router = createMemoryRouter([{path:'/content/broadcasts',element:<p>Live library</p>},{path:'/content/recordings',element:wrap(<RecordingListPage />)}, {path:'/content/recordings/:recordingId',element:wrap(<RecordingDetailPage />)}], {initialEntries:[path]})
  render(<RouterProvider router={router} />)
  return router
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear()
  api.closeRecordingLive.mockReset();api.cancelRecordingAutoPublish.mockReset()
  document.cookie = getAdminLocaleCookie('en')
  api.getRecordingSource.mockReset(); api.getRecordingPackage.mockReset(); api.retryRecordingSource.mockReset()
  api.getRecording.mockReset()
  api.getBroadcast.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
  api.getLiveCoverSettings.mockResolvedValue({revision:1,selection:{mode:"auto"},coverState:"waiting"})
  api.listRecordingCovers.mockResolvedValue({items:[],recordingVersion:1})
  api.getRecordingCoverContent.mockRejectedValue(new Error('No cover'))
  api.getRecording.mockResolvedValue({...draft}); api.listRecordings.mockResolvedValue([]); api.listRecordingFiles.mockResolvedValue([])
  api.createRecording.mockResolvedValue({...draft}); api.updateRecordingTitle.mockImplementation(async (_id, _v, title, description) => ({...draft, title, description, version:2}))
  vi.mocked(useAuth).mockReturnValue({cmsApi:api, profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
  vi.mocked(uploadRecording).mockImplementation(async (_api, _id, _file, progress, signal) => {progress('uploading',0.4); return new Promise((_resolve,reject) => signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))))})
})
it('confirms irreversible deletion in the page header and returns to the list', async()=>{
 const router=show()
 const button=await screen.findByRole('button',{name:'Delete'})
 expect(button.closest('header')).not.toBeNull()
 expect(screen.queryByRole('checkbox',{name:'Featured'})).not.toBeInTheDocument()
 expect(screen.queryByRole('checkbox',{name:'Hidden'})).not.toBeInTheDocument()
 await userEvent.click(button)
 const dialog=await screen.findByRole('alertdialog',{name:'Delete recording?'})
 expect(dialog).toHaveTextContent('service')
 expect(api.deleteRecording).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(router.state.location.pathname).toBe('/content/recordings/r1')
 await userEvent.click(button)
 await userEvent.click(screen.getAllByRole('button',{name:'Delete'}).at(-1)!)
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/recordings'))
 expect(api.deleteRecording).toHaveBeenCalledWith('r1',1)
})
it('requires explicit save for cover selection without publishing or changing the title',async()=>{
 const ready={...draft,packageId:'a'.repeat(32),readyAt:new Date().toISOString(),uploadedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()}
 api.getRecording.mockResolvedValue(ready)
 api.listRecordingCovers.mockResolvedValue({items:[1,2,3].map(n=>({id:`auto-${n}`,uploadId:'auto',kind:'auto',state:'ready'})),selectedCoverId:'auto-1',recordingVersion:1})
 api.setRecordingCover.mockResolvedValue({recording:{...ready,selectedCoverId:'auto-2',version:2},coverId:'auto-2',outcome:'selected',receipt:{coverId:'auto-2',recordingVersion:2}})
 api.setRecordingCover.mockRejectedValueOnce(new TypeError('Response lost'))
 show()
 await userEvent.click(await screen.findByRole('radio',{name:'Automatic cover 2'}))
 expect(api.setRecordingCover).not.toHaveBeenCalled()
 expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
 await userEvent.click(screen.getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(api.setRecordingCover).toHaveBeenCalledWith('r1',1,{mode:'auto',candidateId:'auto-2'},expect.any(String)))
 await waitFor(()=>expect(screen.getAllByRole('button',{name:'Save changes'})[0]).toBeEnabled())
 await userEvent.click(screen.getAllByRole('button',{name:'Save changes'})[0])
 await waitFor(()=>expect(api.setRecordingCover).toHaveBeenCalledTimes(2))
 expect(api.setRecordingCover.mock.calls[1]).toEqual(api.setRecordingCover.mock.calls[0])
 expect(api.publishRecording).not.toHaveBeenCalled()
 expect(api.updateRecordingTitle).not.toHaveBeenCalled()
})
it('places unpublish beside video details and keeps its confirmation',async()=>{
 api.getRecording.mockResolvedValue({...draft,status:'published'})
 show()
 const heading=await screen.findByRole('heading',{name:'Video details'})
 const button=screen.getByRole('button',{name:'Unpublish'})
 expect(heading.nextElementSibling).toBe(button)
 await userEvent.click(button)
 expect(await screen.findByRole('alertdialog',{name:'Unpublish'})).toBeInTheDocument()
 expect(api.unpublishRecording).not.toHaveBeenCalled()
})
it('requires publish permission to expose deletion of an already published recording',async()=>{
 api.getRecording.mockResolvedValue({...draft,status:'published'})
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)
 show();await screen.findByRole('textbox',{name:'Recording title'})
 expect(screen.queryByRole('button',{name:'Delete'})).not.toBeInTheDocument()
})
it('saves a ready custom upload in the full editor without publishing',async()=>{
 const ready={...draft,status:'published',packageId:'a'.repeat(32),readyAt:new Date().toISOString(),uploadedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()}
 api.getRecording.mockResolvedValue(ready)
 api.uploadRecordingCover.mockImplementation(async()=>{
  api.listRecordingCovers.mockResolvedValue({items:[{id:'custom-0',uploadId:'custom',kind:'custom',state:'ready'}],recordingVersion:1})
  return {uploadId:'custom',state:'ready'}
 })
 api.setRecordingCover.mockResolvedValue({recording:{...ready,selectedCoverId:'custom-0',version:2},coverId:'custom-0',outcome:'selected',receipt:{coverId:'custom-0',recordingVersion:2}})
 show()
 await screen.findByRole('button',{name:'Upload cover'})
 fireEvent.change(document.querySelector('input[type=file]')!,{target:{files:[new File(['png'],'cover.png',{type:'image/png'})]}})
 await userEvent.click(await screen.findByRole('button',{name:'Use this crop'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Save changes'})).toBeEnabled())
 await userEvent.click(screen.getByRole('button',{name:'Save changes'}))
 await waitFor(()=>expect(api.setRecordingCover).toHaveBeenCalledWith('r1',1,{mode:'custom',uploadId:'custom'},expect.any(String)))
 expect(api.publishRecording).not.toHaveBeenCalled()
})
it('starts with file selection and navigates to the same editor without asking for a gathering first', async () => {
  const router=show('/content/recordings')
  await userEvent.click(await screen.findByRole('button',{name:'Create'}))
  await userEvent.click(await screen.findByRole('menuitem',{name:'Upload recording'}))
  const input=screen.getByLabelText('Select video')
  await userEvent.upload(input,new File(['video'],'service.mp4',{type:'video/mp4'}))
  await waitFor(()=>expect(router.state.location.pathname).toBe('/content/recordings/r1'))
  expect(api.createRecording).toHaveBeenCalledWith('service',expect.any(String))
  await waitFor(()=>expect(uploadRecording).toHaveBeenCalled())
})
it('allows editing and saving during upload, and warns on navigation and browser close', async () => {
  rememberRecordingFile('r1',new File(['video'],'service.mp4',{type:'video/mp4'}))
  show()
  const title=await screen.findByRole('textbox',{name:'Recording title'})
  await waitFor(()=>expect(uploadRecording).toHaveBeenCalled())
  expect(title).toBeEnabled()
  await userEvent.clear(title)
  await userEvent.type(title,'Sunday recording')
  await waitFor(()=>expect(api.updateRecordingTitle).toHaveBeenCalledWith('r1',1,'Sunday recording'),{timeout:2500})
  const event=new Event('beforeunload',{cancelable:true}); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true)
  await userEvent.click(screen.getByRole('button',{name:'Back to list'}))
  expect(await screen.findByRole('alertdialog',{name:'Leave this recording?'})).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button',{name:'Keep editing'}))
  expect(title).toBeInTheDocument()
})
it('blocks publication until upload checks and saved metadata are ready without a gathering selector', async () => {
  show()
  expect(await screen.findByRole('button',{name:'Publish'})).toBeDisabled()
  expect(screen.queryByText('Gathering')).not.toBeInTheDocument()
  expect(screen.getByText('Publication is available after video checks pass.')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox',{name:'Recording title'}),{target:{value:'New title'}})
  expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
})
it('marks an empty title invalid and does not autosave it', async () => {
  show()
  const title = await screen.findByRole('textbox', {name:'Recording title'})
  await userEvent.clear(title)
  expect(title).toHaveAttribute('aria-invalid','true')
  expect(api.updateRecordingTitle).not.toHaveBeenCalled()
  expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
})

const source = {sourceId:'a'.repeat(32),recordingId:'r1',fileName:'service.mp4',sizeBytes:5,checksumSHA256:'b'.repeat(64),blockCount:1,state:'uploading' as const,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),confirmedBlocks:[],nextCursor:0}
it.each([true,false])('offers resume from the server reference only while its session is valid (%s)', async valid => {
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockResolvedValue({...source,expiresAt:new Date(Date.now()+(valid?60000:-60000)).toISOString()})
  show()
  await screen.findByRole('textbox',{name:'Recording title'})
  if(valid) expect(await screen.findByLabelText('Select original file to resume')).toBeInTheDocument()
  else expect(screen.queryByLabelText('Select original file to resume')).not.toBeInTheDocument()
})
it('resumes with the existing source instead of offering replacement', async () => {
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockResolvedValue(source)
  show()
  await userEvent.upload(await screen.findByLabelText('Select original file to resume'),new File(['video'],'copy.mp4',{type:'video/mp4'}))
  await waitFor(()=>expect(uploadRecording).toHaveBeenCalled())
  expect(vi.mocked(uploadRecording).mock.calls[0][8]).toBe(source.sourceId)
})
it.each([undefined,'a'.repeat(32)])('continues an unbound draft with persisted upload recovery metadata (%s)', async sourceId => {
  localStorage.setItem('hhc-recording-source:r1','original-key')
  if(sourceId) localStorage.setItem('hhc-recording-source:r1:source',sourceId)
  show()
  await userEvent.upload(await screen.findByLabelText('Select original file to resume'),new File(['video'],'service.mp4',{type:'video/mp4'}))
  await waitFor(()=>expect(uploadRecording).toHaveBeenCalled())
  const call=vi.mocked(uploadRecording).mock.calls[0]
  expect(call[1]).toBe('r1')
  expect(call[6]).toBe('original-key')
  expect(call[8]).toBe(sourceId)
  expect(api.createRecording).not.toHaveBeenCalled()
})
it('preserves unsaved published metadata when the interface language changes', async () => {
  api.getRecording.mockResolvedValue({...draft,status:'published'})
  show()
  fireEvent.change(await screen.findByRole('textbox',{name:'Recording title'}),{target:{value:'Unsaved title'}})
  await userEvent.click(screen.getByRole('button',{name:'Change language'}))
  await waitFor(()=>expect(document.documentElement.lang).toBe('zh-Hant'))
  expect(screen.getByRole('textbox',{name:'錄影標題'})).toHaveValue('Unsaved title')
  const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  expect(api.getRecording).toHaveBeenCalledTimes(1)
})
it('recovers processing polling after a temporary failure without reloading or losing edits',async()=>{
 api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
 api.getRecordingSource.mockResolvedValue({...source,state:'processing'})
 api.updateRecordingTitle.mockImplementationOnce(()=>new Promise(()=>{}))
 vi.useFakeTimers()
 try{
  await act(async()=>{show()})
  fireEvent.change(screen.getByRole('textbox',{name:'Recording title'}),{target:{value:'Unsaved title'}})
  api.getRecording.mockRejectedValueOnce(new TypeError('temporary refresh failure'))
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  expect(screen.getByRole('button',{name:'Reload'})).toBeInTheDocument()
  const readyAt=new Date().toISOString()
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId,packageId:'c'.repeat(32),readyAt,uploadedAt:readyAt,expiresAt:new Date(Date.now()+86400000).toISOString()})
  await act(()=>vi.advanceTimersByTimeAsync(10000))
  expect(screen.getByRole('textbox',{name:'Recording title'})).toHaveValue('Unsaved title')
  expect(screen.queryByRole('button',{name:'Reload'})).toBeNull()
  expect(api.getRecording.mock.calls.length).toBeGreaterThan(2)
 }finally{vi.useRealTimers()}
})
it('bounds consecutive processing polling failures',async()=>{
 api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
 api.getRecordingSource.mockResolvedValue({...source,state:'processing'})
 vi.useFakeTimers()
 try{
  await act(async()=>{show()})
  api.getRecording.mockRejectedValue(new TypeError('offline'))
  await act(()=>vi.advanceTimersByTimeAsync(600000))
  expect(api.getRecording).toHaveBeenCalledTimes(7)
  await act(()=>vi.advanceTimersByTimeAsync(600000))
  expect(api.getRecording).toHaveBeenCalledTimes(7)
  expect(screen.getByRole('button',{name:'Reload'})).toBeInTheDocument()
 }finally{vi.useRealTimers()}
})
it('restarts processing polling after an error and explicit reload', async () => {
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockResolvedValue({...source,state:'processing'})
  vi.useFakeTimers()
  try {
    await act(async()=>{show()})
    api.getRecording.mockRejectedValueOnce(new TypeError('temporary network failure'))
    await act(()=>vi.advanceTimersByTimeAsync(5000))
    fireEvent.click(screen.getByRole('button',{name:'Reload'}))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Reload'}))
    await act(()=>vi.advanceTimersByTimeAsync(0))
    expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
    const readyAt=new Date().toISOString()
    api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId,packageId:'c'.repeat(32),readyAt,uploadedAt:readyAt,expiresAt:new Date(Date.now()+86400000).toISOString()})
    await act(()=>vi.advanceTimersByTimeAsync(5000))
    expect(screen.getByRole('button',{name:'Publish'})).toBeEnabled()
  } finally {vi.useRealTimers()}
})
it('releases the upload warning only after durable finalization, without publishing', async () => {
  const accepted={...source,state:'finalizing' as const,completedAt:new Date().toISOString(),retryUntil:new Date(Date.now()+7*86400000).toISOString()}
  api.getRecording.mockResolvedValueOnce({...draft}).mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockResolvedValue(accepted)
  vi.mocked(uploadRecording).mockResolvedValueOnce(accepted)
  rememberRecordingFile('r1',new File(['video'],'service.mp4',{type:'video/mp4'}))
  const router=show()
  expect(await screen.findByText('Verifying source')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
  expect(api.publishRecording).not.toHaveBeenCalled()
  await waitFor(() => {
    const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);expect(event.defaultPrevented).toBe(false)
  })
  await userEvent.click(screen.getByRole('button',{name:'Back to list'}))
  await waitFor(()=>expect(router.state.location.pathname).toBe('/content/recordings'))
})
it('restores server processing after reopening, and retries without uploading again', async () => {
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockResolvedValue({...source,state:'failed',failureCode:'retry',retryUntil:new Date(Date.now()+86400000).toISOString()})
  api.retryRecordingSource.mockResolvedValue({...source,state:'queued'})
  show()
  await userEvent.click(await screen.findByRole('button',{name:'Retry processing'}))
  await waitFor(()=>expect(api.retryRecordingSource).toHaveBeenCalledWith('r1',source.sourceId))
  expect(await screen.findByText('Waiting to process')).toBeInTheDocument()
  expect(uploadRecording).not.toHaveBeenCalled()
  const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);expect(event.defaultPrevented).toBe(false)
})
it('does not retry after the source deadline', async () => {
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockResolvedValue({...source,state:'failed',failureCode:'retry',retryUntil:new Date(Date.now()-1).toISOString()})
  show()
  await screen.findByText('Source retry deadline:',{exact:false})
  expect(screen.queryByRole('button',{name:'Retry processing'})).not.toBeInTheDocument()
})
it('publishes only a ready HLS package on explicit action, without replacement controls', async () => {
  const bound={...draft,uploadedAt:new Date().toISOString(),readyAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString(),packageId:'c'.repeat(32)}
  api.getRecording.mockResolvedValue(bound)
  api.getRecordingPackage.mockResolvedValue({packageId:bound.packageId,state:'ready',sizeBytes:100})
  api.publishRecording.mockResolvedValue({...bound,status:'published',version:2})
  show()
  const publish=await screen.findByRole('button',{name:'Publish'})
  expect(publish).toBeEnabled();expect(api.publishRecording).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('Select video')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Remove file'})).not.toBeInTheDocument()
  expect(screen.queryByText(/To upload a video, return to the list/)).not.toBeInTheDocument()
  await userEvent.click(publish)
  await waitFor(()=>expect(api.publishRecording).toHaveBeenCalledWith('r1',1))
  expect(await screen.findByText('Published')).toBeInTheDocument()
})
it('shows the CLI recommendation without blocking the browser picker', async () => {
  show('/content/recordings')
  await userEvent.click(await screen.findByRole('button',{name:'Create'}))
  await userEvent.click(await screen.findByRole('menuitem',{name:'Upload recording'}))
  expect(screen.getByText(/We recommend HHC CLI/)).toBeInTheDocument()
  expect(screen.getByRole('link',{name:'Download CLI'})).toHaveAttribute('href','https://github.com/HallelujahHomeChurch/hhc-cli/releases')
  expect(screen.getByLabelText('Select video')).toBeEnabled()
})
it('lets another admin manage ready CLI media without uploader-owned status access', async () => {
  const bound={...draft,sourceId:source.sourceId,packageId:'c'.repeat(32),readyAt:new Date().toISOString(),uploadedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()}
  api.getRecording.mockResolvedValue(bound)
  api.getRecordingSource.mockRejectedValue(new CmsApiError(404,'not_found','Not found'))
  api.getRecordingPackage.mockRejectedValue(new CmsApiError(404,'not_found','Not found'))
  show()
  expect(await screen.findByRole('textbox',{name:'Recording title'})).toBeEnabled()
  expect(screen.getByRole('button',{name:'Publish'})).toBeEnabled()
  expect(api.getRecordingSource).not.toHaveBeenCalled()
  expect(api.getRecordingPackage).not.toHaveBeenCalled()
})
it('keeps metadata editable but publication disabled when another actor owns pending media', async () => {
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
  api.getRecordingSource.mockRejectedValue(new CmsApiError(404,'not_found','Not found'))
  show()
  expect(await screen.findByRole('textbox',{name:'Recording title'})).toBeEnabled()
  expect(screen.getByRole('button',{name:'Publish'})).toBeDisabled()
  expect(screen.queryByLabelText('Select original file to resume')).not.toBeInTheDocument()
})
it('does not let a write-only editor change published metadata', async () => {
  api.getRecording.mockResolvedValue({...draft,status:'published'})
  vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)
  show()
  expect(await screen.findByRole('textbox',{name:'Recording title'})).toBeDisabled()
  expect(screen.queryByRole('button',{name:'Publish'})).not.toBeInTheDocument()
})
it('preserves ready projection when a delayed metadata save returns its older media state', async () => {
  let finishUpload!: (value: RecordingSource) => void
  let finishSave!: (value: typeof draft) => void
  vi.mocked(uploadRecording).mockImplementation(() => new Promise(resolve => {finishUpload=resolve as typeof finishUpload}))
  api.updateRecordingTitle.mockImplementation(() => new Promise(resolve => {finishSave=resolve}))
  rememberRecordingFile('r1',new File(['video'],'service.mp4',{type:'video/mp4'}))
  show()
  const title=await screen.findByRole('textbox',{name:'Recording title'})
  fireEvent.change(title,{target:{value:'Updated title'}})
  await waitFor(()=>expect(api.updateRecordingTitle).toHaveBeenCalled(),{timeout:2500})
  const readyAt=new Date().toISOString()
  api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId,packageId:'c'.repeat(32),readyAt,uploadedAt:readyAt,expiresAt:new Date(Date.now()+86400000).toISOString()})
  api.getRecordingSource.mockResolvedValue({...source,state:'ready'})
  api.getRecordingPackage.mockResolvedValue({state:'ready',sizeBytes:100})
  finishUpload({...source,state:'ready'})
  await screen.findByText('Checks passed')
  finishSave({...draft,title:'Updated title',version:2})
  await waitFor(()=>expect(screen.getByRole('button',{name:'Publish'})).toBeEnabled())
})

it('autosaves optional plain recording description with the current title and version',async()=>{
 show();const description=await screen.findByRole('textbox',{name:'Video description'});
 expect(description).toHaveValue('');fireEvent.change(description,{target:{value:'Sunday gathering\n<script>plain text</script>'}});
 await waitFor(()=>expect(api.updateRecordingTitle).toHaveBeenCalledWith('r1',1,draft.title,'Sunday gathering\n<script>plain text</script>'));
});
it('counts description Unicode code points and rejects more than 5000',async()=>{
 show();const description=await screen.findByRole('textbox',{name:'Video description'});
 fireEvent.change(description,{target:{value:'😀'.repeat(5000)}});expect(description).toHaveAttribute('aria-invalid','false');
 fireEvent.change(description,{target:{value:'😀'.repeat(5001)}});expect(description).toHaveAttribute('aria-invalid','true');
 await new Promise(resolve=>setTimeout(resolve,850));expect(api.updateRecordingTitle).not.toHaveBeenCalled();
});
it('applies the existing write and published-recording permission gate to descriptions',async()=>{
 api.getRecording.mockResolvedValue({...draft,status:'published',description:'Existing text'});
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>);
 show();expect(await screen.findByRole('textbox',{name:'Video description'})).toBeDisabled();
});

it('closes live viewing independently of automatic publication and recording',async()=>{
 const capture={captureId:'a'.repeat(32),liveEnabled:true,liveState:'live',autoPublish:'pending'};
 api.getRecording.mockResolvedValue({...draft,capture});
 api.closeRecordingLive.mockImplementation(async()=>{const closed={...capture,liveEnabled:false};api.getRecording.mockResolvedValue({...draft,capture:closed});return {capture:closed};});
 show();await userEvent.click(await screen.findByRole('button',{name:'Stop live viewing'}));
 const dialog=screen.getByRole('alertdialog');expect(dialog).toHaveTextContent('Recording and automatic publication continue');
 await userEvent.click(within(dialog).getByRole('button',{name:'Stop live viewing'}));
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Stop live viewing'})).not.toBeInTheDocument());
 expect(api.closeRecordingLive).toHaveBeenCalledWith('r1',capture.captureId,expect.any(String),expect.any(AbortSignal));
 expect(api.cancelRecordingAutoPublish).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Cancel automatic publication'})).toBeEnabled();
});
it('retries a lost automatic-publication cancellation with the same operation key',async()=>{
 const capture={captureId:'a'.repeat(32),liveEnabled:true,liveState:'live',autoPublish:'pending'};
 api.getRecording.mockResolvedValue({...draft,capture});api.cancelRecordingAutoPublish.mockRejectedValueOnce(new Error('Response lost')).mockResolvedValue({capture:{...capture,autoPublish:'cancelled'}});
 show();
 for(let attempt=0;attempt<2;attempt++){
  await userEvent.click(await screen.findByRole('button',{name:'Cancel automatic publication'}));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Cancel automatic publication'}));
  await waitFor(()=>expect(api.cancelRecordingAutoPublish).toHaveBeenCalledTimes(attempt+1));
 }
 expect(api.cancelRecordingAutoPublish.mock.calls[0][2]).toBe(api.cancelRecordingAutoPublish.mock.calls[1][2]);expect(api.closeRecordingLive).not.toHaveBeenCalled();
});
it('does not expose live controls to read/write-only staff',async()=>{
 api.getRecording.mockResolvedValue({...draft,capture:{captureId:'a'.repeat(32),liveEnabled:true,liveState:'live',autoPublish:'pending'}});
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>);
 show();await screen.findByRole('textbox',{name:'Recording title'});
 expect(screen.queryByRole('button',{name:'Stop live viewing'})).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'Cancel automatic publication'})).not.toBeInTheDocument();
});

it('reflects background publication without silently adopting a conflicting edited version',async()=>{
 const capture={captureId:'a'.repeat(32),liveEnabled:true,liveState:'live',autoPublish:'cancelled'};
 api.getRecording.mockResolvedValue({...draft,status:'published',capture});
 vi.useFakeTimers();
 try{
  await act(async()=>{show()});fireEvent.change(screen.getByRole('textbox',{name:'Recording title'}),{target:{value:'My unsaved edit'}});
  api.getRecording.mockResolvedValue({...draft,status:'published',title:'Another staff edit',version:2,capture});
  await act(()=>vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByRole('textbox',{name:'Recording title'})).toHaveValue('My unsaved edit');
  expect(screen.getByRole('alert')).toHaveTextContent('This recording changed');
  fireEvent.click(screen.getByRole('button',{name:'Save changes'}));
  expect(api.updateRecordingTitle).toHaveBeenCalledWith('r1',1,'My unsaved edit');
 }finally{vi.useRealTimers()}
});
it('reflects automatic publication on a clean editor without requiring a reload',async()=>{
 const capture={captureId:'a'.repeat(32),liveEnabled:false,liveState:'ended',autoPublish:'pending'};
 api.getRecording.mockResolvedValue({...draft,capture});
 vi.useFakeTimers();
 try{
  await act(async()=>{show()});expect(screen.getByRole('button',{name:'Publish'})).toBeInTheDocument();
  expect(screen.getByText(/Publish automatically when ready/)).toBeInTheDocument();
  expect(screen.queryByText(/Automatic publication cancelled/)).toBeNull();
  api.getRecording.mockResolvedValue({...draft,status:'published',version:2,capture:{...capture,autoPublish:'published'}});
  await act(()=>vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText(/Member live viewing is closed · Published/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Publish'})).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'Cancel automatic publication'})).not.toBeInTheDocument();
 }finally{vi.useRealTimers()}
});

it.each(['publish','unpublish'] as const)('ignores a delayed poll older than a successful %s mutation',async(kind)=>{
 const capture={captureId:'a'.repeat(32),liveEnabled:true,liveState:'live',autoPublish:'cancelled'};
 const initial={...draft,status:kind==='publish'?'draft':'published',capture,packageId:'b'.repeat(32),readyAt:new Date().toISOString(),uploadedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()};
 let finishPoll!:(value:typeof initial)=>void;
 api.getRecording.mockResolvedValueOnce(initial).mockImplementationOnce(()=>new Promise(resolve=>{finishPoll=resolve}));
 const next={...initial,status:kind==='publish'?'published':'draft',version:2};
 api.publishRecording.mockResolvedValue(next);api.unpublishRecording.mockResolvedValue(next);
 vi.useFakeTimers();
 try{
  await act(async()=>{show()});await act(()=>vi.advanceTimersByTimeAsync(5000));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:kind==='publish'?'Publish':'Unpublish'}));});
  if(kind==='unpublish')await act(async()=>{fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Unpublish'}));});
  expect(screen.getByRole('button',{name:kind==='publish'?'Unpublish':'Publish'})).toBeEnabled();
  await act(async()=>{finishPoll(initial)});
  expect(screen.getByRole('button',{name:kind==='publish'?'Unpublish':'Publish'})).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox',{name:'Recording title'}),{target:{value:'After mutation'}});
  if(kind==='publish')await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Save changes'}));});
  else await act(()=>vi.advanceTimersByTimeAsync(800));
  expect(api.updateRecordingTitle).toHaveBeenCalledWith('r1',2,'After mutation');
 }finally{vi.useRealTimers()}
});

it('preserves current dirty fields, version and conflict when a clean-start upload completes',async()=>{
 let finishUpload!:(value:RecordingSource)=>void;
 vi.mocked(uploadRecording).mockImplementation(()=>new Promise(resolve=>{finishUpload=resolve}));
 api.updateRecordingTitle.mockRejectedValue(new CmsApiError(412,'version_conflict','Changed'));
 rememberRecordingFile('r1',new File(['video'],'service.mp4',{type:'video/mp4'}));
 vi.useFakeTimers();
 try{
  await act(async()=>{show()});expect(uploadRecording).toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox',{name:'Recording title'}),{target:{value:'My title'}});
  fireEvent.change(screen.getByRole('textbox',{name:'Video description'}),{target:{value:'My description'}});
  await act(()=>vi.advanceTimersByTimeAsync(800));
  expect(screen.getByRole('alert')).toHaveTextContent('This recording changed');
  const readyAt=new Date().toISOString();
  api.getRecording.mockResolvedValue({...draft,title:'Foreign title',description:'Foreign description',version:2,packageId:'c'.repeat(32),readyAt,uploadedAt:readyAt,expiresAt:new Date(Date.now()+86400000).toISOString()});
  await act(async()=>{finishUpload({...source,state:'ready'})});
  expect(screen.getByText('Checks passed')).toBeInTheDocument();
  expect(screen.getByRole('textbox',{name:'Recording title'})).toHaveValue('My title');
  expect(screen.getByRole('textbox',{name:'Video description'})).toHaveValue('My description');
  expect(screen.getByRole('alert')).toHaveTextContent('This recording changed');
  await act(async()=>{fireEvent.click(within(screen.getByRole('alert')).getByRole('button',{name:'Save changes'}))});
  expect(api.updateRecordingTitle).toHaveBeenLastCalledWith('r1',1,'My title','My description');
 }finally{vi.useRealTimers()}
});

it('routes active B1 cover management to its control room and switches to VOD after readiness',async()=>{
 const capture={captureId:'a'.repeat(32),liveEnabled:true,liveState:'ended',autoPublish:'pending'}
 api.getRecording.mockResolvedValue({...draft,capture,sourceId:source.sourceId})
 api.getRecordingSource.mockResolvedValue({...source,state:'processing'})
 api.getBroadcast.mockResolvedValue({cover:{selection:{mode:'custom'},coverState:'ready'}})
 vi.useFakeTimers()
 try{
  await act(async()=>{show()})
  expect(screen.getByRole('link',{name:'Manage thumbnail in control room'})).toBeInTheDocument()
  expect(api.getLiveCoverSettings).not.toHaveBeenCalled()
  api.getRecording.mockRejectedValueOnce(new TypeError('temporary network failure'))
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  const readyAt=new Date().toISOString()
  api.getRecording.mockResolvedValue({...draft,status:'published',version:3,capture:{...capture,autoPublish:'published'},sourceId:source.sourceId,packageId:'c'.repeat(32),readyAt,uploadedAt:readyAt,expiresAt:new Date(Date.now()+86400000).toISOString()})
  await act(()=>vi.advanceTimersByTimeAsync(10000))
  expect(screen.getByRole('button',{name:'Unpublish'})).toBeEnabled()
  expect(screen.queryByRole('link',{name:'Manage thumbnail in control room'})).toBeNull()
  expect(api.listRecordingCovers).toHaveBeenCalled()
  expect(api.getBroadcast).toHaveBeenCalledOnce()
 }finally{vi.useRealTimers()}
})

it.each([401,403,404])('stops recording polling on terminal %s responses',async(status)=>{
 api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
 api.getRecordingSource.mockResolvedValue({...source,state:'processing'})
 vi.useFakeTimers()
 try{
  await act(async()=>{show()})
  api.getRecording.mockRejectedValue(new CmsApiError(status,'denied','Unavailable'))
  await act(()=>vi.advanceTimersByTimeAsync(600000))
  expect(api.getRecording).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('button',{name:'Reload'})).toBeInTheDocument()
 }finally{vi.useRealTimers()}
})

it.each([401,503])('handles account refresh %s without treating it as a CMS error',async(status)=>{
 api.getRecording.mockResolvedValue({...draft,sourceId:source.sourceId})
 api.getRecordingSource.mockResolvedValue({...source,state:'processing'})
 vi.useFakeTimers()
 try{
  await act(async()=>{show()})
  api.getRecording.mockRejectedValueOnce(new AccountSessionError(status,'refresh_failed'))
  await act(()=>vi.advanceTimersByTimeAsync(5000))
  await act(()=>vi.advanceTimersByTimeAsync(10000))
  expect(api.getRecording).toHaveBeenCalledTimes(status===503?3:2)
  if(status===503)expect(screen.queryByRole('button',{name:'Reload'})).toBeNull()
 }finally{vi.useRealTimers()}
})

it('returns completed live recordings to the Live library and hides ingest controls',async()=>{
 api.getRecording.mockResolvedValue({...draft,isBroadcast:true,broadcastStartedAt:'2026-10-16T01:00:00Z',capture:{captureId:'capture',state:'validating',liveEnabled:true,autoPublish:{state:'pending'}}})
 const router=show();await screen.findByDisplayValue('service')
 expect(screen.queryByText('OBS capture')).toBeNull()
 expect(document.querySelector('input[type="file"]')).toBeNull()
 expect(api.getLiveCoverSettings).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'Back to list'}))
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts'))
})
it('returns to the Live library after deleting a completed live recording',async()=>{
 api.getRecording.mockResolvedValue({...draft,isBroadcast:true,readyAt:'2026-10-16T02:00:00Z'})
 const router=show();await userEvent.click(await screen.findByRole('button',{name:'Delete'}))
 await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Delete'}))
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts'))
})

it('retains read-only broadcast origin after a metadata mutation returns the frozen recording shape',async()=>{
 api.getRecording.mockResolvedValue({...draft,isBroadcast:true,broadcastStartedAt:'2026-10-16T01:00:00Z'})
 const router=show()
 const field=await screen.findByRole('textbox',{name:'Recording title'})
 fireEvent.change(field,{target:{value:'Changed live title'}})
 await waitFor(()=>expect(api.updateRecordingTitle).toHaveBeenCalled())
 await screen.findByText('Details saved')
 expect(screen.getByText('Live started')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Back to list'}))
 await waitFor(()=>expect(router.state.location.pathname).toBe('/content/broadcasts'))
})
