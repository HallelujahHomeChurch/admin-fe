import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { OperationsApi } from '../../lib/operations-api'
import { createOperationsClient, OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
    queryRegistrationFees: vi.fn(), assessRegistrationFees: vi.fn(), collectRegistrationFees: vi.fn(), reverseRegistrationFees: vi.fn(),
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
  await api.user.click(await screen.findByRole('button', { name: '更多' }))
  await api.user.click(await screen.findByRole('menuitem', { name: '活動設定' }))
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
])('keeps the same operation when the archive receipt is incomplete or inconsistent case %#', async receipt => {
  const api = setup()
  api.queryRegistrationEvents.mockResolvedValue({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: 90 })
  api.changeRegistrationEvent.mockResolvedValueOnce(receipt).mockResolvedValueOnce(archived)
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '更多' }))
  await api.user.click(await screen.findByRole('menuitem', { name: '活動設定' }))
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
      await api.user.click(await screen.findByRole('button', { name: '更多' }))
      await api.user.click(await screen.findByRole('menuitem', { name: '活動設定' }))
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

const itemId = '00000000-0000-4000-8000-000000000001'
async function financeDesk(...grants: string[]) {
  const api = setup()
  const personId = crypto.randomUUID(), ledgerVersion = crypto.randomUUID(), revision = crypto.randomUUID()
  api.auth.profile.permissions.push('*', ...grants.map(scope => 'operations:registrations:' + scope))
  api.queryRegistrationRoster.mockResolvedValue({ total: 1, rows: [{ id: personId, label: '甲', balance: 60 }] })
  api.queryRegistrationFees.mockResolvedValue({
    ledgerVersion, currency: 'TWD', items: [{ itemId, due: 100, paid: 40 }],
    payments: [{ revision, amount: 40, method: 'cash', lines: [{ personId, itemId, amount: 40 }] }],
  })
  renderWorkspace()
  const click = async (name: string) => api.user.click(await screen.findByRole('button', { name }))
  await click('報名名冊')
  await screen.findByText('甲')
  return { ...api, personId, ledgerVersion, revision, click }
}
it('never derives finance from wildcard, collection or refund grants', async () => {
  const api = await financeDesk('collect', 'refund')
  expect(screen.queryByLabelText('繳費狀態')).toBeNull()
  expect(screen.queryByText('核對費用')).toBeNull()
  expect(api.queryRegistrationFees).not.toHaveBeenCalled()
})
it('keeps finance and reminder access read-only without collection authority', async () => {
  const api = await financeDesk('finance', 'notify')
  expect(screen.queryByText('收款')).toBeNull()
  await api.click('核對甲的費用')
  await screen.findByText(/原應收/)
  expect(screen.queryByText('核對變更')).toBeNull()
  expect(screen.queryByLabelText('應收金額（元）')).toBeNull()
  expect(screen.queryByText('沖銷')).toBeNull()
})
it('checks the statement before assessment and retries only the same unverified receipt', async () => {
  const api = await financeDesk('finance', 'collect')
  expect(screen.queryByText(/預覽催繳/)).toBeNull()
  await api.click('核對甲的費用')
  expect(screen.queryByText('沖銷')).toBeNull()
  const due = await screen.findByLabelText('應收金額（元）')
  await api.user.clear(due)
  await api.user.type(due, '80')
  await api.click('核對變更')
  expect(api.assessRegistrationFees).not.toHaveBeenCalled()
  api.assessRegistrationFees.mockResolvedValueOnce({ amount: 0, ledgerVersion: api.ledgerVersion })
    .mockResolvedValue({ amount: 0, ledgerVersion: crypto.randomUUID() })
  await api.click('確認核費')
  await api.click('重查原操作')
  await screen.findByText('已更新應收金額。')
  const [first, second] = api.assessRegistrationFees.mock.calls
  expect(first[1]).toEqual({ operationId: expect.any(String), eventVersion: event.eventVersion,
    ledgerVersion: api.ledgerVersion, charges: [{ personId: api.personId, itemId, due: 80 }], reason: 'correction' })
  expect(second[1]).toEqual(first[1])
})
it('collects against the freshly verified statement with an explicit grant', async () => {
  const api = await financeDesk('finance', 'collect')
  await api.user.selectOptions(screen.getByLabelText('繳費狀態'), 'outstanding')
  await api.click('為甲收款')
  await api.click('核對款項')
  api.collectRegistrationFees.mockResolvedValue({ amount: 60, ledgerVersion: crypto.randomUUID() })
  await api.click('確認入帳')
  await screen.findByText('收款已入帳。')
  expect(api.collectRegistrationFees.mock.calls[0][1]).toEqual({ eventVersion: event.eventVersion,
    ledgerVersion: api.ledgerVersion, operationId: expect.any(String), amount: 60, method: 'cash',
    lines: [{ personId: api.personId, itemId, amount: 60 }] })
})
it('requires confirmation of the original receipt before full reversal', async () => {
  const api = await financeDesk('finance', 'refund')
  await api.click('核對甲的費用')
  await screen.findByText(/原應收/)
  expect(screen.queryByText('核對變更')).toBeNull()
  await api.click('沖銷')
  expect(api.reverseRegistrationFees).not.toHaveBeenCalled()
  api.reverseRegistrationFees.mockResolvedValue({ amount: -40, ledgerVersion: crypto.randomUUID() })
  await api.click('確認沖銷')
  await screen.findByText(/已沖銷原收款/)
  expect(api.reverseRegistrationFees.mock.calls[0][1]).toMatchObject({ reverses: api.revision, ledgerVersion: api.ledgerVersion })
})

