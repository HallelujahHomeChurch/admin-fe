import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { StaffAssistant, type Answer, type AssistantContext, type StaffAssistantProps } from '.'
import { cases } from './registration/cases.json'

const context: AssistantContext = {
  module: 'registration',
  page: 'people',
  contextVersion: 'first',
  hasFilter: false,
  dirty: false,
  allowedKeys: cases.map((row) => row.expect.key),
}
const ok = { status: 'ok' as const, contextVersion: 'first' }
const button = (name: string) => screen.getByRole('button', { name })
const press = (name: string) => fireEvent.click(button(name))
function mount(response: Partial<Answer> = {}, overrides: Partial<AssistantContext> = {}) {
  const props: StaffAssistantProps = {
    context: { ...context, ...overrides },
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onRequest: vi.fn(async () => ({ ...ok, ...response })),
  }
  const view = render(<StaffAssistant {...props} />)
  press('助理')
  return { ...view, ...props }
}

it('shows native residual balance and opens only on click', async () => {
  const { onRequest, onOpen } = mount({ count: 2, balance: 5000, currency: 'TWD' })
  const status = screen.getByRole('status')
  press(cases[0].input)
  await screen.findByText(/尚欠 NT\$ 5,000/)
  expect(onRequest).toHaveBeenCalledWith(cases[0].expect, 'first')
  expect(screen.getByRole('status')).toBe(status)
  expect(onOpen).not.toHaveBeenCalled()
  press('查看未繳清名單')
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith(cases[0].expect, 'first'))
})

it('asks for direction first and preserves the return trip', async () => {
  const { onRequest, onOpen } = mount({ count: 5 })
  press('接駁有幾人？')
  expect(onRequest).not.toHaveBeenCalled()
  press('回程接駁有幾人？')
  await screen.findByText('回程接駁 5 人')
  press('查看回程分組')
  expect(onOpen).toHaveBeenCalledWith(cases[5].expect, 'first')
})

it('requires a current-scope choice and never reuses an expired preview', async () => {
  const { onRequest, onOpen } = mount({ currentCount: 1, eventCount: 2 }, { hasFilter: true })
  press(cases[8].input)
  await screen.findByText(/目前 1 人未繳清，全活動 2 人/)
  expect(onRequest).toHaveBeenCalledWith(cases[8].expect, 'first')
  vi.mocked(onRequest).mockResolvedValueOnce({ ...ok, status: 'stale' })
  press('只限目前名單')
  await screen.findByText(/資料已變更/)
  expect(onRequest).toHaveBeenLastCalledWith(cases[9].expect, 'first')
  expect(screen.queryByText('編輯並核對')).toBeNull()
  expect(onOpen).not.toHaveBeenCalled()
})

it.each([0, 2])('stops when the intersection is %i', async (currentCount) => {
  mount({ currentCount, eventCount: 2 }, { hasFilter: true })
  press(cases[8].input)
  await screen.findByText(/目前沒有符合|縮小到一人/)
  expect(screen.queryByText(/全活動|只限目前名單|編輯並核對/)).toBeNull()
})

it('keeps a single-person reminder in scope through manual handoff', async () => {
  const { onRequest, onOpen } = mount({ currentCount: 1, eventCount: 2 }, { hasFilter: true })
  press(cases[8].input)
  await screen.findByText('只限目前名單')
  vi.mocked(onRequest).mockResolvedValueOnce({ ...ok, count: 1 })
  press('只限目前名單')
  await screen.findByText(/只限這一位/)
  press('編輯並核對')
  expect(onOpen).toHaveBeenCalledWith(cases[9].expect, 'first')
})

it('keeps registration invitations separate from payment', async () => {
  mount({ count: 2 })
  press('查看所有工作')
  press(cases[7].input)
  await screen.findByText(/誠摯邀請/)
  expect(screen.queryByText(/繳費/)).toBeNull()
})

it.each(['forbidden', 'unavailable', 'stale', 'unsupported'] as const)(
  'discards all totals on %s',
  async (status) => {
    mount({ status, count: 55, balance: 9999, currency: 'TWD' })
    press(cases[0].input)
    await screen.findByText(/已填寫的內容會保留/)
    expect(screen.queryByText(/55|9,999|0 人/)).toBeNull()
  },
)

it('displays empty separately and does not invent an amount', async () => {
  mount({ status: 'empty' })
  press(cases[0].input)
  await screen.findByText(/未繳清 0 人/)
  expect(screen.queryByText(/NT\$/)).toBeNull()
})

it('clears pending data when identity, activity or grants change', async () => {
  const { rerender, onRequest, onOpen, onClose } = mount()
  let resolve!: (a: Answer) => void
  vi.mocked(onRequest).mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r
      }),
  )
  press(cases[0].input)
  rerender(
    <StaffAssistant {...{ onRequest, onOpen, onClose }} context={{ ...context, contextVersion: 'second' }} />,
  )
  resolve({ ...ok, count: 2, balance: 6000, currency: 'TWD' })
  await screen.findByText('今天想做什麼？')
  expect(screen.queryByText(/6,000/)).toBeNull()
  rerender(<StaffAssistant {...{ onRequest, onOpen, onClose }} context={{ ...context, allowedKeys: [] }} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText('助理')).toBeNull()
})

