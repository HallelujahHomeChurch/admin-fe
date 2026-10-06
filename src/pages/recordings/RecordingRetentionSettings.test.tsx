import {render, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {expect, it, vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {RecordingRetentionSettings} from './RecordingRetentionSettings'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
it('requires impact preview and explicit confirmation, preserving the retry key',async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getRecordingRetentionPolicy:vi.fn().mockResolvedValue({retentionDays:30,revision:1,activatedAt:null}),previewRecordingRetentionPolicy:vi.fn().mockResolvedValue({previewId:'p1',retentionDays:14,revision:1,evaluatedAt:new Date().toISOString(),affectedCount:2,affectedBytes:1234}),updateRecordingRetentionPolicy:vi.fn().mockRejectedValueOnce(new TypeError('Response lost')).mockResolvedValue({retentionDays:14,revision:2})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)
 const changed=vi.fn()
 render(<LocaleProvider><RecordingRetentionSettings onSaved={changed}/></LocaleProvider>)
 expect(api.getRecordingRetentionPolicy).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'Retention settings'}))
 const days=await screen.findByRole('spinbutton',{name:'Retention days'})
 await waitFor(()=>expect(days).toHaveValue(30))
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