async function openFamily(own = false, hasSource = false, missingTarget = false) {
  const { auth, user } = setup([])
  auth.profile.permissions.push('operations:registrations:family')
  const item = { requestId: crypto.randomUUID(), kind: 'claim', state: 'pending',
    applicantId: own ? auth.profile.id : crypto.randomUUID(), subjectId: crypto.randomUUID(),
    basicVersion: hasSource ? crypto.randomUUID() : undefined, targetVersion: !hasSource || missingTarget ? undefined : crypto.randomUUID() }
  const family = { listFamilyRequests: vi.fn().mockResolvedValue({ items: [item] }), reviewFamilyRequest: vi.fn() }
  Object.assign(auth, { api: { family } })
  renderWorkspace()
  const click = async (name: string) => user.click(await screen.findByRole('button', { name }))
  await click('家屬核實')
  await screen.findByText(new RegExp(item.requestId))
  return { family, item, click, user }
}
it('requires explicit evidence and fresh MFA before approving a claim', async () => {
  const { family, item, click, user } = await openFamily()
  await click('核實申請')
  expect(screen.getByRole('button', { name: '核准' })).toBeDisabled()
  await user.click(screen.getByRole('checkbox'))
  await click('核准')
  expect(family.reviewFamilyRequest).not.toHaveBeenCalled()
  family.reviewFamilyRequest.mockResolvedValue({ requestId: item.requestId, state: 'approved', subjectId: item.subjectId })
  await user.type(screen.getByLabelText('六位數驗證碼'), '123456')
  await click('確認核准')
  expect(family.reviewFamilyRequest).toHaveBeenCalledWith({ action: 'approve', requestId: item.requestId,
    mfaCode: '123456', evidence: 'claimant_verified' })
  await screen.findByText('已核准申請。')
  expect(screen.queryByLabelText('六位數驗證碼')).toBeNull()
})
it('does not allow self-review', async () => {
  await openFamily(true)
  expect(screen.queryByText('核實申請')).toBeNull()
})
it('blocks approval when the source record needs reconciliation even with both versions', async () => {
  const { click } = await openFamily(false, true)
  await click('核實申請')
  expect(screen.queryByRole('button', { name: '核准' })).toBeNull()
  expect(screen.getByRole('alert')).toHaveTextContent('保留原資料')
})
it('blocks claim merge without a target and never replays an uncertain rejection', async () => {
  const { family, click, user } = await openFamily(false, true, true)
  await click('核實申請')
  expect(screen.queryByRole('button', { name: '核准' })).toBeNull()
  await click('駁回')
  family.reviewFamilyRequest.mockResolvedValue({ requestId: crypto.randomUUID(), state: 'rejected' })
  await user.type(screen.getByLabelText('六位數驗證碼'), '123456')
  await click('確認駁回')
  await screen.findByRole('alert')
  expect(screen.queryByLabelText('六位數驗證碼')).toBeNull()
  expect(family.reviewFamilyRequest).toHaveBeenCalledTimes(1)
})

