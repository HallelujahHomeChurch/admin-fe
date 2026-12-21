import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {beforeEach,expect,it,vi} from 'vitest'
import {useEffect} from 'react'
import {RecordingCoverEditor} from './RecordingCoverEditor'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'

vi.mock('../../lib/recording-cover-image',()=>({validateRecordingCoverSource:async()=>true}))
vi.mock('../../lib/banner-crop',()=>({createCroppedImageBlob:async()=>new Blob(['jpeg'],{type:'image/jpeg'})}))
vi.mock('react-easy-crop',()=>({default:function MockCropper({onCropComplete}:{onCropComplete:(a:object,b:object)=>void}){
 // Match the cropper callback after its initial image layout, not every parent render.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{onCropComplete({},{x:0,y:0,width:1280,height:720})},[])
 return <span>Crop preview</span>
}}))
beforeEach(()=>{
 document.cookie=getAdminLocaleCookie('en')
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:test')
 vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})
})
it('ignores a stale cover list after a refresh',async()=>{
  let finish!: (value:unknown)=>void
  const pending=new Promise(resolve=>{finish=resolve})
  const api={
    listRecordingCovers:vi.fn().mockReturnValueOnce(pending).mockResolvedValue({
      items:[{id:'new',uploadId:'new',kind:'custom',state:'ready'}],recordingVersion:2,
    }),
    uploadRecordingCover:vi.fn(),
    getRecordingCoverContent:vi.fn().mockRejectedValue(new Error('no preview')),
  }
  const props={api,id:'r1',ready:true,disabled:false,value:null,onChange:vi.fn(),onBusyChange:vi.fn()}
  const editor=(key:number)=><LocaleProvider><RecordingCoverEditor {...props} refreshKey={key}/></LocaleProvider>
  const view=render(editor(1))
  const signal=api.listRecordingCovers.mock.calls[0][1]
  view.rerender(editor(2))
  expect(signal.aborted).toBe(true)
  await screen.findByRole('radio',{name:'Custom cover'})
  await act(async()=>{finish({items:[],recordingVersion:1});await pending})
  fireEvent.click(screen.getByRole('radio',{name:'Custom cover'}))
  expect(props.onChange).toHaveBeenCalledWith({mode:'custom',uploadId:'new'})
})

