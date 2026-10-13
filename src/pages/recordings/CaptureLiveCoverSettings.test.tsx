import {AccountSessionError} from '@hallelujahhomechurch/account-client'
import {act,render,screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {CaptureLiveCoverSettings} from './CaptureLiveCoverSettings'
import {CmsApiError} from '../../lib/cms-api'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
const legacy=vi.fn()
vi.mock('./LiveCoverSettingsEditor',()=>({LiveCoverSettingsEditor:(props:unknown)=>{legacy(props);return <p>Legacy cover editor</p>}}))
const scope={recordingId:'r1',captureId:'capture1'}
const client={getBroadcast:vi.fn()}
const dirty=vi.fn()
function show(){return render(<MemoryRouter><LocaleProvider><CaptureLiveCoverSettings api={client as never} scope={scope} disabled={false} onDirtyChange={dirty}/></LocaleProvider></MemoryRouter>)}
beforeEach(()=>{vi.useFakeTimers();vi.resetAllMocks();document.cookie=getAdminLocaleCookie('en')})
afterEach(()=>{vi.useRealTimers()})
it('uses broadcast cover state and Console link for B1 without opening the legacy editor',async()=>{
 client.getBroadcast.mockResolvedValue({cover:{selection:{mode:'custom'},coverState:'pending'}})
 const page=show();await act(async()=>{})
 expect(screen.getByText('Fixed thumbnail · Processing thumbnail')).toBeInTheDocument()
 expect(screen.getByRole('link',{name:'Manage thumbnail in control room'})).toHaveAttribute('href','/content/broadcasts/r1')
 expect(legacy).not.toHaveBeenCalled()
 client.getBroadcast.mockResolvedValue({cover:{selection:{mode:'custom'},coverState:'ready'}})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(screen.getByText('Fixed thumbnail · Thumbnail ready')).toBeInTheDocument()
 await act(()=>vi.advanceTimersByTimeAsync(60000))
 expect(client.getBroadcast).toHaveBeenCalledTimes(2)
 page.unmount()
})
it('opens the C1 editor only after confirmed broadcast 404',async()=>{
 client.getBroadcast.mockRejectedValue(new CmsApiError(404,'broadcast_not_found','Missing'))
 show();await act(async()=>{})
 expect(screen.getByText('Legacy cover editor')).toBeInTheDocument()
 expect(legacy).toHaveBeenCalledWith(expect.objectContaining({scope}))
})
it('does not treat a temporary failure as C1 or auto cover and recovers without reload',async()=>{
 const status=503
 client.getBroadcast.mockRejectedValueOnce(new CmsApiError(status,'unavailable','Unavailable')).mockResolvedValue({cover:{selection:{mode:'custom'},coverState:'ready'}})
 show();await act(async()=>{})
 expect(screen.getByRole('alert')).toBeInTheDocument()
 expect(legacy).not.toHaveBeenCalled()
 await act(()=>vi.advanceTimersByTimeAsync(10000))
 expect(screen.getByText('Fixed thumbnail · Thumbnail ready')).toBeInTheDocument()
 expect(screen.queryByRole('alert')).toBeNull()
 expect(legacy).not.toHaveBeenCalled()
})
it('bounds lookup failures and cancels pending recovery on unmount',async()=>{
 client.getBroadcast.mockRejectedValue(new CmsApiError(503,'unavailable','Unavailable'))
 const page=show();await act(async()=>{})
 await act(()=>vi.advanceTimersByTimeAsync(600000))
 expect(client.getBroadcast).toHaveBeenCalledTimes(6)
 page.unmount()
 await act(()=>vi.advanceTimersByTimeAsync(600000))
 expect(client.getBroadcast).toHaveBeenCalledTimes(6)
 expect(legacy).not.toHaveBeenCalled()
})

it('never falls back to legacy writes after confirming broadcast ownership',async()=>{
 client.getBroadcast.mockResolvedValueOnce({cover:{selection:{mode:'custom'},coverState:'pending'}}).mockRejectedValue(new CmsApiError(404,'broadcast_not_found','No longer available'))
 show();await act(async()=>{})
 await act(()=>vi.advanceTimersByTimeAsync(5000))
 expect(legacy).not.toHaveBeenCalled()
 expect(screen.getByRole('alert')).toBeInTheDocument()
})

it.each([401,403])('stops terminal %s lookup failures without enabling legacy cover editing',async(status)=>{
 client.getBroadcast.mockRejectedValue(new CmsApiError(status,'denied','Denied'))
 show();await act(async()=>{})
 await act(()=>vi.advanceTimersByTimeAsync(600000))
 expect(client.getBroadcast).toHaveBeenCalledOnce()
 expect(legacy).not.toHaveBeenCalled()
 expect(screen.getByRole('alert')).toBeInTheDocument()
})

it('recovers an unavailable account refresh without enabling legacy editing',async()=>{
 client.getBroadcast.mockRejectedValueOnce(new AccountSessionError(503,'refresh_unavailable')).mockResolvedValue({cover:{selection:{mode:'custom'},coverState:'ready'}})
 show();await act(async()=>{})
 await act(()=>vi.advanceTimersByTimeAsync(10000))
 expect(screen.getByText('Fixed thumbnail · Thumbnail ready')).toBeInTheDocument()
 expect(legacy).not.toHaveBeenCalled()
})