it('opens a logistics scope with a direct grant and verifies the move receipt', async () => {
  const api = setup()
  const { eventId, eventVersion } = event
  const person = crypto.randomUUID(), to = crypto.randomUUID(), plan = crypto.randomUUID()
  const listRegistrationGroups = vi.fn().mockResolvedValue({ scopes: ['shuttle_back'], categories: {} })
  const queryRegistrationGroups = vi.fn().mockResolvedValue({
    event: eventId, version: eventVersion, scope: 'shuttle_back', revision: 'initial', plan, mode: 'assign',
    groups: [{ id: to, name: '甲車', capacity: 3, details: '早上出發', published: null }],
    people: [{ id: person, label: '甲', draft: null, visible: null }],
  })
  const changeRegistrationGroups = vi.fn().mockResolvedValue({ revision: 'initial', changedRecipients: 0 })
  Object.assign(api.auth.operationsApi.registrations, { listRegistrationGroups, queryRegistrationGroups, changeRegistrationGroups })
  api.auth.profile.permissions.push('operations:registrations:logistics')
  renderWorkspace()
  await api.user.click(await screen.findByRole('button', { name: '更多' }))
  await api.user.click(await screen.findByRole('menuitem', { name: '分房與分組' }))
  await api.user.click(await screen.findByLabelText('選取甲'))
  await api.user.click(screen.getByRole('button', { name: '核對移組' }))
  expect(changeRegistrationGroups).not.toHaveBeenCalled()
  await api.user.click(await screen.findByRole('button', { name: '確認移組' }))
  await screen.findByText(/尚未收到結果/)
  expect(changeRegistrationGroups).toHaveBeenCalledWith(eventId, {
    eventVersion, scope: 'shuttle_back', revision: 'initial', plan, operation: expect.any(String),
    to, action: 'move', people: [person],
  }, expect.any(AbortSignal))
})

it('creates a new scope only after reviewing named participants and capacity', async () => {
  const api = setup()
  const id = crypto.randomUUID()
  api.queryRegistrationRoster.mockResolvedValue({ rows: [{ id, label: '甲' }], total: 1 })
  const createRegistrationGroups = vi.fn().mockResolvedValue({ plan: crypto.randomUUID() })
  Object.assign(api.auth.operationsApi.registrations, {
    listRegistrationGroups: vi.fn().mockResolvedValue({ scopes: [], categories: {} }), createRegistrationGroups,
  })
  api.auth.profile.permissions.push('operations:registrations:logistics')
  renderWorkspace()
  const click = async (name: string) => api.user.click(await screen.findByRole('button', { name }))
  await api.user.click(await screen.findByRole('button', { name: '更多' }))
  await api.user.click(await screen.findByRole('menuitem', { name: '分房與分組' }))
  await click('新增安排')
  await api.user.type(screen.getByLabelText('類別名稱'), '同工')
  await api.user.type(screen.getByLabelText('第 1 組名稱'), '早班')
  await api.user.type(screen.getByLabelText('第 1 組名額'), '5')
  await api.user.click(await screen.findByLabelText('甲'))
  await click('核對安排')
  expect(createRegistrationGroups).not.toHaveBeenCalled()
  await click('確認建立安排')
  await screen.findByText(/已建立安排/)
  expect(createRegistrationGroups.mock.calls[0][1]).toMatchObject({ eventVersion: event.eventVersion,
    name: '同工', groups: [{ name: '早班', capacity: 5, details: '' }], participants: [id] })
})

it('uses the approved inbox notice only on a matching selection with an explicit grant', async () => {
  const api = await financeDesk('finance', 'notify')
  const previewId = crypto.randomUUID(), selectionVersion = crypto.randomUUID()
  const receipt = { previewId, count: 1, expiresAt: new Date(Date.now() + 60000).toISOString(), queued: false }
  const previewRegistrationNotice = vi.fn().mockResolvedValue(receipt)
  const confirmRegistrationNotice = vi.fn().mockResolvedValue({ ...receipt, queued: true })
  Object.assign(api.auth.operationsApi.registrations, { previewRegistrationNotice, confirmRegistrationNotice,
    reviewRegistrationNoticeRecipients: vi.fn().mockResolvedValue({ ...receipt, labels: ['甲'] }) })
  await api.user.selectOptions(screen.getByLabelText('繳費狀態'), 'outstanding')
  await screen.findByText('甲')
  expect(screen.queryByRole('button', { name: /核對通知對象/ })).toBeNull()
  api.queryRegistrationRoster.mockResolvedValue({ total: 1, asOf: new Date().toISOString(), selectionVersion,
    rows: [{ id: api.personId, label: '甲', balance: 60 }] })
  await api.user.type(screen.getByLabelText('搜尋報名識別碼'), '甲')
  await api.click('核對通知對象（1 人）')
  await screen.findByText('您的活動報名尚有未繳費用，請向承辦同工核對。')
  expect(previewRegistrationNotice.mock.calls[0][1]).toMatchObject({
    selectionVersion, search: '甲', contentVersion: '00000000-0000-4000-8000-000000000002', channel: 'inbox',
  })
  expect(confirmRegistrationNotice).not.toHaveBeenCalled()
  await api.click('確認排程（1 人）')
  await screen.findByText(/投遞尚未啟用/)
})