it.each(['pending','ready'])('keeps accepted %s uploads busy until ready and proposes selection without saving',async(state)=>{
 const onChange=vi.fn(),onBusyChange=vi.fn()
 const api={listRecordingCovers:vi.fn().mockResolvedValue({items:[],recordingVersion:1}),uploadRecordingCover:vi.fn().mockResolvedValue({uploadId:'new',state:'pending'}),getRecordingCoverContent:vi.fn().mockRejectedValue(new Error('pending'))}
 if(state==='ready')api.uploadRecordingCover.mockImplementation(async()=>{
  api.listRecordingCovers.mockResolvedValue({items:[{id:'new-0',uploadId:'new',kind:'custom',state:'ready'}],recordingVersion:1})
  return {uploadId:'new',state:'ready'}
 })
 const props={api,id:'r1',ready:true,disabled:false,value:null,onChange,onBusyChange,refreshKey:1}
 const view=render(<LocaleProvider><RecordingCoverEditor {...props}/></LocaleProvider>)
 const input=view.container.querySelector('input[type=file]')!
 fireEvent.change(input,{target:{files:[new File(['png'],'cover.png',{type:'image/png'})]}})
 fireEvent.click(await screen.findByRole('button',{name:'Use this crop'}))
 await waitFor(()=>expect(api.uploadRecordingCover).toHaveBeenCalled())
 if(state==='pending') {
  await waitFor(()=>expect(onBusyChange).toHaveBeenLastCalledWith(true))
  expect(onChange).not.toHaveBeenCalled()
  api.listRecordingCovers.mockResolvedValue({items:[{id:'new-0',uploadId:'new',kind:'custom',state:'ready'}],recordingVersion:1})
  view.rerender(<LocaleProvider><RecordingCoverEditor {...props} refreshKey={2}/></LocaleProvider>)
 }
 await waitFor(()=>expect(onChange).toHaveBeenCalledWith({mode:'custom',uploadId:'new'}))
 await waitFor(()=>expect(onBusyChange).toHaveBeenLastCalledWith(false))
})
it('offers newest custom upload when automatic cover is selected',async()=>{
 const api={listRecordingCovers:vi.fn().mockResolvedValue({items:[{id:'new-0',uploadId:'new',kind:'custom',state:'ready'},{id:'old-0',uploadId:'old',kind:'custom',state:'ready'}],recordingVersion:1}),uploadRecordingCover:vi.fn(),getRecordingCoverContent:vi.fn().mockRejectedValue(new Error('no preview'))}
 const onChange=vi.fn()
 render(<LocaleProvider><RecordingCoverEditor api={api} id="r1" ready disabled={false} value={{mode:'auto',candidateId:'auto'}} onChange={onChange} onBusyChange={()=>{}} refreshKey={1}/></LocaleProvider>)
 fireEvent.click(await screen.findByRole('radio',{name:'Custom cover'}))
 expect(onChange).toHaveBeenCalledWith({mode:'custom',uploadId:'new'})
})
it('shows a custom cover tile during upload and processing without replacing the saved cover',async()=>{
 let accept!:(value:{uploadId:string;state:'pending'})=>void
 const api={listRecordingCovers:vi.fn().mockResolvedValue({items:[],recordingVersion:1}),uploadRecordingCover:vi.fn(()=>new Promise<{uploadId:string;state:'pending'}>(resolve=>{accept=resolve})),getRecordingCoverContent:vi.fn().mockRejectedValue(new Error('pending'))}
 const onChange=vi.fn()
 const view=render(<LocaleProvider><RecordingCoverEditor api={api} id="r1" ready disabled={false} value={null} onChange={onChange} onBusyChange={()=>{}} refreshKey={1}/></LocaleProvider>)
 fireEvent.change(view.container.querySelector('input[type=file]')!,{target:{files:[new File(['png'],'cover.png',{type:'image/png'})]}})
 fireEvent.click(await screen.findByRole('button',{name:'Use this crop'}))
 const tile=await screen.findByRole('status',{name:'Custom cover'})
 expect(tile).toHaveAttribute('aria-busy','true')
 expect(tile.querySelector('img')).toHaveAttribute('src','blob:test')
 expect(tile).toHaveTextContent('Uploading cover')
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
 await act(async()=>{accept({uploadId:'new',state:'pending'})})
 expect(screen.getByRole('status',{name:'Custom cover'})).toBeInTheDocument()
 expect(screen.getByRole('status',{name:'Custom cover'})).toHaveTextContent('Processing cover')
 expect(onChange).not.toHaveBeenCalled()
 view.unmount()
 expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
})
it('keeps the saved selection on failure and allows a new upload',async()=>{
 const api={listRecordingCovers:vi.fn().mockResolvedValue({items:[],recordingVersion:1}),uploadRecordingCover:vi.fn().mockRejectedValue(new Error('offline')),getRecordingCoverContent:vi.fn().mockRejectedValue(new Error('no preview'))}
 const onChange=vi.fn(),busy=vi.fn()
 const view=render(<LocaleProvider><RecordingCoverEditor api={api} id="r1" ready disabled={false} value={{mode:'auto',candidateId:'saved'}} onChange={onChange} onBusyChange={busy} refreshKey={1}/></LocaleProvider>)
 fireEvent.change(view.container.querySelector('input[type=file]')!,{target:{files:[new File(['png'],'cover.png',{type:'image/png'})]}})
 fireEvent.click(await screen.findByRole('button',{name:'Use this crop'}))
 expect(await screen.findByRole('alert')).toHaveTextContent('Could not load covers')
 await waitFor(()=>expect(busy).toHaveBeenLastCalledWith(false))
 expect(screen.queryByRole('status',{name:'Custom cover'})).not.toBeInTheDocument()
 expect(onChange).not.toHaveBeenCalled()
 expect(view.container.querySelector('input[type=file]')).not.toBeDisabled()
 expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
})
