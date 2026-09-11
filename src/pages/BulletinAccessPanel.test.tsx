import { useBulletinAccess } from './bulletin-access'
import { CmsApiError } from '../lib/cms-api'
import {act,render,renderHook,screen,waitFor,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {ToastProvider} from '@hallelujahhomechurch/ui'
import {MemoryRouter} from 'react-router-dom'
import {beforeEach,expect,it,vi} from 'vitest'
import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {CmsPage} from './CmsPage'

vi.mock('../auth/auth-context',()=>({useAuth:vi.fn()}))
const enabled={membershipEnabled:false,requestedEnabled:true,effectiveEnabled:true,status:'enabled',version:1,operationId:null,completed:0,total:0,errorCode:null,updatedAt:'2026-09-09T00:00:00Z'}
const api={listBulletins:vi.fn(),getAdminBulletinAccess:vi.fn(),setBulletinAccess:vi.fn(),retryBulletinAccess:vi.fn(),activateBulletinMembership:vi.fn()}
beforeEach(()=>{
 for(const fn of Object.values(api))fn.mockReset()
 api.listBulletins.mockResolvedValue({data:[],meta:{page:1,pageSize:20,total:0}})
 api.getAdminBulletinAccess.mockResolvedValue(enabled)
 api.setBulletinAccess.mockImplementation(async()=>{const value={...enabled,requestedEnabled:false,effectiveEnabled:false,status:'disabling',version:2,operationId:'operation'};api.getAdminBulletinAccess.mockResolvedValue(value);return value})
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:read','cms:publish']}} as never)
 document.cookie='hhc_admin_locale=zh-Hant; path=/'
})
function show(){render(<LocaleProvider><ToastProvider dismissLabel="Close"><MemoryRouter><CmsPage/></MemoryRouter></ToastProvider></LocaleProvider>)}
it('asks before disabling and cancel sends no mutation',async()=>{
 const user=userEvent.setup();show()
 const toggle=await screen.findByRole('switch')
 await waitFor(()=>expect(toggle).toBeEnabled());await user.click(toggle)
 expect(api.setBulletinAccess).not.toHaveBeenCalled()
 const dialog=screen.getByRole('alertdialog')
 await user.click(within(dialog).getByRole('button', {name:'取消'}))
 expect(api.setBulletinAccess).not.toHaveBeenCalled()
 await user.click(toggle);await user.click(within(screen.getByRole('alertdialog')).getByRole('button', {name:'確認'}))
 await waitFor(()=>expect(api.setBulletinAccess).toHaveBeenCalledTimes(1))
 expect(api.setBulletinAccess).toHaveBeenCalledWith(false,1,expect.any(String),expect.any(AbortSignal))
 await waitFor(()=>expect(toggle).toBeDisabled())
})
it('keeps read-only operators from changing access',async()=>{
 vi.mocked(useAuth).mockReturnValue({cmsApi:api,profile:{permissions:['cms:read']}} as never);show()
 expect(await screen.findByRole('switch')).toBeDisabled()
 expect(screen.queryByRole('button', {name: '啟用會員浮水印下載'})).not.toBeInTheDocument()
 expect(api.setBulletinAccess).not.toHaveBeenCalled()
})
it('does not present a read failure as a completed operation',async()=>{
 api.getAdminBulletinAccess.mockRejectedValue(new Error('offline'));show()
 expect(await screen.findByRole('alert')).toBeVisible()
 expect(screen.getByRole('switch')).toBeDisabled()
})
it('confirms enabling without exposing downloads during restoration',async()=>{
 api.getAdminBulletinAccess.mockResolvedValue({...enabled,requestedEnabled:false,effectiveEnabled:false,status:'disabled'})
 api.setBulletinAccess.mockImplementation(async()=>{const value={...enabled,effectiveEnabled:false,status:'enabling',version:2,operationId:'restore'};api.getAdminBulletinAccess.mockResolvedValue(value);return value})
 const user=userEvent.setup();show()
 const toggle=await screen.findByRole('switch');await waitFor(()=>expect(toggle).toBeEnabled())
 await user.click(toggle)
 expect(api.setBulletinAccess).not.toHaveBeenCalled()
 await user.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'確認'}))
 await waitFor(()=>expect(api.setBulletinAccess).toHaveBeenCalledWith(true,1,expect.any(String),expect.any(AbortSignal)))
 expect(toggle).not.toBeChecked();expect(toggle).toBeDisabled()
})
it('retries only the failed operation and preserves its version',async()=>{
 api.getAdminBulletinAccess.mockResolvedValue({...enabled,requestedEnabled:false,effectiveEnabled:false,status:'failed',version:4,operationId:'close'})
 api.retryBulletinAccess.mockImplementation(async()=>{const value={...enabled,requestedEnabled:false,effectiveEnabled:false,status:'disabling',version:5,operationId:'close'};api.getAdminBulletinAccess.mockResolvedValue(value);return value})
 const user=userEvent.setup();show()
 await user.click(await screen.findByRole('button',{name:'重試'}))
 await waitFor(()=>expect(api.retryBulletinAccess).toHaveBeenCalledWith(4,expect.any(String),expect.any(AbortSignal)))
 expect(api.setBulletinAccess).not.toHaveBeenCalled();expect(screen.getByRole('switch')).toBeDisabled()
})
it('reuses the idempotency key after an uncertain write failure',async()=>{
 api.setBulletinAccess.mockRejectedValue(new Error('connection lost'))
 const user=userEvent.setup();show()
 const toggle=await screen.findByRole('switch');await waitFor(()=>expect(toggle).toBeEnabled());await user.click(toggle)
 const confirm=within(screen.getByRole('alertdialog')).getByRole('button',{name:'確認'})
 await user.click(confirm);await waitFor(()=>expect(confirm).toBeEnabled());await user.click(confirm)
 await waitFor(()=>expect(api.setBulletinAccess).toHaveBeenCalledTimes(2))
 expect(api.setBulletinAccess.mock.calls[0]?.slice(0,3)).toEqual(api.setBulletinAccess.mock.calls[1]?.slice(0,3))
})

