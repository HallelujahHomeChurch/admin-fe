import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuth } from '../../../auth/auth-context'
import { MockAdminApi } from '../../../lib/mock-api'
import { MockCmsApi } from '../../../lib/mock-cms-api'
import { CmsApi } from '../../../lib/cms-api'
import { AppLayout } from '../../../components/AppLayout'
import { areas, available, currentTopic, topics } from './catalog'
import { reads, tasksFor } from './tools'
import { confirmedOption, resolve } from './resolve'
import { ConsoleAssistant } from './ConsoleAssistant'

vi.mock('../../../auth/auth-context', () => ({ useAuth: vi.fn() }))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
const auth = (permissions = ['cms:news:read', 'cms:staff-assistant:use']) => {
  const cmsApi = Object.assign(new MockCmsApi(), {
    suggestConsoleTask: vi.fn(async (_codes: readonly string[], _signal: AbortSignal) => ({
      version: 1,
      task: 'news.drafts',
    })),
  })
  const profile = {
    id: 'synthetic',
    email: 'synthetic@example.invalid',
    permissions,
    is_active: true,
    is_email_verified: true,
  }
  const api = new MockAdminApi()
  const state = {
    status: 'authenticated',
    authorizationStatus: 'available',
    isBootstrapping: false,
    api,
    profile,
    cmsApi,
    operationsApi: cmsApi,
    operationsAccess: { status: 'unavailable' },
  } as unknown as ReturnType<typeof useAuth>
  vi.mocked(useAuth).mockReturnValue(state)
  return { state, cmsApi, profile }
}
function Location() {
  const l = useLocation()
  return <output data-testid="path">{l.pathname + l.search}</output>
}
const app = () => (
  <MemoryRouter initialEntries={['/content/news?q=synthetic']}>
    <ConsoleAssistant correction={false} sandbox={false} remote />
    <Location />
  </MemoryRouter>
)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
function ask(value: string) {
  fireEvent.change(within(screen.getByRole('dialog')).getByRole('textbox'), { target: { value } })
  click('詢問')
}
it('mounts in the global header only with a live session and explicit switch', () => {
  const { state } = auth()
  const view = render(
    <MemoryRouter>
      <AppLayout />
    </MemoryRouter>,
  )
  expect(screen.queryByLabelText('助理')).toBeNull()
  vi.stubEnv('VITE_STAFF_ASSISTANT_ENABLED', 'true')
  view.rerender(
    <MemoryRouter>
      <AppLayout />
    </MemoryRouter>,
  )
  expect(screen.getByLabelText('助理')).toBeVisible()
  vi.mocked(useAuth).mockReturnValue({ ...state, isBootstrapping: true })
  view.rerender(
    <MemoryRouter>
      <AppLayout />
    </MemoryRouter>,
  )
  expect(screen.queryByLabelText('助理')).toBeNull()
})
it('does not use the model without an explicit grant and allows local help', async () => {
  const { cmsApi } = auth(['cms:news:read'])
  render(app())
  click('助理')
  ask('我想知道消息草稿數量')
  expect(cmsApi.suggestConsoleTask).not.toHaveBeenCalled()
  click('還有幾則消息草稿？')
  await screen.findByText(/消息草稿 [0-9]+ 則/)
})
it('passes only fixed cues and confirms before native reads and navigation', async () => {
  const { cmsApi } = auth()
  const read = vi.spyOn(cmsApi, 'listContent')
  render(app())
  click('助理')
  ask('測試甲想問最新消息草稿有多少')
  await screen.findByText('想做的是這一項嗎？')
  expect(cmsApi.suggestConsoleTask).toHaveBeenCalledWith(['news', 'count', 'draft'], expect.any(AbortSignal))
  expect(read).not.toHaveBeenCalled()
  click('還有幾則消息草稿？')
  await screen.findByText(/消息草稿 [0-9]+ 則/)
  expect(read).toHaveBeenCalledWith('news', { pageSize: 1, status: 'draft', signal: expect.any(AbortSignal) })
  expect(screen.getByTestId('path')).toHaveTextContent('?q=synthetic')
  click('前往最新消息')
  expect(screen.getByTestId('path')).toHaveTextContent('/content/news?status=draft')
})
it('uses the previous subject for a short follow-up, no free text or history', async () => {
  const { cmsApi } = auth(['*'])
  render(app())
  click('助理')
  ask('週報')
  await screen.findByText(/辨識結果/)
  ask('那草稿有多少？')
  await screen.findByText('請直接選擇工作')
  expect(cmsApi.suggestConsoleTask).toHaveBeenCalledWith(['bulletins', 'count', 'draft'], expect.any(AbortSignal))
  expect(screen.queryByText('還有幾則消息草稿？')).toBeNull()
})
it('cancels a pending suggestion on revocation', () => {
  const { cmsApi, state } = auth()
  cmsApi.suggestConsoleTask.mockImplementation(() => new Promise(() => {}))
  const view = render(app())
  click('助理')
  ask('有多少則消息')
  const signal = cmsApi.suggestConsoleTask.mock.calls[0][1]
  vi.mocked(useAuth).mockReturnValue({ ...state, authorizationStatus: 'unavailable' })
  view.rerender(app())
  expect(signal.aborted).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('preserves manual tools during model outage and hides native failures', async () => {
  const { cmsApi } = auth()
  cmsApi.suggestConsoleTask.mockRejectedValue(new Error('untrusted'))
  vi.spyOn(cmsApi, 'listContent').mockRejectedValue(new Error('untrusted'))
  render(app())
  click('助理')
  ask('現在消息有幾筆')
  await screen.findByText('請直接選擇工作')
  click('有幾則最新消息？')
  await screen.findByText('目前無法核對資料')
  expect(screen.queryByText(/untrusted|0 則/)).toBeNull()
})
it('scopes the directory to the actual booking approver, not global roles', () => {
  const { state } = auth([])
  const access = {
    ...state,
    operationsAccess: {
      status: 'available',
      snapshot: { orgRoles: [{ role: 'reservation_approver' }], responsibilities: [] },
    },
  } as unknown as typeof state
  expect(available(access, true, true)).toEqual(['bookings'])
  expect(available(state, true, true)).toEqual([])
  const { state: admin } = auth(['*'])
  const keys = available(admin, false, false)
  for (const name of ['donations', 'correction', 'groups', 'files', 'video_trace'])
    expect(keys).not.toContain(name)
})
it('covers all controlled tasks once and rejects a cross-topic response or URL', () => {
  const tasks = tasksFor(topics)
  expect(new Set(tasks.map((t) => t.id)).size).toBe(41)
  expect(tasks.length).toBe(41)
  const proposal = resolve('請問週報有幾期', tasks)
  for (const bad of [
    { version: 1, task: 'users.total' },
    { version: 2, task: 'bulletins.total' },
    { version: 1, task: 'bulletins.total', url: '/users' },
    { version: 1, task: 'bulletins.publish' },
  ])
    expect(confirmedOption(bad, proposal)).toBeUndefined()
  for (const q of [
    '年會報名',
    '匯出帳號名單',
    '請寄到 test@example.invalid',
    '未知工作',
    '週報和最新消息各有多少',
  ])
    expect(resolve(q, tasks).codes).toBeUndefined()
  expect(currentTopic('/content/bulletins/investigations', '')).toBe('paper_trace')
  expect(currentTopic('/content/studio/create', '')).toBe('live')
  expect(currentTopic('/line-harness', '?view=groups')).toBe('groups')
  expect(currentTopic('/operations/resources/reservations/id', '')).toBe('bookings')
  for (const topic of topics) expect(areas[topic].path).toMatch(/^\/[a-z/?=-]*$/)
})
it.each(reads)('reads synthetic native data for $id without returning rows', async (task) => {
  const { state } = auth(['*'])
  const value = await task.read!(state, new AbortController().signal)
  expect(value.title).toMatch(/[0-9]/)
  expect(Object.keys(value).every((key) => ['title', 'detail', 'stamp'].includes(key))).toBe(true)
})
it('uses only the authorized same-origin CMS client and propagates cancellation', async () => {
  const fetcher = vi.fn(async (r: Request) => {
    expect(r.url).toBe(location.origin + '/api/admin/staff-assistant/suggest')
    expect(r.method).toBe('POST')
    expect(r.cache).toBe('no-store')
    expect(r.redirect).toBe('error')
    expect(await r.json()).toEqual(['news', 'draft'])
    return Response.json({ data: { version: 1, task: 'news.drafts' } })
  })
  const client = new CmsApi({ baseUrl: '/api', getAccessToken: () => null, fetcher: fetcher as typeof fetch })
  const abort = new AbortController()
  expect(await client.suggestConsoleTask(['news', 'draft'], abort.signal)).toEqual({
    version: 1,
    task: 'news.drafts',
  })
  abort.abort()
  expect(fetcher.mock.calls[0][0].signal.aborted).toBe(true)
  const other = new CmsApi({
    baseUrl: 'https://invalid.invalid/api',
    getAccessToken: () => null,
    fetcher: fetcher as typeof fetch,
  })
  expect(() => other.suggestConsoleTask(['news'], abort.signal)).toThrow()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('rejects suggestions that silently change an explicit filter', () => {
  const tasks = tasksFor(topics)
  for (const [question, wrong, right] of [
    ['想問消息草稿數量', 'news.total', 'news.drafts'],
    ['請問今天有幾筆預約', 'bookings.attention', 'bookings.today'],
    ['車輛預約待辦有多少', 'bookings.venue', 'bookings.vehicle'],
  ]) {
    const proposal = resolve(question, tasks)
    expect(confirmedOption({ version: 1, task: wrong }, proposal)).toBeUndefined()
    expect(confirmedOption({ version: 1, task: right }, proposal)?.id).toBe(right)
  }
})

it('executes an authorized role draft only after preview and explicit confirmation', async () => {
  const { state, cmsApi, profile } = auth(['cms:staff-assistant:use', 'rbac:read', 'rbac:manage'])
  state.getAccessToken = () => 'fixture'
  vi.spyOn(state.api, 'me').mockResolvedValue(profile)
  const create = vi.spyOn(state.api, 'createRole').mockResolvedValue({ id: 'role', name: '週日同工' })
  cmsApi.suggestConsoleTask.mockResolvedValue({ version: 1, task: 'roles.op_create' })
  render(app())
  click('助理')
  ask('請新增角色「週日同工」')
  await screen.findByRole('button', { name: '新增角色' })
  expect(cmsApi.suggestConsoleTask).toHaveBeenCalledWith(['agent', 'roles', 'op_create'], expect.any(AbortSignal))
  click('新增角色')
  await screen.findByDisplayValue('週日同工')
  click('預覽變更')
  await screen.findByText('初始權限 · 無')
  expect(create).not.toHaveBeenCalled()
  click('確認新增角色')
  await screen.findByText(/已新增角色/)
  expect(create).toHaveBeenCalledExactlyOnceWith({ name: '週日同工' })
})
it('hands off unversioned status changes to the verified native user detail page', async () => {
  const { state, profile } = auth(['cms:staff-assistant:use', 'users:read', 'users:manage'])
  state.getAccessToken = () => 'fixture'
  vi.spyOn(state.api, 'me').mockResolvedValue(profile)
  const id = 'synthetic-two'
  vi.spyOn(state.api, 'getUser').mockResolvedValue({
    id,
    is_active: true,
    roles: [],
    effective_permissions: [],
  } as unknown as Awaited<ReturnType<typeof state.api.getUser>>)
  const write = vi.spyOn(state.api, 'setUserStatus')
  render(app())
  click('助理')
  ask('停用帳號')
  await screen.findByRole('button', { name: '核對停用帳號條件' })
  click('核對停用帳號條件')
  fireEvent.change(await screen.findByRole('textbox', { name: '使用者 ID' }), { target: { value: id } })
  click('查詢資料')
  await screen.findByText(/目前尚未變更帳號/)
  click('前往使用者詳情')
  expect(screen.getByTestId('path')).toHaveTextContent('/users/' + id)
  expect(write).not.toHaveBeenCalled()
})
