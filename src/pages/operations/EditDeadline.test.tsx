import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { EditDeadline, type AnnualEvent } from './EditDeadline'
import type { WindowProps } from './RegistrationWindows'

const editUntil = '2090-01-31T16:00:00.000Z'
const result = { supplementUntil: editUntil, stayChangeUntil: editUntil }
const event = {
  eventId: crypto.randomUUID(), eventVersion: crypto.randomUUID(), title: '合成場次', phase: 'scheduled',
  opensAt: '2089-10-01T00:00:00Z', closesAt: editUntil, endsAt: '2090-02-10T16:00:00Z',
  authorityId: crypto.randomUUID(), controlVersion: crypto.randomUUID(), globalAdmin: true,
  paused: false, stayLocked: false, canSetEditDeadline: true, trialCount: 0, liveCount: 0,
} as const
function setup(overrides: Partial<AnnualEvent> = {}) {
  const agent = vi.fn().mockResolvedValue(result)
  const done = vi.fn()
  render(<EditDeadline event={{ ...event, ...overrides }} api={{ agent } as unknown as WindowProps['api']} done={done}/>)
  fireEvent.click(screen.getByText(/報名資料修改截止/))
  return { agent, done }
}
function enter(value = '2090-02-01T00:00') {
  fireEvent.change(screen.getByLabelText(/修改截止（台灣時間）/), { target: { value } })
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('starts blank and submits both cutoffs in one confirmed Taiwan-time command with no intake changes', async () => {
  const { agent, done } = setup({ stayLocked: true })
  expect(screen.getByText(/同房已鎖定/)).toBeVisible()
  expect(screen.getByLabelText(/修改截止（台灣時間）/)).toHaveValue('')
  for (const value of ['2090-01-31T23:59', '2090-02-11T00:01']) {
    enter(value)
    expect(screen.getByRole('button', { name: '預覽影響' })).toBeDisabled()
  }
  enter()
  click('預覽影響')
  expect(screen.getByText(/最後可修改時間/)).toHaveTextContent('23:59:59')
  click('取消')
  expect(agent).not.toHaveBeenCalled()
  click('預覽影響')
  enter('2090-02-11T00:00')
  expect(screen.queryByText('確認儲存')).toBeNull()
  enter()
  click('預覽影響')
  click('確認儲存')
  await waitFor(() => expect(done).toHaveBeenCalledOnce())
  expect(agent).toHaveBeenCalledOnce()
  expect(agent.mock.calls[0][0]).toEqual({
    eventId: event.eventId, eventVersion: event.eventVersion, authorityId: event.authorityId,
    controlVersion: event.controlVersion, action: 'editDeadline', editUntil,
  })
})

it.each([{ globalAdmin: false }, { canSetEditDeadline: undefined }, { paused: true },
  { supplementUntil: '2020-01-01T00:00:00Z' }])('keeps the cutoff read-only when unavailable %j', overrides => {
  setup(overrides)
  expect(screen.queryByLabelText(/修改截止（台灣時間）/)).toBeNull()
})

it('shows split legacy cutoffs and never retries a partial result', async () => {
  const { agent, done } = setup({ stayChangeUntil: '2020-01-01T00:00:00Z' })
  expect(screen.getByText(/目前分開設定/)).toBeVisible()
  expect(screen.getByText(/護照補件 · 尚未設定/)).toHaveTextContent(/住宿及同房 · 2020/)
  agent.mockResolvedValueOnce({ supplementUntil: editUntil })
  enter()
  click('預覽影響')
  expect(screen.getByText(/重新開放住宿/)).toBeVisible()
  click('確認儲存')
  await screen.findByText(/請返回排程重新查詢/)
  expect(agent).toHaveBeenCalledOnce()
  expect(done).not.toHaveBeenCalled()
  expect(screen.queryByText('確認儲存')).toBeNull()
})

it('displays matching cutoffs once and does not resave the same instant', () => {
  setup({ ...result, stayChangeUntil: '2090-02-01T00:00:00+08:00' })
  expect(screen.getByText(/報名資料修改截止/)).toHaveTextContent('2090')
  enter()
  expect(screen.getByRole('button', { name: '預覽影響' })).toBeDisabled()
})

it('keeps the settings drawer open until a confirmed save settles', async () => {
  const { DeskSettings } = await import('./AnnualWorkspace')
  const close = vi.fn()
  const done = vi.fn()
  let finish!: () => void
  const agent = () => new Promise(resolve => { finish = () => resolve(result) })
  render(<DeskSettings modern open close={close}>
    <EditDeadline event={event} api={{ agent } as unknown as WindowProps['api']} done={done}/>
  </DeskSettings>)
  fireEvent.click(await screen.findByText(/報名資料修改截止/))
  enter()
  click('預覽影響')
  click('確認儲存')
  click('關閉場次設定')
  expect(close).not.toHaveBeenCalled()
  finish()
  await waitFor(() => expect(done).toHaveBeenCalledOnce())
  click('關閉場次設定')
  expect(close).toHaveBeenCalledOnce()
})
