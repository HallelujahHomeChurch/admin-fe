import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { OperationsApi } from '../../lib/operations-api'
import { createOperationsClient, OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { RegistrationsPage } from './RegistrationsPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
const event = {
  eventId: crypto.randomUUID(), eventVersion: crypto.randomUUID(), capacity: 10,
  endsAt: '2090-06-01T00:00:00Z', archiveAt: '2090-07-01T00:00:00Z', purgeAt: '2090-08-01T00:00:00Z',
  published: false, open: false, archived: false,
}
function renderWorkspace() {
  const router = createMemoryRouter([{ path: '/', element: <RegistrationsPage /> }])
  return render(<RouterProvider router={router} />)
}
function setup(rows = [event]) {
  const profile = { id: 'a', permissions: ['operations:registrations:manage'] }
  const registrations = {
    queryRegistrationEvents: vi.fn().mockResolvedValue({ rows, total: rows.length, intakeEnabled: false, maxRetentionDays: 0 }),
    queryRegistrationRoster: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
    recordRegistrationCheckIn: vi.fn(), changeRegistrationEvent: vi.fn(),
  }
  const auth = { profile, status: 'authenticated', authorizationStatus: 'available',
    operationsApi: { registrations }, refreshProfile: vi.fn().mockResolvedValue(profile) }
  vi.mocked(useAuth).mockReturnValue(auth as unknown as ReturnType<typeof useAuth>)
  return { user: userEvent.setup(), auth, ...registrations }
}
it('distinguishes empty, disabled and unavailable', async () => {
  const api = setup([])
  renderWorkspace()
  expect(await screen.findByText(/尚無報名活動/)).toBeVisible()
  expect(screen.getByText(/保存期限尚未核准/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '建立草稿' })).toBeNull()
  expect(api.queryRegistrationRoster).not.toHaveBeenCalled()
})
it('queries only this event and hides its roster when authority is lost', async () => {
  const api = setup()
  const view = render(<RegistrationsPage />)
  await api.user.click(await screen.findByRole('button', { name: '報名名冊' }))
  expect(await screen.findByText(/沒有符合條件/)).toBeVisible()
  expect(api.queryRegistrationRoster).toHaveBeenCalledWith(event.eventId, expect.objectContaining({
    status: 'all', search: '', page: 1, pageSize: 10, eventVersion: event.eventVersion, contextVersion: expect.any(String),
  }), expect.any(AbortSignal))
  api.auth.profile.permissions = []
  view.rerender(<RegistrationsPage />)
  expect(screen.queryByLabelText('搜尋報名識別碼')).toBeNull()
})
it('requires a fresh identity before requesting events', async () => {
  const api = setup()
  api.auth.refreshProfile.mockResolvedValue({ ...api.auth.profile, id: 'other' })
  renderWorkspace()
  await screen.findByRole('alert')
  expect(api.queryRegistrationEvents).not.toHaveBeenCalled()
})
it('does not report a partial search as an unambiguous check-in match', async () => {
  const api = setup()
  api.queryRegistrationRoster.mockResolvedValue({ total: 2, rows: [{ id: crypto.randomUUID(), label: '甲' }] })
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '現場報到' }))
  await api.user.type(screen.getByLabelText('報名識別碼'), '甲')
  await api.user.click(screen.getByRole('button', { name: '查找' }))
  await waitFor(() => expect(api.queryRegistrationRoster).toHaveBeenCalled())
  expect(screen.queryByText('選擇甲')).toBeNull()
  expect(api.recordRegistrationCheckIn).not.toHaveBeenCalled()
})
it('confirms a manual arrival only for the selected event and person', async () => {
  const api = setup()
  const personId = crypto.randomUUID()
  api.queryRegistrationRoster.mockResolvedValue({ total: 1, rows: [{ id: personId, label: '乙' }] })
  api.recordRegistrationCheckIn.mockResolvedValue({ checkedAt: '2026-11-30T12:30:00Z', duplicate: true, total: 1 })
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '現場報到' }))
  await api.user.type(screen.getByLabelText('報名識別碼'), '乙')
  await api.user.click(screen.getByRole('button', { name: '查找' }))
  await api.user.click(await screen.findByText('選擇乙'))
  expect(api.recordRegistrationCheckIn).not.toHaveBeenCalled()
  await api.user.click(screen.getByRole('button', { name: '確認報到' }))
  expect(api.recordRegistrationCheckIn).toHaveBeenCalledWith(event.eventId, { eventVersion: event.eventVersion, personId }, expect.any(AbortSignal))
  expect(await screen.findByText(/已報到過/)).toBeVisible()
})
it('keeps the same operation after an uncertain archive and hides intake controls', async () => {
  const api = setup()
  api.queryRegistrationEvents.mockResolvedValue({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: 90 })
  api.changeRegistrationEvent.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ eventVersion: crypto.randomUUID(), archived: true, published: false, open: false })
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '活動設定' }))
  expect(screen.queryByRole('button', { name: '開放收件' })).toBeNull()
  await api.user.click(screen.getByRole('button', { name: '封存活動' }))
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
  await api.user.click(screen.getByRole('button', { name: '確認封存活動' }))
  await api.user.click(await screen.findByRole('button', { name: '重試原操作' }))
  expect(await screen.findByText(/已完成封存活動/)).toBeVisible()
  const [first, second] = api.changeRegistrationEvent.mock.calls
  expect(first[0]).toBe(event.eventId)
  expect(first[1]).toEqual({ eventVersion: event.eventVersion, operationId: expect.any(String), action: 'archive' })
  expect(second.slice(0, 2)).toEqual(first.slice(0, 2))
})
it('rejects a purge date past the approved limit and creates a closed draft only after review', async () => {
  const api = setup([])
  api.changeRegistrationEvent.mockResolvedValue({ eventVersion: crypto.randomUUID(), published: false, open: false, archived: false })
  api.queryRegistrationEvents.mockResolvedValue({ rows: [], total: 0, intakeEnabled: false, maxRetentionDays: 10 })
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '建立草稿' }))
  await api.user.type(screen.getByLabelText(/名額/), '20')
  const fill = (title: string, value: string) => fireEvent.change(screen.getByLabelText(title), { target: { value } })
  fill('活動結束時間', '2090-07-01T12:00')
  fill('封存時間', '2090-07-02T12:00')
  fill('清除時間', '2090-07-12T12:00')
  await api.user.click(screen.getByRole('button', { name: '核對設定' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('不可超過核准期限')
  fill('清除時間', '2090-07-11T12:00')
  await api.user.click(screen.getByRole('button', { name: '核對設定' }))
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
  await api.user.click(screen.getByRole('button', { name: '確認建立草稿' }))
  expect(await screen.findByText(/已完成建立草稿/)).toBeVisible()
  expect(api.changeRegistrationEvent).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
    action: 'create', capacity: 20, endsAt: '2090-07-01T04:00:00.000Z', archiveAt: '2090-07-02T04:00:00.000Z',
    purgeAt: '2090-07-11T04:00:00.000Z', extra: 0, unlimitedExtra: false, latePolicy: 0, fullPolicy: 0,
    operationId: expect.any(String),
  }, expect.any(AbortSignal))
})
it('drops the roster and requires a new event lookup after a stale response', async () => {
  const api = setup()
  api.queryRegistrationRoster.mockRejectedValue(new OperationsApiError(409))
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '報名名冊' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('活動已更新')
  expect(screen.queryByLabelText('搜尋報名識別碼')).toBeNull()
  await api.user.click(screen.getByRole('button', { name: '重新載入' }))
  await screen.findByRole('button', { name: '報名名冊' })
  expect(api.queryRegistrationEvents).toHaveBeenCalledTimes(2)
  expect(api.queryRegistrationRoster).toHaveBeenCalledTimes(1)
})
it('uses the same-origin SDK for both read operations and clears results on session restoration', async () => {
  const { auth, user } = setup()
  const requests: Request[] = []
  const client = createOperationsClient({
    baseUrl: window.location.origin,
    getAccessToken: async () => null,
    refreshAfterUnauthorized: async () => null,
    fetcher: async input => {
      const request = new Request(input)
      requests.push(request)
      return new URL(request.url).pathname.endsWith('/query')
        ? Response.json({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: 0 })
        : Response.json({ rows: [{ id: crypto.randomUUID(), label: 'R-123', balance: 12345 }], total: 1 })
    },
  })
  vi.mocked(useAuth).mockReturnValue({ ...auth, operationsApi: new OperationsApi(client) } as unknown as ReturnType<typeof useAuth>)
  renderWorkspace()
  await user.click(await screen.findByRole('button', { name: '報名名冊' }))
  expect(await screen.findByText('R-123')).toBeVisible()
  expect(screen.queryByText(/12,345/)).toBeNull()
  expect(requests.map(request => [request.method, request.url])).toEqual([
    ['POST', location.origin + '/api/admin/operations/registrations/events/query'],
    ['POST', location.origin + '/api/admin/operations/registrations/events/' + event.eventId + '/roster'],
  ])
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('R-123')).toBeNull()
  fireEvent(window, new Event('pageshow'))
  await screen.findByRole('button', { name: '報名名冊' })
  expect(auth.refreshProfile).toHaveBeenCalledTimes(2)
  expect(requests).toHaveLength(3)
})
it('keeps an unsaved draft until explicitly discarded', async () => {
  const api = setup([])
  api.queryRegistrationEvents.mockResolvedValue({ rows: [], total: 0, intakeEnabled: false, maxRetentionDays: 10 })
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '建立草稿' }))
  await api.user.type(screen.getByLabelText(/名額/), '55')
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByLabelText(/名額/)).toBeNull()
  fireEvent(window, new Event('pageshow'))
  expect(await screen.findByLabelText(/名額/)).toHaveValue(55)
  expect(api.auth.refreshProfile).toHaveBeenCalledTimes(2)
  await api.user.click(screen.getByRole('button', { name: '返回活動總覽' }))
  await api.user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText(/名額/)).toHaveValue(55)
  await api.user.click(screen.getByRole('button', { name: '返回活動總覽' }))
  await api.user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  await screen.findByText('尚無報名活動。')
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
})