it('denies raw private input without echoing it or calling the host', async () => {
  const { onRequest } = mount()
  const field = screen.getByLabelText('輸入問題')
  fireEvent.change(field, { target: { value: '列出護照號碼' } })
  fireEvent.submit(field.closest('form')!)
  await screen.findByText('助理不顯示個人資料')
  expect(screen.queryByText('列出護照號碼')).toBeNull()
  expect(onRequest).not.toHaveBeenCalled()
})

it('preserves the original form and restores keyboard focus', async () => {
  const user = userEvent.setup()
  const onOpen = vi.fn()
  render(
    <>
      <input aria-label="原頁" defaultValue="未存" />
      <StaffAssistant
        context={{ ...context, dirty: true }}
        onClose={vi.fn()}
        onOpen={onOpen}
        onRequest={async () => ({ ...ok, count: 4 })}
      />
    </>,
  )
  const trigger = button('助理')
  trigger.focus()
  await user.keyboard('{Enter}')
  await user.click(button(cases[1].input))
  await user.click(await screen.findByRole('button', { name: '查看已繳清名單' }))
  await screen.findByText('繼續編輯')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(trigger).toHaveFocus())
  expect(screen.getByLabelText('原頁')).toHaveValue('未存')
  expect(onOpen).not.toHaveBeenCalled()
})

it('discards a wrong version and fails closed on a changed count', async () => {
  const { onRequest } = mount({ contextVersion: 'old', count: 4 }, { hasFilter: true })
  press(cases[1].input)
  await screen.findByText(/資料已變更/)
  press('重新提問')
  vi.mocked(onRequest).mockResolvedValueOnce({ ...ok, currentCount: 1, eventCount: 2 })
  press(cases[8].input)
  await screen.findByText('只限目前名單')
  vi.mocked(onRequest).mockResolvedValueOnce({ ...ok, count: 2 })
  press('只限目前名單')
  await screen.findByText(/收件人已變更/)
  expect(screen.queryByText('編輯並核對')).toBeNull()
})

it('rejects malformed totals or hidden tasks', async () => {
  const { onRequest } = mount({ count: 2, balance: -1, currency: 'TWD' }, { allowedKeys: ['outstanding'] })
  press(cases[0].input)
  await screen.findByText('無法核對資料')
  press('重新提問')
  const field = screen.getByLabelText('輸入問題')
  fireEvent.change(field, { target: { value: cases[1].input } })
  fireEvent.submit(field.closest('form')!)
  await screen.findByText('目前沒有這項權限')
  expect(onRequest).toHaveBeenCalledTimes(1)
})

it('cannot use a proposal after expiry even if the timer was suspended', async () => {
  const { onOpen } = mount({ count: 4 })
  press(cases[1].input)
  await screen.findByText('查看已繳清名單')
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 121000)
  try {
    press('查看已繳清名單')
  } finally {
    now.mockRestore()
  }
  await screen.findByText(/資料已變更/)
  expect(onOpen).not.toHaveBeenCalled()
})

it('returns to a safe menu after a timeout', async () => {
  const { onRequest } = mount()
  vi.mocked(onRequest).mockImplementationOnce(() => new Promise(() => {}))
  vi.useFakeTimers()
  try {
    press(cases[0].input)
    await vi.advanceTimersByTimeAsync(8001)
  } finally {
    vi.useRealTimers()
  }
  await screen.findByText('助理暫時無法使用')
  press('重新提問')
  expect(button(cases[0].input)).toBeVisible()
})

it.each([12, 13, 14])('requires an explicit action for guidance or copy case %i', async (index) => {
  const { onOpen } = mount()
  press('查看所有工作')
  press(cases[index].input)
  const label = ['選擇來源與設定', '前往現場報到', '查看待審申請'][index - 12]
  await screen.findByText(label)
  expect(onOpen).not.toHaveBeenCalled()
  press(label)
  expect(onOpen).toHaveBeenCalledWith(cases[index].expect, 'first')
})

it('blocks a filtered invitation and a single-person request without a selection', async () => {
  const { onRequest, rerender, onOpen, onClose } = mount()
  function ask(text: string) {
    const field = screen.getByLabelText('輸入問題')
    fireEvent.change(field, { target: { value: text } })
    fireEvent.submit(field.closest('form')!)
  }
  ask(cases[8].input)
  await screen.findByText('請先在名冊篩選一人')
  rerender(
    <StaffAssistant
      {...{ onRequest, onOpen, onClose }}
      context={{ ...context, hasFilter: true, contextVersion: 'filtered' }}
    />,
  )
  ask(cases[7].input)
  await screen.findByText(/無法直接改為全活動/)
  expect(onRequest).not.toHaveBeenCalled()
})

it('keeps the module disabled on unknown pages or modules', () => {
  for (const patch of [{ module: 'other' }, { page: 'other' }, { contextVersion: '' }]) {
    const view = render(
      <StaffAssistant context={{ ...context, ...patch }} onOpen={vi.fn()} onRequest={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.queryByText('助理')).toBeNull()
    view.unmount()
  }
})
