import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { uploadRecording } from '../../lib/recording-upload'
import { LocaleProvider } from '../../preferences/locale-context'
import { RecordingDetailPage } from './RecordingDetailPage'
import { RecordingListPage } from './RecordingListPage'
import { rememberRecordingFile } from './pending-file'

vi.mock('../../auth/auth-context', () => ({useAuth: vi.fn()}))
vi.mock('../../lib/recording-upload', () => ({uploadRecording: vi.fn()}))
const draft = {id: 'r1', title: 'service', uploadedAt: null, expiresAt: null, featured: false, hidden: false, status: 'draft', version: 1}
const api = {listRecordings: vi.fn(), getRecordingUpload:vi.fn(), createRecording: vi.fn(), getRecording: vi.fn(), listRecordingFiles: vi.fn(), updateRecordingTitle: vi.fn(), setRecordingExposure: vi.fn(), publishRecording: vi.fn()}
function show(path = '/content/recordings/r1') {
  const wrap = (element: React.ReactNode) => <LocaleProvider><ToastProvider dismissLabel="Close">{element}</ToastProvider></LocaleProvider>
  const router = createMemoryRouter([{path:'/content/recordings',element:wrap(<RecordingListPage />)}, {path:'/content/recordings/:recordingId',element:wrap(<RecordingDetailPage />)}], {initialEntries:[path]})
  render(<RouterProvider router={router} />)
  return router
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear()
  api.getRecording.mockResolvedValue({...draft}); api.listRecordings.mockResolvedValue([]); api.listRecordingFiles.mockResolvedValue([])
  api.createRecording.mockResolvedValue({...draft}); api.updateRecordingTitle.mockImplementation(async (_id, _v, title) => ({...draft, title, version:2}))
  vi.mocked(useAuth).mockReturnValue({cmsApi:api, profile:{permissions:['cms:recordings:read','cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
  vi.mocked(uploadRecording).mockImplementation(async (_api, _id, _file, progress, signal) => {progress('uploading',0.4); return new Promise((_resolve,reject) => signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))))})
})
it('starts with file selection and navigates to the same editor without asking for a gathering first', async () => {
  const router=show('/content/recordings')
  await userEvent.click(await screen.findByRole('button',{name:/Add recording/}))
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
it('does not offer a resume picker without a known local upload session', async () => {
  api.listRecordingFiles.mockResolvedValue([{assetVersionId:'v1',fileName:'service.mp4',sizeBytes:10,status:'created'}])
  show()
  await screen.findByRole('textbox',{name:'Recording title'})
  expect(screen.queryByLabelText('Select original file to resume')).not.toBeInTheDocument()
})
it.each([true,false])('offers resume only while its known session is valid (%s)', async valid => {
  localStorage.setItem('hhc-recording-upload:r1:service.mp4:10:100:session','s1')
  localStorage.setItem('hhc-recording-upload:r1:service.mp4:10:100','original-key')
  api.listRecordingFiles.mockResolvedValue([{assetVersionId:'v1',fileName:'service.mp4',sizeBytes:10,status:'created'}])
  api.getRecordingUpload.mockResolvedValue({id:'s1',assetVersionId:'v1',status:'created',expiresAt:new Date(Date.now()+(valid?60000:-60000)).toISOString()})
  show()
  await waitFor(()=>expect(api.getRecordingUpload).toHaveBeenCalledWith('r1','s1',expect.any(AbortSignal)))
  if(valid) expect(await screen.findByLabelText('Select original file to resume')).toBeInTheDocument()
  else expect(screen.queryByLabelText('Select original file to resume')).not.toBeInTheDocument()
})
it('resumes identical bytes using the original key despite changed file metadata', async () => {
  const storageKey='hhc-recording-upload:r1:old-name.mp4:5:100'
  localStorage.setItem(storageKey,'original-key');localStorage.setItem(`${storageKey}:session`,'s1')
  api.listRecordingFiles.mockResolvedValue([{assetVersionId:'v1',fileName:'old-name.mp4',sizeBytes:5,status:'created'}])
  api.getRecordingUpload.mockResolvedValue({id:'s1',assetVersionId:'v1',status:'created',expiresAt:new Date(Date.now()+60000).toISOString()})
  show()
  const input=await screen.findByLabelText('Select original file to resume')
  await userEvent.upload(input,new File(['video'],'copied-name.mp4',{type:'video/mp4',lastModified:200}))
  await waitFor(()=>expect(uploadRecording).toHaveBeenCalled())
  expect(vi.mocked(uploadRecording).mock.calls[0][6]).toBe('original-key')
})
it('retains the first draft file after upload and allows leaving during server validation', async () => {
  const file={assetVersionId:'v1',fileName:'service.mp4',sizeBytes:10,status:'validating',durationSeconds:0}
  api.getRecording.mockResolvedValueOnce({...draft}).mockResolvedValue({...draft,primaryAssetVersionId:'v1'})
  api.listRecordingFiles.mockResolvedValueOnce([]).mockResolvedValue([file])
  vi.mocked(uploadRecording).mockResolvedValueOnce({id:'s1',assetVersionId:'v1',recordingId:'r1',fileName:'service.mp4',status:'validating',sizeBytes:10,expiresAt:new Date(Date.now()+86400000).toISOString(),uploadedAt:new Date().toISOString()})
  rememberRecordingFile('r1',new File(['video'],'service.mp4',{type:'video/mp4'}))
  const router=show()
  expect(await screen.findByText('Draft video')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Remove file'})).not.toBeInTheDocument()
  const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);expect(event.defaultPrevented).toBe(false)
  await userEvent.click(screen.getByRole('button',{name:'Back to list'}))
  await waitFor(()=>expect(router.state.location.pathname).toBe('/content/recordings'))
})
it('publishes the single ready file only on explicit action', async () => {
  const bound={...draft,uploadedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString(),primaryAssetVersionId:'v1'}
  api.getRecording.mockResolvedValue(bound)
  api.listRecordingFiles.mockResolvedValue([{assetVersionId:'v1',fileName:'service.mp4',sizeBytes:10,status:'ready',durationSeconds:10}])
  api.publishRecording.mockResolvedValue({...bound,status:'published',version:2})
  show()
  const publish=await screen.findByRole('button',{name:'Publish'})
  expect(publish).toBeEnabled();expect(api.publishRecording).not.toHaveBeenCalled()
  await userEvent.click(publish)
  await waitFor(()=>expect(api.publishRecording).toHaveBeenCalledWith('r1',1))
  expect(await screen.findByText('Published')).toBeInTheDocument()
})
it('does not let a write-only editor change published metadata', async () => {
  api.getRecording.mockResolvedValue({...draft,status:'published'})
  vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:read','cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)
  show()
  expect(await screen.findByRole('textbox',{name:'Recording title'})).toBeDisabled()
  expect(screen.queryByRole('button',{name:'Publish'})).not.toBeInTheDocument()
})
it('does not offer replacement, deletion or another upload after a file is ready', async () => {
  const bound={...draft,uploadedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString(),primaryAssetVersionId:'v1'}
  const first={assetVersionId:'v1',fileName:'original.mp4',sizeBytes:10,status:'ready',durationSeconds:10}
  api.getRecording.mockResolvedValue(bound)
  api.listRecordingFiles.mockResolvedValue([first])
  api.publishRecording.mockResolvedValue({...bound,status:'published',version:2})
  show()
  await screen.findByText('original.mp4')
  expect(screen.queryByLabelText('Select video')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Remove file'})).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
})