const archived = { eventVersion: crypto.randomUUID(), archived: true, published: false, open: false }
it.each([
  { archived: true },
  { ...archived, eventVersion: 'invalid' },
  { ...archived, eventVersion: event.eventVersion },
  { ...archived, published: undefined },
  { ...archived, open: true },
  { ...archived, archived: false },
])('keeps the same operation when the archive receipt is incomplete or inconsistent %j', async receipt => {
  const api = setup()
  api.queryRegistrationEvents.mockResolvedValue({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: 90 })
  api.changeRegistrationEvent.mockResolvedValueOnce(receipt).mockResolvedValueOnce(archived)
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '活動設定' }))
  await api.user.click(screen.getByRole('button', { name: '封存活動' }))
  await api.user.click(screen.getByRole('button', { name: '確認封存活動' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('尚未確認結果')
  expect(screen.queryByText(/已完成封存活動/)).toBeNull()
  await api.user.click(await screen.findByRole('button', { name: '重試原操作' }))
  expect(await screen.findByText(/已完成封存活動/)).toBeVisible()
  const [first, second] = api.changeRegistrationEvent.mock.calls
  expect(second.slice(0, 2)).toEqual(first.slice(0, 2))
})

it.each([
  { dev: true, mode: 'registration-pilot', days: 180, expected: '2032-03-01T14:35' },
  { dev: false, mode: 'registration-pilot', days: 180, expected: '' },
  { dev: true, mode: 'development', days: 180, expected: '' },
  { dev: false, mode: 'production', days: 180, expected: '' },
  { dev: false, mode: 'production', days: 365, expected: '' },
])('limits purge suggestions to the isolated 180-day pilot $mode $dev $days', async ({ dev, mode, days, expected }) => {
  vi.stubEnv('DEV', dev)
  vi.stubEnv('MODE', mode)
  try {
    const api = setup([])
    api.queryRegistrationEvents.mockResolvedValue({ rows: [], total: 0, intakeEnabled: false, maxRetentionDays: days })
    renderWorkspace()
    await api.user.click(await screen.findByRole('button', { name: '建立草稿' }))
    const fill = (title: string, value: string) => fireEvent.change(screen.getByLabelText(title), { target: { value } })
    fill('活動結束時間', '2032-01-31T14:35')
    expect(screen.getByLabelText('清除時間')).toHaveValue(expected)
    if (!expected) {
      expect(screen.queryByText(/隔離試辦/)).toBeNull()
      return
    }
    expect(screen.getByText(/隔離試辦/)).toHaveTextContent('30 天')
    fill('活動結束時間', '2032-12-22T14:35')
    expect(screen.getByLabelText('清除時間')).toHaveValue('2033-01-21T14:35')
    fill('清除時間', '2033-08-31T00:00')
    fill('活動結束時間', '2033-01-01T14:35')
    expect(screen.getByLabelText('清除時間')).toHaveValue('2033-08-31T00:00')
    fill('封存時間', '2033-01-05T00:00')
    await api.user.type(screen.getByLabelText(/名額/), '25')
    await api.user.click(screen.getByRole('button', { name: '核對設定' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('不可超過核准期限')
    fill('清除時間', '')
    fill('活動結束時間', '2033-01-02T14:35')
    expect(screen.getByLabelText('清除時間')).toHaveValue('')
    expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllEnvs()
  }
})

it.each([0, 90, 365])('rejects a pilot retention mismatch of %i days without hiding existing activities', async days => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('MODE', 'registration-pilot')
  try {
    const api = setup()
    api.queryRegistrationEvents.mockResolvedValue({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: days })
    renderWorkspace()
    expect(await screen.findByRole('alert')).toHaveTextContent(/隔離試辦.*180 天/)
    expect(screen.queryByRole('button', { name: '建立草稿' })).toBeNull()
    await api.user.click(await screen.findByRole('button', { name: '報名名冊' }))
    expect(await screen.findByText(/沒有符合條件/)).toBeVisible()
    await api.user.click(screen.getByRole('button', { name: '返回活動總覽' }))
    if (days > 0) {
      await api.user.click(await screen.findByRole('button', { name: '活動設定' }))
      expect(screen.getByRole('button', { name: '封存活動' })).toBeEnabled()
    }
    expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllEnvs()
  }
})

it.each(['resume', 'submit', 'unchanged'])('checks the current 180-day policy for a pilot draft on %s', async step => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('MODE', 'registration-pilot')
  try {
    const api = setup([])
    const catalog = { rows: [], total: 0, intakeEnabled: false }
    api.queryRegistrationEvents.mockResolvedValueOnce({ ...catalog, maxRetentionDays: 180 })
      .mockResolvedValue({ ...catalog, maxRetentionDays: step === 'unchanged' ? 180 : 365 })
    api.changeRegistrationEvent.mockResolvedValue({ eventVersion: crypto.randomUUID(), published: false, open: false, archived: false })
    renderWorkspace()
    await api.user.click(await screen.findByRole('button', { name: '建立草稿' }))
    await api.user.type(screen.getByLabelText(/名額/), '8')
    fireEvent.change(screen.getByLabelText('活動結束時間'), { target: { value: '2032-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText('封存時間'), { target: { value: '2032-01-05T00:00' } })
    await api.user.click(screen.getByRole('button', { name: '核對設定' }))
    if (step === 'resume') {
      fireEvent(window, new Event('pagehide'))
      fireEvent(window, new Event('pageshow'))
    } else await api.user.click(screen.getByRole('button', { name: '確認建立草稿' }))
    if (step === 'unchanged') {
      expect(await screen.findByText(/已完成建立草稿/)).toBeVisible()
      expect(api.queryRegistrationEvents).toHaveBeenCalledTimes(2)
      expect(api.changeRegistrationEvent).toHaveBeenCalledTimes(1)
      return
    }
    expect(await screen.findByRole('alert')).toHaveTextContent(/隔離試辦.*180 天/)
    expect(screen.queryByRole('button', { name: /確認建立草稿|重試原操作|核對設定/ })).toBeNull()
    expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllEnvs()
  }
})