it('refreshes a stable page when returning to the foreground', async () => {
 const {result,unmount}=renderHook(useBulletinAccess)
 await waitFor(()=>expect(result.current.state?.status).toBe('enabled'))
 api.getAdminBulletinAccess.mockResolvedValue({...enabled,effectiveEnabled:false,requestedEnabled:false,status:'disabled'})
 act(()=>window.dispatchEvent(new Event('focus')))
 await waitFor(()=>expect(result.current.state?.status).toBe('disabled'))
 unmount()
 const calls=api.getAdminBulletinAccess.mock.calls.length
 act(()=>window.dispatchEvent(new Event('focus')))
 expect(api.getAdminBulletinAccess).toHaveBeenCalledTimes(calls)
})
it('ignores a stale read that completes after a successful mutation', async () => {
 let finish!: (value:typeof enabled)=>void
 api.getAdminBulletinAccess.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 const {result}=renderHook(useBulletinAccess)
 const closed={...enabled,effectiveEnabled:false,requestedEnabled:false,status:'disabled' as const,version:2}
 api.getAdminBulletinAccess.mockResolvedValue(closed)
 act(()=>result.current.accept(closed))
 await act(async()=>finish(enabled))
 expect(result.current.state?.status).toBe('disabled')
})
it('shows a version conflict inside the confirmation dialog and refreshes before retry', async () => {
 api.setBulletinAccess.mockRejectedValueOnce(new CmsApiError(409,'version_conflict','conflict'))
 const user=userEvent.setup();show()
 const toggle=await screen.findByRole('switch');await waitFor(()=>expect(toggle).toBeEnabled());await user.click(toggle)
 api.getAdminBulletinAccess.mockResolvedValue({...enabled,version:3})
 await user.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'確認'}))
 await waitFor(()=>expect(within(screen.getByRole('alertdialog')).getByRole('alert')).toBeVisible())
 await waitFor(()=>expect(api.getAdminBulletinAccess.mock.calls.length).toBeGreaterThan(1))
 await user.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'確認'}))
 await waitFor(()=>expect(api.setBulletinAccess.mock.calls[1]?.[1]).toBe(3))
 expect(api.setBulletinAccess.mock.calls[1]?.[2]).not.toBe(api.setBulletinAccess.mock.calls[0]?.[2])
})

it('does not show membership activation while access is pending', async () => {
 api.getAdminBulletinAccess.mockImplementation(() => new Promise(() => {}))
 show()
 await waitFor(() => expect(api.getAdminBulletinAccess).toHaveBeenCalled())
 expect(screen.queryByRole('button', {name: '啟用會員浮水印下載'})).not.toBeInTheDocument()
})

it('shows membership activation after a disabled access state resolves', async () => {
 api.getAdminBulletinAccess.mockResolvedValue({...enabled, requestedEnabled: false, effectiveEnabled: false, status: 'disabled'})
 show()
 await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled())
 expect(screen.getByRole('button', {name: '啟用會員浮水印下載'})).toBeVisible()
})

it('hides membership activation when membership is enabled', async () => {
 api.getAdminBulletinAccess.mockResolvedValue({...enabled, membershipEnabled: true, requestedEnabled: false, effectiveEnabled: false, status: 'disabled'})
 show()
 await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled())
 expect(screen.queryByRole('button', {name: '啟用會員浮水印下載'})).not.toBeInTheDocument()
})

it('requires explicit confirmation before membership activation',async()=>{
 api.activateBulletinMembership.mockResolvedValue({...enabled,membershipEnabled:true,effectiveEnabled:false,status:'disabling',version:2})
 const user=userEvent.setup();show()
 await user.click(await screen.findByRole('button',{name:'啟用會員浮水印下載'}))
 expect(api.activateBulletinMembership).not.toHaveBeenCalled()
 await user.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'確認'}))
 await waitFor(()=>expect(api.activateBulletinMembership).toHaveBeenCalledWith(1,expect.any(String),expect.any(AbortSignal)))
})
