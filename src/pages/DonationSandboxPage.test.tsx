import {act, render, screen} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {DonationSandboxPage} from './DonationSandboxPage'

const auth: {profile: {id: string; permissions: string[]} | null; getAccessToken: () => string; refreshAccessToken: () => Promise<null>} = {profile: {id: 'tester-1', permissions: ['donations:sandbox:test']}, getAccessToken: () => 'access', refreshAccessToken: async () => null}
vi.mock('../auth/auth-context', () => ({useAuth: () => auth}))
vi.mock('../preferences/locale-context', () => ({useLocale: () => ({locale: 'zh-Hant', messages: {accessDenied: 'Access denied', accessDeniedDescription: 'Denied', backToOverview: 'Home'}})}))
const order = {id: '00000000-0000-4000-8000-000000000001', environment: 'sandbox', currency: 'TWD', amount_minor: 10000, creation_state: 'checkout_ready', checkout_url: 'https://sandbox.sinopac.com/pay?opaque=one', outcomes: []}
const key = 'hhc:donation:sandbox:order:tester-1'

beforeEach(() => {auth.profile = {id: 'tester-1', permissions: ['donations:sandbox:test']}; sessionStorage.clear()})
afterEach(() => {vi.useRealTimers(); vi.unstubAllGlobals(); sessionStorage.clear()})
function mount(entry = '/donations/sandbox', enabled = true) {
  return render(<MemoryRouter initialEntries={[entry]}><Routes><Route path="/donations/sandbox/*" element={<DonationSandboxPage enabled={enabled} />} /><Route path="/login" element={<LoginProbe />} /></Routes></MemoryRouter>)
}
function LoginProbe() {const location = useLocation(); return <output>{location.state?.from?.search}</output>}

it('queues an audited original-order query without creating another payment', async () => {
  sessionStorage.setItem(key, order.id)
  const posts: Request[]=[]
  vi.stubGlobal('fetch',async(request: Request)=>{
    if(request.method==='POST') {posts.push(request.clone());return Response.json({status:'queued'},{status:202})}
    if(request.url.endsWith('/reconciliation')) return Response.json({state:'review',reason:'provider_unavailable',retry_version:3,can_retry:true})
    return Response.json(order)
  })
  mount()
  await screen.findByText(order.id)
  await userEvent.click(screen.getByRole('button',{name:'檢查背景查詢'}))
  await userEvent.click(await screen.findByRole('button',{name:'重新排入銀行查詢'}))
  expect(await screen.findByText('已排入原訂單查詢；尚未確認付款。')).toBeInTheDocument()
  expect(posts).toHaveLength(1)
  expect(new URL(posts[0].url).pathname).toBe(`/api/admin/donations/sandbox/orders/${order.id}/reconciliation/retry`)
  expect(await posts[0].json()).toEqual({expected_retry_version:3})
  expect(screen.queryByText('信用卡授權：已驗證成功')).not.toBeInTheDocument()
})

it('makes no requests when disabled or when a staff user lacks the test permission', () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const first = mount('/donations/sandbox', false)
  expect(screen.getByText('Sandbox 尚未啟用。')).toBeInTheDocument()
  first.unmount()
  auth.profile!.permissions = ['users:manage']
  mount()
  expect(screen.getByRole('heading', {name: 'Access denied'})).toBeInTheDocument()
  expect(fetcher).not.toHaveBeenCalled()
})

it('persists only the owned order id and never interprets bank return as payment success', async () => {
  vi.stubGlobal('fetch', async () => Response.json(order))
  mount()
  await userEvent.type(screen.getByLabelText('金額（TWD）'), '100')
  await userEvent.click(screen.getByRole('button', {name: '建立付款'}))
  expect(await screen.findByText('尚未驗證付款結果')).toBeInTheDocument()
  expect(screen.getByRole('link', {name: '前往銀行測試付款'})).toHaveAttribute('href', order.checkout_url)
  expect(sessionStorage.getItem(key)).toBe(order.id)
  expect(sessionStorage.getItem('hhc:donation:sandbox:intent:tester-1')).toBeNull()
  expect(Object.values(sessionStorage).join()).not.toContain('sinopac')
  expect(screen.getByText('正式收據與報稅尚未啟用。')).toBeInTheDocument()
})

it.each([
  'https://funbiz.sinopac.com/pay',
  'http://sandbox.sinopac.com/pay',
  'https://sandbox.sinopac.com.evil.test/pay',
  'https://evil@sandbox.sinopac.com/pay',
  'https://sandbox.sinopac.com:444/pay',
  'https://sandbox.sinopac.com/pay#token',
])('does not render a payment link outside the exact Sandbox origin: %s', async (url) => {
  sessionStorage.setItem(key, order.id)
  vi.stubGlobal('fetch', async () => Response.json({...order, checkout_url: url}))
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('銀行付款連結無法使用')
  expect(screen.queryByRole('link', {name: '前往銀行測試付款'})).not.toBeInTheDocument()
})

