import { afterEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRegistrationWindowsClient, type RegistrationWindow } from '@hallelujahhomechurch/operations-client'
import { tw2s } from '../../lib/zh-hans'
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

function label(source: string, english: string) {
  return document.documentElement.lang === 'en' ? english
    : document.documentElement.lang === 'zh-Hans' ? tw2s(source) : source
}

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
  await click(label('建立排程', 'Create schedule'))
  fireEvent.change(screen.getByLabelText(label('活動名稱', 'Event name')), { target:{value:'合成專用場次'} })
  await click(label('預覽排程', 'Preview schedule'))
  await screen.findByText(label('確認套用排程', 'Confirm schedule'))
  return { identity, requests, refreshAfterUnauthorized }
}

it('drops the editor when the outer guard loses the exact grant, even for a wildcard admin', async () => {
  const {identity, requests} = await setup(vi.fn())
  identity.mockResolvedValue({...profile, permissions:['*']})
  fireEvent(window, new Event('focus'))
  await waitFor(() => expect(screen.queryByText(label('確認套用排程', 'Confirm schedule'))).toBeNull())
  expect(document.body.textContent).not.toContain('合成專用場次')
  await screen.findByText('Access denied')
  identity.mockResolvedValue(profile)
  fireEvent(window, new Event('focus'))
  fireEvent.click(await screen.findByText('Event registrations'))
  await screen.findByText(label('建立排程', 'Create schedule'), {}, {timeout:8000})
  expect(screen.queryByLabelText(label('活動名稱', 'Event name'))).toBeNull()
  expect(requests.filter(r => r.action === 'save')).toHaveLength(0)
})

it.each(['zh-Hant', 'zh-Hans', 'en'])('requires another preview after a late pre-save identity check (%s)', async locale => {
  document.cookie = 'hhc_admin_locale=' + locale + '; Path=/'
  const {identity, requests} = await setup(vi.fn())
  expect(document.documentElement.lang).toBe(locale)
  let finish!: (value: typeof profile) => void
  identity.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click(label('確認套用排程', 'Confirm schedule'))
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  await screen.findByText(label('已恢復未儲存的修改', 'Unsaved changes restored'))
  await act(async () => finish({...profile, permissions:['*']}))
  expect(screen.getByLabelText(label('活動名稱', 'Event name'))).toHaveValue('合成專用場次')
  expect(screen.queryByText(label('確認套用排程', 'Confirm schedule'))).toBeNull()
  await click(label('預覽排程', 'Preview schedule'))
  await screen.findByText(label('確認套用排程', 'Confirm schedule'))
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
  await click(label('確認套用排程', 'Confirm schedule'))
  await waitFor(() => expect(pending).toBeDefined())
  if (outcome === 'hidden') {
    fireEvent(window, new Event('pagehide'))
    expect(pending.aborted).toBe(true)
    fireEvent(window, new Event('pageshow'))
  }
  await screen.findByText(/Session not found/)
  expect(screen.getByText(/Couldn’t confirm the last update/)).toBeVisible()
  expect(screen.queryByText(label('確認套用排程', 'Confirm schedule'))).toBeNull()
  expect(screen.queryByText(/Applied the schedule for/)).toBeNull()
  await click('Refresh this session')
  await screen.findByText(/Session not found/)
  const sent = requests.find(r => r.action === 'save')!
  expect(requests.slice(requests.indexOf(sent)+1)).toEqual(Array(2).fill({action:'query',body:{eventId:sent.body.eventId}}))
  await click('Manually verified, dismiss notice')
  await screen.findByText(label('建立排程', 'Create schedule'), {}, {timeout:8000})
  expect(screen.queryByLabelText(label('活動名稱', 'Event name'))).toBeNull()
  expect(requests.filter(r => r.action === 'save')).toHaveLength(1)
})

it.each([401,403,409,422])('treats a rejected save (%d) as final and does not retry the POST', async status => {
  const {requests,refreshAfterUnauthorized} = await setup(async () => Response.json({error:'rejected'},{status}))
  await click(label('確認套用排程', 'Confirm schedule'))
  await screen.findByText(/Identity or permissions changed|Schedule or eligibility changed|Schedule not applied/)
  await screen.findByText(label('建立排程', 'Create schedule'), {}, {timeout:8000})
  expect(refreshAfterUnauthorized).not.toHaveBeenCalled()
  expect(requests.filter(r => r.action === 'save')).toHaveLength(1)
  expect(screen.queryByLabelText(label('活動名稱', 'Event name'))).toBeNull()
  expect(screen.queryByText(/Couldn’t confirm the last update/)).toBeNull()
})

it('aborts an unresponsive pre-save profile read and ignores its late change of identity', async () => {
  const {identity, requests} = await setup(vi.fn())
  let finish!: (value: typeof profile) => void
  identity.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']})
  try {
    fireEvent.click(screen.getByText(label('確認套用排程', 'Confirm schedule')))
    expect(identity).toHaveBeenLastCalledWith(expect.any(AbortSignal))
    await act(async () => { await vi.advanceTimersByTimeAsync(10001) })
    expect(identity).toHaveBeenLastCalledWith(expect.objectContaining({aborted:true}))
    expect(screen.getByText(/Verification expired. Nothing was submitted/)).toBeVisible()
    expect(screen.queryByText(label('確認套用排程', 'Confirm schedule'))).toBeNull()
  } finally { vi.useRealTimers() }
  await act(async () => finish({...profile,id:'different',permissions:['*']}))
  expect(screen.getByLabelText(label('活動名稱', 'Event name'))).toHaveValue('合成專用場次')
  await click(label('預覽排程', 'Preview schedule'))
  await screen.findByText(label('確認套用排程', 'Confirm schedule'))
  expect(requests.filter(r => r.action === 'save')).toHaveLength(0)
})
