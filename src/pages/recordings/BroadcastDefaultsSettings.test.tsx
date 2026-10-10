import {render, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {expect, it, vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {BroadcastDefaultsSettings} from './BroadcastDefaultsSettings'

vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
it('loads existing defaults only when opened and protects unsaved changes', async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getLiveCoverSettings:vi.fn().mockResolvedValue({revision:4,selection:{mode:'auto'},coverState:'waiting'})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:write','cms:recordings:publish']}} as unknown as ReturnType<typeof useAuth>)
 const dirty=vi.fn(),discard=vi.fn()
 render(<LocaleProvider><BroadcastDefaultsSettings onDirtyChange={dirty} confirmDiscard={discard}/></LocaleProvider>)
 expect(api.getLiveCoverSettings).not.toHaveBeenCalled()
 await userEvent.click(screen.getByRole('button',{name:'Broadcast defaults'}))
 await waitFor(()=>expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeEnabled())
 expect(api.getLiveCoverSettings).toHaveBeenCalledWith('defaults',expect.any(AbortSignal))
 expect(screen.queryByRole('spinbutton')).toBeNull()
 await userEvent.click(screen.getByRole('radio',{name:'Upload a fixed thumbnail'}))
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(true))
 await userEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(discard).toHaveBeenCalledWith(expect.any(Function),true)
 expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeChecked()
})
it('keeps default editing disabled without publication permission', async()=>{
 document.cookie=getAdminLocaleCookie('en')
 const api={getLiveCoverSettings:vi.fn().mockResolvedValue({revision:4,selection:{mode:'auto'},coverState:'waiting'})}
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:recordings:write']}} as unknown as ReturnType<typeof useAuth>)
 render(<LocaleProvider><BroadcastDefaultsSettings onDirtyChange={vi.fn()} confirmDiscard={vi.fn()}/></LocaleProvider>)
 await userEvent.click(screen.getByRole('button',{name:'Broadcast defaults'}))
 expect(screen.getByRole('radio',{name:'Upload a fixed thumbnail'})).toBeDisabled()
})
