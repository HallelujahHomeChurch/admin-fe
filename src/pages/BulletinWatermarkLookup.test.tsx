import userEvent from '@testing-library/user-event'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {beforeEach, expect, it, vi} from 'vitest'
import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {BulletinWatermarkLookup} from './BulletinWatermarkLookup'
vi.mock('../auth/auth-context',()=>({useAuth:vi.fn()}))
const lookup=vi.fn()
beforeEach(()=>{lookup.mockReset();document.cookie='hhc_admin_locale=zh-Hant; path=/';vi.mocked(useAuth).mockReturnValue({cmsApi:{lookupBulletinWatermark:lookup},profile:{permissions:['cms:read','bulletin:trace']}} as never)})
it('requires a reason and shows an issuance record without an account link unless authorized',async()=>{
 lookup.mockResolvedValue({receiptId:'receipt',userId:'account-id',issueId:'issue',locale:'zh-Hant',revision:3,issuedAt:'2026-09-11T00:00:00Z',rendererVersion:'candidate'})
 render(<LocaleProvider><BulletinWatermarkLookup/></LocaleProvider>)
 fireEvent.change(screen.getByLabelText('完整識別碼'),{target:{value:'0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV'}})
 expect(screen.getByRole('button',{name:'查核'})).toBeDisabled()
 fireEvent.change(screen.getByLabelText('查核理由'),{target:{value:'調查測試文件來源與核發紀錄'}})
 fireEvent.click(screen.getByRole('button',{name:'查核'}))
 await waitFor(()=>expect(lookup).toHaveBeenCalledWith('0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV','調查測試文件來源與核發紀錄',expect.any(AbortSignal)))
 expect(await screen.findByText('account-id')).toBeVisible()
 expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
it('does not expose lookup to cms:read alone',()=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:{lookupBulletinWatermark:lookup},profile:{permissions:['cms:read']}} as never)
 render(<LocaleProvider><BulletinWatermarkLookup/></LocaleProvider>);expect(screen.queryByRole('button',{name:'查核'})).not.toBeInTheDocument()
})

it('keeps the submitted code and reason fixed until the lookup completes',async()=>{
 const user=userEvent.setup()
 let complete!:(value:unknown)=>void
 lookup.mockReturnValue(new Promise(resolve=>{complete=resolve}))
 render(<LocaleProvider><BulletinWatermarkLookup/></LocaleProvider>)
 const code=screen.getByLabelText('完整識別碼');const reason=screen.getByLabelText('查核理由')
 await user.type(code,'CODE-A');await user.type(reason,'Investigation reason A')
 await user.click(screen.getByRole('button',{name:'查核'}))
 expect(code).toBeDisabled();expect(reason).toBeDisabled()
 await user.type(code,'CODE-B');await user.type(reason,'reason B')
 expect(code).toHaveValue('CODE-A');expect(reason).toHaveValue('Investigation reason A')
 await act(async()=>complete({receiptId:'receipt-a',userId:'account-a',issueId:'issue',locale:'zh-Hant',revision:1,issuedAt:'2026-09-11T00:00:00Z',rendererVersion:'candidate'}))
 expect(await screen.findByText('account-a')).toBeVisible()
 expect(code).toBeEnabled();expect(reason).toBeEnabled()
 await user.type(reason,' changed')
 expect(screen.queryByText('account-a')).not.toBeInTheDocument()
})
