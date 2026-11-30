import {HhcWebApiError} from '@hallelujahhomechurch/hhc-web-client'
import {act,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {StudioMetrics} from './StudioMetrics'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
vi.mock('../../auth/auth-context',()=>({useAuth:vi.fn()}))
const api={getAdminRecordingMetrics:vi.fn()}
beforeEach(()=>{document.cookie=getAdminLocaleCookie('en');vi.resetAllMocks();vi.mocked(useAuth).mockReturnValue({cmsApi:api} as unknown as ReturnType<typeof useAuth>)})
afterEach(()=>vi.useRealTimers())
it('backs off transient failures and restores real counts without showing an error as zero',async()=>{
 vi.useFakeTimers();api.getAdminRecordingMetrics.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({currentViewers:17,peakConcurrent:23,totalViews:41,watchSeconds:7200,status:'available',measuredAt:'2026-10-15T10:00:00Z'})
 render(<LocaleProvider><StudioMetrics recordingId="r1"/></LocaleProvider>)
 await act(async()=>{});expect(screen.getByText('Analytics are unavailable.')).toBeInTheDocument();expect(screen.getAllByText('—')).toHaveLength(4)
 await act(async()=>{await vi.advanceTimersByTimeAsync(30000)})
 expect(screen.getByText('17')).toBeInTheDocument();expect(screen.queryByText('Analytics are unavailable.')).toBeNull()
})
it('aborts polling when leaving the control room',async()=>{
 api.getAdminRecordingMetrics.mockImplementation(()=>new Promise(()=>{}))
 const view=render(<LocaleProvider><StudioMetrics recordingId="r1"/></LocaleProvider>);const signal=api.getAdminRecordingMetrics.mock.calls[0][1] as AbortSignal
 view.unmount();expect(signal.aborted).toBe(true)
})

const unmeasured={currentViewers:0,peakConcurrent:0,totalViews:0,watchSeconds:0,status:'not_started',measuredAt:'2026-10-15T10:00:00Z'}

it('distinguishes unmeasured sessions from measured zero and an unobserved peak',async()=>{
 vi.useFakeTimers()
 api.getAdminRecordingMetrics.mockResolvedValueOnce(unmeasured).mockResolvedValue({...unmeasured,status:'available'})
 render(<LocaleProvider><StudioMetrics recordingId="r1"/></LocaleProvider>)
 await act(async()=>{})
 expect(screen.getByText('No measurement data yet.')).toBeVisible()
 expect(screen.getAllByText('—')).toHaveLength(4)
 await act(()=>vi.advanceTimersByTimeAsync(15000))
 expect(screen.getAllByText('0')).toHaveLength(3)
 expect(screen.getByText('Not observed')).toBeVisible()
 expect(screen.getByText('Peak is sampled and may include replay viewers.')).toBeVisible()
})

it('offers a retry after analytics has been disabled',async()=>{
 api.getAdminRecordingMetrics.mockRejectedValueOnce(new HhcWebApiError(503,'recording_analytics_unavailable','Disabled')).mockResolvedValue(unmeasured)
 render(<LocaleProvider><StudioMetrics recordingId="r1"/></LocaleProvider>)
 expect(await screen.findByText('Analytics are turned off.')).toBeVisible()
 expect(screen.getAllByText('—')).toHaveLength(4)
 fireEvent.click(screen.getByRole('button',{name:'Retry'}))
 expect(await screen.findByText('No measurement data yet.')).toBeVisible()
})
