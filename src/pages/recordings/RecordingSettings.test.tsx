import {act, render, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {expect, it, vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider,useLocale} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {RecordingSettings} from './RecordingSettings'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
it('requires impact preview and explicit confirmation, preserving the retry key',async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getLiveCoverSettings:vi.fn().mockResolvedValue({revision:1,selection:{mode:'auto'},coverState:'waiting'}),getRecordingRetentionPolicy:vi.fn().mockResolvedValue({retentionDays:30,revision:1,activatedAt:null}),previewRecordingRetentionPolicy:vi.fn().mockResolvedValue({previewId:'p1',retentionDays:14,revision:1,evaluatedAt:new Date().toISOString(),affectedCount:2,affectedBytes:1234}),updateRecordingRetentionPolicy:vi.fn().mockRejectedValueOnce(new TypeError('Response lost')).mockResolvedValue({retentionDays:14,revision:2})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)
 const changed=vi.fn()
 render(<LocaleProvider><RecordingSettings onSaved={changed}/></LocaleProvider>)
 expect(api.getRecordingRetentionPolicy).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'Settings'}))
 const days=await screen.findByRole('spinbutton',{name:'Retention days'})
 await waitFor(()=>expect(days).toHaveValue(30))
 expect(days).toHaveAccessibleDescription('Deleted videos cannot be restored.')
 await userEvent.clear(days);await userEvent.type(days,'14')
 await userEvent.click(screen.getByRole('button',{name:'Preview impact'}))
 expect(await screen.findByText(/2 recordings/)).toBeInTheDocument()
 expect(api.updateRecordingRetentionPolicy).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'Confirm and apply'}))
 await screen.findByRole('alert')
 await userEvent.click(screen.getByRole('button',{name:'Confirm and apply'}))
 await waitFor(()=>expect(changed).toHaveBeenCalledOnce())
 expect(api.updateRecordingRetentionPolicy.mock.calls[0]).toEqual(api.updateRecordingRetentionPolicy.mock.calls[1])
 expect(api.updateRecordingRetentionPolicy.mock.calls[0][0]).toEqual({retentionDays:14,expectedRevision:1,previewId:'p1'})
})

it('reports only changed retention days and requests confirmation before discarding', async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getLiveCoverSettings:vi.fn().mockResolvedValue({revision:1,selection:{mode:'auto'},coverState:'waiting'}),getRecordingRetentionPolicy:vi.fn().mockResolvedValue({retentionDays:30,revision:1})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)
 const dirty=vi.fn(), discard=vi.fn()
 render(<LocaleProvider><RecordingSettings onSaved={vi.fn()} onDirtyChange={dirty} confirmDiscard={discard}/></LocaleProvider>)
 await userEvent.click(screen.getByRole('button',{name:'Settings'}))
 const days=await screen.findByRole('spinbutton',{name:'Retention days'})
 await waitFor(()=>expect(days).toHaveValue(30))
 await userEvent.clear(days);await userEvent.type(days,'14')
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(true))
 await userEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(discard).toHaveBeenCalledWith(expect.any(Function),true)
 expect(days).toHaveValue(14)
 await userEvent.clear(days);await userEvent.type(days,'30')
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(false))
})

it('preserves unsaved retention days across a locale change', async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getLiveCoverSettings:vi.fn().mockResolvedValue({revision:1,selection:{mode:'auto'},coverState:'waiting'}),getRecordingRetentionPolicy:vi.fn().mockResolvedValue({retentionDays:30,revision:1})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)
 let switchLocale: ReturnType<typeof useLocale>['setLocale']
 function LocaleControl(){switchLocale=useLocale().setLocale;return null}
 render(<LocaleProvider><LocaleControl/><RecordingSettings onSaved={vi.fn()}/></LocaleProvider>)
 await userEvent.click(screen.getByRole('button',{name:'Settings'}))
 const days=await screen.findByRole('spinbutton',{name:'Retention days'})
 await waitFor(()=>expect(days).toHaveValue(30))
 await userEvent.clear(days);await userEvent.type(days,'14')
 act(()=>switchLocale('zh-Hant'))
 expect(screen.getByRole('spinbutton',{name:'保留天數'})).toHaveValue(14)
 expect(api.getRecordingRetentionPolicy).toHaveBeenCalledTimes(1)
 act(()=>switchLocale('en'))
})

it('saves retention independently while keeping an unsaved thumbnail draft',async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getLiveCoverSettings:vi.fn().mockResolvedValue({revision:1,selection:{mode:'auto'},coverState:'waiting'}),setLiveCoverSettings:vi.fn(),getRecordingRetentionPolicy:vi.fn().mockResolvedValue({retentionDays:30,revision:1}),previewRecordingRetentionPolicy:vi.fn().mockResolvedValue({previewId:'p',retentionDays:14,revision:1,affectedCount:0,affectedBytes:0}),updateRecordingRetentionPolicy:vi.fn().mockResolvedValue({retentionDays:14,revision:2})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 const dirty=vi.fn();render(<LocaleProvider><RecordingSettings onSaved={()=>{}} onDirtyChange={dirty}/></LocaleProvider>)
 await userEvent.click(screen.getByRole('button',{name:'Settings'}))
 const days=await screen.findByRole('spinbutton',{name:'Retention days'});await waitFor(()=>expect(days).toHaveValue(30))
 await userEvent.click(screen.getByRole('radio',{name:'Upload a fixed thumbnail'}))
 await userEvent.clear(days);await userEvent.type(days,'14')
 await userEvent.click(screen.getByRole('button',{name:'Preview impact'}));await screen.findByText(/0 recordings/)
 await userEvent.click(screen.getByRole('button',{name:'Confirm and apply'}));await waitFor(()=>expect(api.updateRecordingRetentionPolicy).toHaveBeenCalledOnce())
 expect(screen.getByRole('dialog',{name:'Settings'})).toBeInTheDocument();expect(days).toHaveValue(14)
 expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeChecked();expect(api.setLiveCoverSettings).not.toHaveBeenCalled()
 expect(dirty).toHaveBeenLastCalledWith(true)
})