it('keeps CSRF and never replays family reviews after a rejected request', async () => {
  const { AdminApi } = await import('../../lib/api')
  let writes = 0
  const api = new AdminApi({
    baseUrl: '/api/account/v1',
    fetcher: async (path, options) => {
      if (path === '/api/account/v1/csrf-token') return Response.json({ csrf_token: 'synthetic' })
      expect(path).toBe('/api/account/v1/admin/family/requests')
      expect(options?.cache).toBe('no-store')
      expect(options?.method).toBe('POST')
      expect(new Headers(options?.headers).has('X-CSRF-Token')).toBe(true)
      writes++
      return Response.json({ error_code: 'ACC_CSRF_TOKEN_INVALID' }, { status: 403 })
    },
  })
  await expect(api.family.reviewFamilyRequest({ requestId: crypto.randomUUID(), action: 'reject', mfaCode: '123456' }))
    .rejects.toMatchObject({ status: 403 })
  expect(writes).toBe(1)
})

function annualWorkspace() {
  const api = setup([])
  const profile = { ...api.auth.profile, roles: ['admin'] }
  api.auth.refreshProfile.mockResolvedValue(profile)
  const annual = {
    ...event, title: '合成年會', phase: 'open', opensAt: event.endsAt, closesAt: event.endsAt,
    globalAdmin: true, authorityId: crypto.randomUUID(), officeTables: true, liveCount: 1, paused: false,
  }
  const challenge = vi.fn(async () => crypto.randomUUID())
  const roster = (name: string) => ({
    ...annual, view: 'roster', until: new Date(Date.now() + 60_000).toISOString(),
    headers: Array(14).fill('欄位'), rows: [['1', name, ...Array(12).fill('-')]],
  })
  const windows = {
    query: vi.fn().mockResolvedValue({ rows: [annual] }),
    desk: vi.fn().mockResolvedValue({ rows: [], total: 1 }),
    officeView: vi.fn().mockResolvedValue(roster('合成人員')),
  }
  vi.mocked(useAuth).mockReturnValue({ ...api.auth, profile, api: { registrationOffice: { challenge } },
    operationsApi: { ...api.auth.operationsApi, windows } } as unknown as ReturnType<typeof useAuth>)
  return { ...api, annual, windows, challenge, roster }
}

it('rechecks identity, schedule and proof before showing the annual roster after a tab switch', async () => {
  const api = annualWorkspace()
  renderWorkspace()
  await screen.findByText('合成人員')
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  try {
    fireEvent(document, new Event('visibilitychange'))
    expect(screen.queryByText('合成人員')).toBeNull()
    api.windows.officeView.mockResolvedValueOnce(api.roster('更新後人員'))
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    await screen.findByText('更新後人員')
    fireEvent(window, new Event('pageshow'))
    expect(screen.getByText('更新後人員')).toBeVisible()
    expect(screen.queryByText('合成人員')).toBeNull()
    expect(api.auth.refreshProfile).toHaveBeenCalledTimes(2)
    expect(api.windows.query).toHaveBeenCalledTimes(2)
    expect(api.challenge).toHaveBeenCalledTimes(2)
    expect(api.queryRegistrationEvents).not.toHaveBeenCalled()
  } finally {
    hidden.mockRestore()
  }
})

