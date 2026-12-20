import { afterEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRegistrationWindowsClient, type RegistrationWindow } from '@hallelujahhomechurch/operations-client'
import App from '../../App'
import { MockAdminApi } from '../../lib/mock-api'

// Use the actual guarded route and SDK transport, but keep both services local.
let windows: ReturnType<typeof createRegistrationWindowsClient>['admin']
vi.mock('../../lib/mock-cms-api', async load => {
  const original = await load<typeof import('../../lib/mock-cms-api')>()
  return { ...original, MockCmsApi: class extends original.MockCmsApi {
    windows = windows
    registrations = { queryRegistrationEvents: vi.fn().mockResolvedValue({ rows: [] }) }
  } }
})
afterEach(() => {
  vi.restoreAllMocks()
  document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
})

async function click(name: string) {
  fireEvent.click(await screen.findByText(name, {}, {timeout:8000}))
}
const profile = { id: 'operator', email: 'operator@example.test', roles: ['admin'],
  permissions: ['operations:registrations:manage', 'memberships:read'] }

async function setup(save: (body: RegistrationWindow, signal: AbortSignal) => Promise<Response>) {
  const identity = vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue(profile)
  const requests: { action: string; body: RegistrationWindow }[] = []
  const refreshAfterUnauthorized = vi.fn(async () => null)
  windows = createRegistrationWindowsClient({
    baseUrl: location.origin,
    getAccessToken: async () => 'synthetic',
    refreshAfterUnauthorized,
    async fetcher(input) {
      const request = input as Request
      const action = new URL(request.url).pathname.split('/').at(-1)!
      const body = await request.json()
      requests.push({ action, body })
      if (action === 'save') return save(body, request.signal)
      if (action === 'preview') return Response.json({window:body, phase:'paused', liveCount:0, trialCount:0})
      return Response.json({rows:[]})
    },
  }).admin
  window.history.pushState({}, '', '/operations/registrations')
  render(<App config={{mockApi:true}} />)
  await click('建立排程')
  fireEvent.change(screen.getByLabelText('活動名稱'), { target:{value:'合成專用場次'} })
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  return { identity, requests, refreshAfterUnauthorized }
}

it('drops the editor when the outer guard loses the exact grant, even for a wildcard admin', async () => {
  const {identity, requests} = await setup(vi.fn())
  identity.mockResolvedValue({...profile, permissions:['*']})
  fireEvent(window, new Event('focus'))
  await waitFor(() => expect(screen.queryByText('確認套用排程')).toBeNull())
  expect(document.body.textContent).not.toContain('合成專用場次')
  await screen.findByText('Access denied')
  identity.mockResolvedValue(profile)
  fireEvent(window, new Event('focus'))
  fireEvent.click(await screen.findByText('Event registrations'))
  await screen.findByText('建立排程', {}, {timeout:8000})
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
  expect(requests.filter(r => r.action === 'save')).toHaveLength(0)
})

it.each(['zh-Hant', 'zh-Hans', 'en'])('requires another preview after a late pre-save identity check (%s)', async locale => {
  document.cookie = 'hhc_admin_locale=' + locale + '; Path=/'
  const {identity, requests} = await setup(vi.fn())
  expect(document.documentElement.lang).toBe(locale)
  let finish!: (value: typeof profile) => void
  identity.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click('確認套用排程')
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  await screen.findByText('已恢復未儲存的修改')
  await act(async () => finish({...profile, permissions:['*']}))
  expect(screen.getByLabelText('活動名稱')).toHaveValue('合成專用場次')
  expect(screen.queryByText('確認套用排程')).toBeNull()
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  const previews = requests.filter(r => r.action === 'preview')
  expect(previews).toHaveLength(2)
  expect(previews[0].body).toEqual(previews[1].body)
  expect(requests.filter(r => r.action === 'save')).toHaveLength(0)
})

it.each(['hidden', 'lost', 'mismatch', 'timeout'])('only queries the original ID after the save result is %s', async outcome => {
  let pending!: AbortSignal
  const {requests} = await setup(async (body, signal) => {
    pending = signal
    if (outcome === 'lost') throw Error('lost response')
    if (outcome === 'mismatch') return Response.json({...body,eventId:crypto.randomUUID(),eventVersion:crypto.randomUUID()})
    if (outcome === 'timeout') throw new DOMException('timeout','TimeoutError')
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  await click('確認套用排程')
  await waitFor(() => expect(pending).toBeDefined())
  if (outcome === 'hidden') {
    fireEvent(window, new Event('pagehide'))
    expect(pending.aborted).toBe(true)
    fireEvent(window, new Event('pageshow'))
  }
  await screen.findByText(/目前查無此場次/)
  expect(screen.getByText(/無法確認上次套用結果/)).toBeVisible()
  expect(screen.queryByText('確認套用排程')).toBeNull()
  expect(screen.queryByText(/已套用「/)).toBeNull()
  await click('重新查詢此場次')
  await screen.findByText(/目前查無此場次/)
  const sent = requests.find(r => r.action === 'save')!
  expect(requests.slice(requests.indexOf(sent)+1)).toEqual(Array(2).fill({action:'query',body:{eventId:sent.body.eventId}}))
  await click('已人工核對，結束提示')
  await screen.findByText('建立排程', {}, {timeout:8000})
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
  expect(requests.filter(r => r.action === 'save')).toHaveLength(1)
})

it.each([401,403,409,422])('treats a rejected save (%d) as final and does not retry the POST', async status => {
  const {requests,refreshAfterUnauthorized} = await setup(async () => Response.json({error:'rejected'},{status}))
  await click('確認套用排程')
  await screen.findByText(/無法套用|排程未套用/)
  await screen.findByText('建立排程', {}, {timeout:8000})
  expect(refreshAfterUnauthorized).not.toHaveBeenCalled()
  expect(requests.filter(r => r.action === 'save')).toHaveLength(1)
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
  expect(screen.queryByText(/無法確認上次套用結果/)).toBeNull()
})

it('aborts an unresponsive pre-save profile read and ignores its late change of identity', async () => {
  const {identity, requests} = await setup(vi.fn())
  let finish!: (value: typeof profile) => void
  identity.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']})
  try {
    fireEvent.click(screen.getByText('確認套用排程'))
    expect(identity).toHaveBeenLastCalledWith(expect.any(AbortSignal))
    await act(async () => { await vi.advanceTimersByTimeAsync(10001) })
    expect(identity).toHaveBeenLastCalledWith(expect.objectContaining({aborted:true}))
    expect(screen.getByText(/核對逾時，尚未送出排程/)).toBeVisible()
    expect(screen.queryByText('確認套用排程')).toBeNull()
  } finally { vi.useRealTimers() }
  await act(async () => finish({...profile,id:'different',permissions:['*']}))
  expect(screen.getByLabelText('活動名稱')).toHaveValue('合成專用場次')
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  expect(requests.filter(r => r.action === 'save')).toHaveLength(0)
})
