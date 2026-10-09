import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {LiveCoverSettingsEditor} from './LiveCoverSettingsEditor'
import {LocaleProvider,useLocale} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {CmsApiError} from '../../lib/cms-api'

vi.mock('./RecordingCoverUploadField',()=>({RecordingCoverUploadField:({uploadImage,onUploaded,disabled}:{uploadImage:Function;onUploaded:Function;disabled:boolean})=><button disabled={disabled} onClick={()=>void uploadImage(new Blob(['jpeg'],{type:'image/jpeg'}),'upload-key').then(onUploaded)}>Upload sample</button>}))
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:cover');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{})})
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks()})
function api(){return {getLiveCoverSettings:vi.fn().mockResolvedValue({revision:4,selection:{mode:'auto'},coverState:'waiting'}),setLiveCoverSettings:vi.fn(),uploadLiveCover:vi.fn().mockResolvedValue({uploadId:'new-cover',state:'pending'}),getLiveCoverUpload:vi.fn().mockResolvedValue({uploadId:'new-cover',state:'pending'}),getLiveCoverContent:vi.fn().mockResolvedValue(new Blob(['jpeg']))}}
it('waits for processing and an explicit save before changing the saved default',async()=>{
 const client=api(),dirty=vi.fn();vi.useFakeTimers()
 await act(async()=>{render(<LocaleProvider><LiveCoverSettingsEditor api={client} scope="defaults" disabled={false} onDirtyChange={dirty}/></LocaleProvider>)})
 fireEvent.click(screen.getByRole('radio',{name:'Upload a fixed thumbnail'}))
 expect(screen.getByRole('button',{name:'Save thumbnail settings'})).toBeDisabled()
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Upload sample'})))
 expect(screen.getByRole('button',{name:'Save thumbnail settings'})).toBeDisabled()
 expect(client.setLiveCoverSettings).not.toHaveBeenCalled()
 client.getLiveCoverUpload.mockResolvedValue({uploadId:'new-cover',state:'ready'})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByRole('button',{name:'Save thumbnail settings'})).toBeEnabled()
 client.setLiveCoverSettings.mockResolvedValue({revision:5,selection:{mode:'custom',uploadId:'new-cover'},coverState:'ready',coverId:'new-cover'})
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save thumbnail settings'})))
 expect(client.setLiveCoverSettings).toHaveBeenCalledWith('defaults',4,{mode:'custom',uploadId:'new-cover'},expect.any(String),expect.any(AbortSignal))
 expect(dirty).toHaveBeenLastCalledWith(false)
})
it('preserves the revision and retry key after a lost response and a locale change',async()=>{
 const client=api();client.getLiveCoverSettings.mockResolvedValue({revision:7,selection:{mode:'custom',uploadId:'fixed'},coverState:'ready',coverId:'fixed'})
 client.setLiveCoverSettings.mockRejectedValueOnce(new Error('response lost')).mockResolvedValue({revision:8,selection:{mode:'auto'},coverState:'waiting'})
 let locale!:ReturnType<typeof useLocale>['setLocale'];function Control(){locale=useLocale().setLocale;return null}
 render(<LocaleProvider><Control/><LiveCoverSettingsEditor api={client} scope="defaults" disabled={false} onDirtyChange={()=>{}}/></LocaleProvider>)
 await waitFor(()=>expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeChecked())
 fireEvent.click(screen.getByRole('radio',{name:'Capture a live frame automatically'}));fireEvent.click(screen.getByRole('button',{name:'Save thumbnail settings'}))
 await screen.findByRole('alert');act(()=>locale('zh-Hant'))
 fireEvent.click(screen.getByRole('button',{name:'儲存縮圖設定'}));await screen.findByText('縮圖設定已儲存。')
 expect(client.setLiveCoverSettings.mock.calls[0].slice(0,4)).toEqual(client.setLiveCoverSettings.mock.calls[1].slice(0,4))
 expect(client.getLiveCoverSettings).toHaveBeenCalledOnce()
})
it('shows the inherited choice while disabling staff without publication capability',async()=>{
 const client=api();client.getLiveCoverSettings.mockResolvedValue({revision:1,selection:{mode:'custom',uploadId:'fixed'},coverState:'ready',coverId:'fixed',inheritedRevision:7})
 const scope={recordingId:'one',captureId:'a'.repeat(32)}
 render(<LocaleProvider><LiveCoverSettingsEditor api={client} scope={scope} disabled onDirtyChange={()=>{}}/></LocaleProvider>)
 await waitFor(()=>expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeChecked())
 expect(screen.getByRole('radio',{name:'Capture a live frame automatically'})).toBeDisabled()
 expect(screen.getByRole('button',{name:'Save thumbnail settings'})).toBeDisabled()
 expect(client.getLiveCoverSettings).toHaveBeenCalledWith(scope,expect.any(AbortSignal))
})
it('keeps a conflicting draft until the user confirms a reload',async()=>{
 const client=api();client.getLiveCoverSettings.mockResolvedValue({revision:3,selection:{mode:'custom',uploadId:'fixed'},coverState:'ready',coverId:'fixed'})
 client.setLiveCoverSettings.mockRejectedValue(new CmsApiError(412,'version_conflict','Changed'))
 render(<LocaleProvider><LiveCoverSettingsEditor api={client} scope="defaults" disabled={false} onDirtyChange={()=>{}}/></LocaleProvider>)
 await waitFor(()=>expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeChecked())
 fireEvent.click(screen.getByRole('radio',{name:'Capture a live frame automatically'}));fireEvent.click(screen.getByRole('button',{name:'Save thumbnail settings'}))
 await screen.findByRole('alert');expect(screen.getByRole('radio',{name:'Capture a live frame automatically'})).toBeChecked()
 fireEvent.click(screen.getByRole('button',{name:'Reload'}));expect(client.getLiveCoverSettings).toHaveBeenCalledOnce()
 expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
})

it.each(['ready','failed'])('polls a saved auto selection after initially loading a ready fixed image (%s)',async(state)=>{
 const client=api(),scope={recordingId:'one',captureId:'a'.repeat(32)}
 client.getLiveCoverSettings.mockResolvedValue({revision:1,selection:{mode:'custom',uploadId:'fixed'},coverState:'ready',coverId:'fixed'})
 client.setLiveCoverSettings.mockResolvedValue({revision:2,selection:{mode:'auto'},coverState:'waiting'})
 vi.useFakeTimers()
 await act(async()=>render(<LocaleProvider><LiveCoverSettingsEditor api={client} scope={scope} disabled={false} onDirtyChange={()=>{}}/></LocaleProvider>))
 fireEvent.click(screen.getByRole('radio',{name:'Capture a live frame automatically'}))
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Save thumbnail settings'})))
 client.getLiveCoverSettings.mockResolvedValue({revision:2,selection:{mode:'auto'},coverState:state,...(state==='ready'?{coverId:'auto-frame'}:{})})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(client.getLiveCoverSettings).toHaveBeenCalledTimes(2)
 if(state==='ready')expect(client.getLiveCoverContent).toHaveBeenCalledWith(scope,'auto-frame',expect.any(AbortSignal))
 else expect(screen.getByText('Could not create a thumbnail. Upload a fixed image instead.')).toBeInTheDocument()
})