it('restores only the same event and authority, and respects returning to general events', async () => {
  const api = annualWorkspace()
  const other = { ...api.annual, eventId: crypto.randomUUID(), title: '其他年會' }
  api.windows.query.mockResolvedValue({ rows: [other, api.annual] })
  renderWorkspace()
  await api.user.click((await screen.findAllByRole('button', { name: /管理名單/ }))[1])
  await screen.findByText('合成人員')
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  await screen.findByText('合成人員')
  expect(api.windows.desk).toHaveBeenLastCalledWith(expect.objectContaining({ eventId: api.annual.eventId }), expect.any(AbortSignal))
  fireEvent(window, new Event('pagehide'))
  api.windows.query.mockResolvedValue({ rows: [{ ...api.annual, authorityId: crypto.randomUUID() }] })
  fireEvent(window, new Event('pageshow'))
  await screen.findByRole('button', { name: /管理名單/ })
  expect(api.windows.desk).toHaveBeenCalledTimes(2)
  await api.user.click(screen.getByRole('button', { name: '返回活動總覽' }))
  await screen.findByText('尚無一般活動。')
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  await screen.findByText('尚無一般活動。')
  expect(api.windows.desk).toHaveBeenCalledTimes(2)
})

it.each([{ eventVersion: crypto.randomUUID() }, { globalAdmin: false }])(
  'does not reopen the desk if its version or access changed while hidden (%o)', async update => {
    const api = annualWorkspace()
    renderWorkspace()
    await screen.findByText('合成人員')
    fireEvent(window, new Event('pagehide'))
    api.windows.query.mockResolvedValue({ rows: [{ ...api.annual, ...update }] })
    fireEvent(window, new Event('pageshow'))
    await screen.findByRole('button', { name: /管理名單/ })
    expect(api.windows.desk).toHaveBeenCalledTimes(1)
    expect(api.challenge).toHaveBeenCalledTimes(1)
  })

it.each([{ id: 'a', permissions: [] }, { id: 'other', permissions: ['operations:registrations:manage'] }])(
  'does not request a new list after loss of access or a change of account (%o)', async profile => {
    const api = annualWorkspace()
    renderWorkspace()
    await screen.findByText('合成人員')
    fireEvent(window, new Event('pagehide'))
    api.auth.refreshProfile.mockResolvedValueOnce(profile)
    fireEvent(window, new Event('pageshow'))
    await screen.findByRole('alert')
    expect(screen.queryByText('合成人員')).toBeNull()
    expect(api.windows.query).toHaveBeenCalledTimes(1)
    expect(api.challenge).toHaveBeenCalledTimes(1)
  })

it('resumes a verified annual desk without fetching basic answers or showing the old roster', async () => {
  const api = annualWorkspace()
  api.windows.query.mockResolvedValue({rows: [{...api.annual, annual: true, roomsEnabled: true, stayLocked: false}]})
  renderWorkspace()
  await screen.findByText('合成人員')
  fireEvent(window, new Event('focus'))
  expect(api.challenge).toHaveBeenCalledOnce()
  api.windows.desk.mockClear()
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('合成人員')).toBeNull()
  expect(screen.getByRole('button',{name:'總覽'})).toBeDisabled()
  expect(screen.queryByText('合成年會')).toBeNull()
  let finish!: (result: ReturnType<typeof api.roster>) => void
  api.windows.officeView.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  fireEvent(window, new Event('pageshow'))
  fireEvent(document, new Event('visibilitychange'))
  await waitFor(() => expect(api.challenge).toHaveBeenCalledTimes(2))
  expect(screen.queryByText('合成人員')).toBeNull()
  finish(api.roster('核對後人員'))
  expect(await screen.findByText('核對後人員')).toBeVisible()
  expect(api.windows.desk).not.toHaveBeenCalled()
  expect(api.windows.query).toHaveBeenCalledTimes(2)
  expect(api.auth.refreshProfile).toHaveBeenCalledTimes(2)
})

it('ignores a delayed annual roster after a second return loses its grant', async () => {
  const api = annualWorkspace()
  api.windows.query.mockResolvedValue({rows: [{...api.annual, annual: true, roomsEnabled: true, stayLocked: false}]})
  renderWorkspace()
  await screen.findByText('合成人員')
  let finish!: (result: ReturnType<typeof api.roster>) => void
  api.windows.officeView.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  await waitFor(() => expect(api.windows.officeView).toHaveBeenCalledTimes(2))
  fireEvent(window, new Event('pagehide'))
  api.windows.query.mockResolvedValue({rows: []})
  fireEvent(window, new Event('pageshow'))
  await waitFor(() => expect(api.windows.query).toHaveBeenCalledTimes(3))
  await act(async () => finish(api.roster('過期回應')))
  expect(screen.queryByText(/合成人員|過期回應/)).toBeNull()
  expect(api.challenge).toHaveBeenCalledTimes(2)
})
