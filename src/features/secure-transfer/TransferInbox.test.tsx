import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { TransferInbox } from './TransferInbox'

const now = Date.now()
const rows = [
  { id:'later', name:'測試甲', sentAt:now, expiresAt:now+600000, passwordRequired:true },
  { id:'first', name:'測試乙', sentAt:now, expiresAt:now+60000, passwordRequired:false },
  { id:'gone', name:'測試丙', sentAt:now-60000, expiresAt:now-1, passwordRequired:false },
]
afterEach(() => { vi.useRealTimers() })

it('sorts by expiry, omits expired rows and confirms before claiming', async () => {
  const user = userEvent.setup()
  const onClaim = vi.fn()
  render(<TransferInbox rows={rows} connected onClaim={onClaim}/>)
  expect(screen.queryByText('測試丙')).toBeNull()
  const first = screen.getAllByRole('button')[0]
  expect(first).toHaveAccessibleName('領取測試乙的訊息')
  await user.click(first)
  expect(onClaim).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button',{name:'確認領取'}))
  expect(onClaim).toHaveBeenCalledExactlyOnceWith('first')
})

it('does not retain names or a pending confirmation after losing the inbox', async () => {
  const user = userEvent.setup()
  const onClaim = vi.fn()
  const view = render(<TransferInbox rows={rows} connected onClaim={onClaim}/>)
  await user.click(screen.getByRole('button',{name:'領取測試甲的訊息'}))
  expect(screen.getByText(/請先備妥解密密碼/)).toBeInTheDocument()
  view.rerender(<TransferInbox rows={[]} connected={false} onClaim={onClaim}/>)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText(/測試甲/)).toBeNull()
  expect(screen.queryByText(/目前沒有/)).toBeNull()
  expect(onClaim).not.toHaveBeenCalled()
})

it('removes expired rows without requiring another response', () => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  render(<TransferInbox rows={rows} connected onClaim={vi.fn()}/>)
  act(() => { vi.advanceTimersByTime(60000) })
  expect(screen.queryByText('測試乙')).toBeNull()
  expect(screen.getByText('測試甲')).toBeInTheDocument()
})

it('drops expired entries immediately when reconnecting after an idle interval', () => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const view = render(<TransferInbox rows={[]} connected={false} onClaim={vi.fn()}/>)
  act(() => { vi.advanceTimersByTime(61000) })
  view.rerender(<TransferInbox rows={rows} connected onClaim={vi.fn()}/>)
  expect(screen.queryByText('測試乙')).toBeNull()
  expect(screen.getByText('測試甲')).toBeInTheDocument()
})

it('appends an earlier-expiring arrival without moving focus or remounting other rows', async () => {
  const onClaim = vi.fn()
  const view = render(<TransferInbox rows={[rows[0]]} connected onClaim={onClaim}/>)
  const button = screen.getByRole('button', {name:'領取測試甲的訊息'})
  button.focus()
  expect(screen.queryByText('新訊息')).toBeNull()
  view.rerender(<TransferInbox rows={[rows[1],rows[0]]} connected onClaim={onClaim}/>)
  expect(screen.getAllByRole('button')[0]).toBe(button)
  expect(button).toHaveFocus()
  expect(screen.getByText('新訊息').closest('li')).toHaveTextContent('測試乙')
  await userEvent.click(button)
  view.rerender(<TransferInbox rows={[...rows]} connected onClaim={onClaim}/>)
  expect(screen.getByRole('dialog')).toHaveTextContent('測試甲')
  expect(onClaim).not.toHaveBeenCalled()
})

it('marks only new arrivals and clears their highlight without replaying it on repeated polls', () => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const props = {connected:true,onClaim:vi.fn()}
  const view = render(<TransferInbox rows={[]} {...props}/>)
  view.rerender(<TransferInbox rows={[rows[1]]} {...props}/>)
  expect(screen.getByText('新訊息')).toBeVisible()
  act(() => vi.advanceTimersByTime(31000))
  view.rerender(<TransferInbox rows={[{...rows[1]}]} {...props}/>)
  expect(screen.queryByText('新訊息')).toBeNull()
  view.rerender(<TransferInbox rows={[]} {...props}/>)
  expect(screen.queryByText('測試乙')).toBeNull()
})

it('checks the current deadline on the first background response after an empty inbox', () => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const props = {connected:true,onClaim:vi.fn()}
  const view = render(<TransferInbox rows={[]} {...props}/>)
  act(() => vi.advanceTimersByTime(61000))
  view.rerender(<TransferInbox rows={rows} {...props}/>)
  expect(screen.queryByText('測試乙')).toBeNull()
  expect(screen.getByText('測試甲')).toBeVisible()
})
