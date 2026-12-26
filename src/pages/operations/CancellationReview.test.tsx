import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { RegistrationsPage } from './RegistrationsPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))

const eventId = '1abcde99-670c-4f8c-a35f-23796d9a3624'
const eventVersion = crypto.randomUUID()
const entryId = '2acbe385-8afd-4c81-9ad7-c3daac434e45'
const cancellation = { entryId, entryVersion: crypto.randomUUID(), people: 4 }
const row = { id: crypto.randomUUID(), label: '申請 2ACBE385', cancellation }
const receipt = { entryId, entryVersion: crypto.randomUUID(), state: 'canceled', full: false, late: false }
const button = (name: string) => screen.findByRole('button', { name })
async function open(rows: unknown[] = [row], total = rows.length) {
  const user = userEvent.setup()
  const profile = { id: 'staff', permissions: ['operations:registrations:manage'] }
  const event = { eventId, eventVersion, archived: false, endsAt: '2030-08-01T00:00:00Z', archiveAt: '2030-08-02T00:00:00Z', purgeAt: '2030-08-05T00:00:00Z' }
  const client = {
    queryRegistrationEvents: vi.fn().mockResolvedValue({ total: 1, rows: [event], intakeEnabled: false, maxRetentionDays: 0 }),
    queryRegistrationRoster: vi.fn().mockResolvedValue({ total, rows }),
    approveRegistration: vi.fn().mockResolvedValue(receipt),
    rejectRegistration: vi.fn().mockResolvedValue({ ...receipt, state: 'confirmed' }),
  }
  vi.mocked(useAuth).mockReturnValue({ profile, status: 'authenticated', authorizationStatus: 'available',
    operationsApi: { registrations: client }, refreshProfile: vi.fn().mockResolvedValue(profile) } as never)
  render(<RegistrationsPage />)
  await user.click(await button('更多'))
  await user.click(await screen.findByRole('menuitem', { name: '取消待審' }))
  return { user, ...client }
}

it.each(['核准取消', '駁回取消'])('requires a whole-entry confirmation before %s', async action => {
  const api = await open()
  await api.user.click(await button(action))
  expect(api.queryRegistrationRoster).toHaveBeenCalledWith(eventId, {
    contextVersion: expect.any(String), eventVersion, status: 'cancel_pending', search: '', page: 1, pageSize: 10,
  }, expect.any(AbortSignal))
  expect(screen.getByText(/1ABCDE99/)).toBeVisible()
  expect(screen.getByText(/2ACBE385/)).toBeVisible()
  expect(screen.getByText(/整筆 4 人/)).toBeVisible()
  expect(screen.getByText(/已報到.*待核對/)).toBeVisible()
  expect(api.approveRegistration).not.toHaveBeenCalled()
  expect(api.rejectRegistration).not.toHaveBeenCalled()
  await api.user.click(await button('確認' + action))
  const approve = action === '核准取消'
  expect(approve ? api.approveRegistration : api.rejectRegistration).toHaveBeenCalledExactlyOnceWith(
    eventId, entryId, { eventVersion, operationId: expect.any(String), entryVersion: cancellation.entryVersion }, expect.any(AbortSignal),
  )
  expect(approve ? api.rejectRegistration : api.approveRegistration).not.toHaveBeenCalled()
  expect(await screen.findByText(approve ? /已核准取消/ : /已駁回取消/)).toBeVisible()
})

it.each([undefined, { ...cancellation, people: 0 }, { ...cancellation, people: 101 },
  { ...cancellation, entryVersion: '' }, { ...cancellation, entryId: crypto.randomUUID() }])(
  'refuses incomplete cancellation scope case %#', async value => {
    await open([{ ...row, cancellation: value }])
    expect(await screen.findByRole('alert')).toHaveTextContent('資料不完整')
    expect(screen.queryByRole('button', { name: /核准|駁回/ })).toBeNull()
  },
)

it.each(['network', 'state', 'identity'])('requires a new lookup after uncertain %s', async failure => {
  const api = await open()
  if (failure === 'network') api.approveRegistration.mockRejectedValue(new Error())
  else api.approveRegistration.mockResolvedValue(failure === 'state' ? { ...receipt, state: 'confirmed' } : { ...receipt, entryId: crypto.randomUUID() })
  await api.user.click(await button('核准取消'))
  await api.user.click(await button('確認核准取消'))
  expect(await screen.findByRole('alert')).toHaveTextContent('尚未確認')
  expect(screen.queryByText(/已核准取消|2ACBE385/)).toBeNull()
  api.queryRegistrationRoster.mockResolvedValue({ total: 0, rows: [] })
  await api.user.click(await button('重新查詢'))
  expect(await screen.findByText(/目前沒有待審的取消申請/)).toBeVisible()
  expect(api.approveRegistration).toHaveBeenCalledTimes(1)
  expect(api.queryRegistrationRoster).toHaveBeenCalledTimes(2)
})

it.each([403, 409, 410])('clears stale and unauthorized requests on %s', async code => {
  const api = await open()
  api.rejectRegistration.mockRejectedValue(new OperationsApiError(code))
  await api.user.click(await button('駁回取消'))
  await api.user.click(await button('確認駁回取消'))
  expect(await screen.findByRole('alert')).toHaveTextContent(code === 403 ? '權限' : '更新')
  expect(screen.queryByText(/2ACBE385/)).toBeNull()
  expect(screen.queryByRole('button', { name: /核准|駁回/ })).toBeNull()
})

it('aborts a pending decision on suspension and discards the review', async () => {
  const api = await open()
  api.approveRegistration.mockReturnValue(new Promise(() => {}))
  await api.user.click(await button('核准取消'))
  await api.user.click(await button('確認核准取消'))
  fireEvent(window, new Event('pagehide'))
  expect(api.approveRegistration.mock.calls[0][3].aborted).toBe(true)
  fireEvent(window, new Event('pageshow'))
  await button('報名名冊')
  expect(screen.queryByText(/2ACBE385/)).toBeNull()
})

it('uses server pagination and drops the previous page before review', async () => {
  const first = Array.from({ length: 10 }, () => {
    const entryId = crypto.randomUUID()
    return { id: crypto.randomUUID(), label: '申請 ' + entryId.slice(0, 8).toUpperCase(), cancellation: { ...cancellation, entryId } }
  })
  const api = await open(first, 11)
  api.queryRegistrationRoster.mockResolvedValue({ total: 11, rows: [row] })
  await api.user.click(await button('下一頁'))
  expect(await screen.findByText(row.label)).toBeVisible()
  expect(screen.queryByText(first[0].label)).toBeNull()
  expect(api.queryRegistrationRoster.mock.calls[1][1]).toMatchObject({ status: 'cancel_pending', search: '', page: 2, pageSize: 10 })
  await api.user.click(await button('核准取消'))
  await api.user.click(await button('返回待審清單'))
  await button('核准取消')
  expect(api.approveRegistration).not.toHaveBeenCalled()
  expect(api.queryRegistrationRoster).toHaveBeenCalledTimes(3)
})