it('hands the opaque return reference through the existing login route without fetching financial details', () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  auth.profile = null
  mount('/donations/sandbox/result?ref=' + 'a'.repeat(64))
  expect(screen.getByRole('status')).toHaveTextContent('?ref=' + 'a'.repeat(64))
  expect(fetcher).not.toHaveBeenCalled()
})

it('resolves a returned reference instead of trusting a previously stored order', async () => {
  sessionStorage.setItem(key, order.id)
  const urls: string[] = []
  vi.stubGlobal('fetch', async (input: Request) => {urls.push(new URL(input.url).pathname); return Response.json({state: 'pending'}, {status: 202})})
  mount('/donations/sandbox/result?ref=' + 'd'.repeat(64))
  await screen.findByText('銀行返回已收到，正在等待驗證。')
  await act(async () => {})
  expect(urls).toEqual(['/api/admin/donations/sandbox/returns/' + 'd'.repeat(64)])
  expect(screen.queryByText(order.id)).not.toBeInTheDocument()
})

it('rejects an unsafe bank URL and separates verified authorization from capture', async () => {
  vi.stubGlobal('fetch', async () => Response.json({...order, checkout_url: 'https://evil.test/pay', outcomes: [{kind: 'authorization', success: true, provider_date: '202610021200'}]}))
  mount()
  await userEvent.type(screen.getByLabelText('金額（TWD）'), '100')
  await userEvent.click(screen.getByRole('button', {name: '建立付款'}))
  expect(await screen.findByText('信用卡授權：已驗證成功')).toBeInTheDocument()
  expect(screen.queryByRole('link', {name: '前往銀行測試付款'})).not.toBeInTheDocument()
  expect(screen.getByText('請款：尚未確認')).toBeInTheDocument()
})

it('recovers only the opaque stored order through the authenticated own-order route', async () => {
  sessionStorage.setItem(key, order.id)
  sessionStorage.setItem('hhc:donation:sandbox:intent:tester-1', JSON.stringify({idempotencyKey: 'stable-intent-0001', amountMinor: 10000, createdAt: Date.now()}))
  const urls: string[] = []
  vi.stubGlobal('fetch', async (input: Request) => {urls.push(new URL(input.url).pathname); return Response.json(order)})
  mount()
  await screen.findByText('尚未驗證付款結果')
  expect(urls).toEqual(['/api/admin/donations/sandbox/orders/' + order.id])
  expect(JSON.parse(sessionStorage.getItem('hhc:donation:sandbox:intent:tester-1')!)).toEqual({blocked: true})
})

it('shows pending without financial details, then resolves an owned return reference', async () => {
  sessionStorage.setItem('hhc:donation:sandbox:intent:tester-1', JSON.stringify({idempotencyKey: 'stable-intent-0001', amountMinor: 10000, createdAt: Date.now()}))
  let calls = 0
  vi.stubGlobal('fetch', async () => {calls++; return calls === 1 ? Response.json({state: 'pending'}, {status: 202}) : Response.json({...order, outcomes: [{kind: 'capture', success: true, provider_date: '202610021200'}]})})
  mount('/donations/sandbox/result?ref=' + 'a'.repeat(64))
  expect(await screen.findByText('銀行返回已收到，正在等待驗證。')).toBeInTheDocument()
  expect(screen.queryByText(order.id)).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', {name: '重新查詢'}))
  expect(await screen.findByText('請款：已驗證成功')).toBeInTheDocument()
  expect(JSON.parse(sessionStorage.getItem('hhc:donation:sandbox:intent:tester-1')!)).toEqual({blocked: true})
})

it('handles expired references and permission rejection without disclosing bank payloads', async () => {
  vi.stubGlobal('fetch', async () => Response.json({code: 'not_found', message: 'secret'}, {status: 404}))
  mount('/donations/sandbox/result?ref=' + 'b'.repeat(64))
  expect(await screen.findByRole('alert')).toHaveTextContent('返回識別已失效或無法使用')
  expect(screen.queryByText('secret')).not.toBeInTheDocument()
})

it('bounds automatic return polling and cancels timers on unmount', async () => {
  vi.useFakeTimers()
  let calls = 0
  vi.stubGlobal('fetch', async () => {calls++; return Response.json({state: 'pending'}, {status: 202})})
  const view = mount('/donations/sandbox/result?ref=' + 'c'.repeat(64))
  await act(async () => {await vi.advanceTimersByTimeAsync(310000)})
  expect(calls).toBeLessThanOrEqual(60)
  expect(screen.getByText('自動查詢已停止。請稍後重新查詢原付款。')).toBeInTheDocument()
  view.unmount()
  const count = calls
  await vi.advanceTimersByTimeAsync(600000)
  expect(calls).toBe(count)
})
