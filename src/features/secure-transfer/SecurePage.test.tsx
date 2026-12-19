import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { Receiver } from './Receiver'

const device = { deviceId:'here', active:true, createdAt:Date.now() }

function fixture() {
  const row = {id:'row', name:'測試甲', sentAt:Date.now(), expiresAt:Date.now()+600000, passwordRequired:true}
  const packet = { expiresAt:Date.now()+60000, clear:vi.fn(), open:vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue('<b>test</b>') }
  const api = {
    devices:vi.fn().mockResolvedValue({localId:'here', devices:[device]}),
    register:vi.fn(), approve:vi.fn(), revoke:vi.fn(), count:vi.fn(),
    inbox:vi.fn().mockResolvedValue([row]), claim:vi.fn().mockResolvedValue(packet),
  }
  return { api, packet }
}

it('claims once, retries password locally, clears on pagehide', async () => {
  const user = userEvent.setup()
  const {api,packet} = fixture()
  render(<Receiver api={api}/>)
  await user.click(await screen.findByRole('button',{name:'領取測試甲的訊息'}))
  await user.click(screen.getByRole('button',{name:'確認領取'}))
  await user.type(screen.getByLabelText('驗證器代碼'), '123456')
  await user.click(screen.getByRole('button',{name:'驗證並領取'}))
  for (const password of ['bad','right']) {
    await user.type(await screen.findByLabelText('解密密碼'), password)
    await user.click(screen.getByRole('button',{name:'解密'}))
  }
  expect(await screen.findByText('<b>test</b>')).toBeInTheDocument()
  expect(api.claim).toHaveBeenCalledOnce()
  expect(packet.open).toHaveBeenCalledTimes(2)
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText('<b>test</b>')).toBeNull()
  expect(packet.clear).toHaveBeenCalled()
})

it('never polls inbox until this device is active and rejects late results', async () => {
  const {api} = fixture()
  api.devices.mockResolvedValue({localId:'here',devices:[{...device,active:false}]})
  render(<Receiver api={api}/>)
  expect(await screen.findByText('核准此裝置')).toBeInTheDocument()
  expect(api.inbox).not.toHaveBeenCalled()
  act(() => window.dispatchEvent(new Event('pagehide')))
  expect(screen.queryByText('核准此裝置')).toBeNull()
})

it('clears a late claim instead of trying to open it after leaving the inbox', async () => {
  const user = userEvent.setup()
  const {api,packet} = fixture()
  let resolve!: (value:typeof packet) => void
  api.claim.mockReturnValue(new Promise<typeof packet>(done => { resolve = done }))
  const view = render(<Receiver api={api}/>)
  await user.click(await screen.findByRole('button',{name:'領取測試甲的訊息'}))
  await user.click(screen.getByRole('button',{name:'確認領取'}))
  await user.type(screen.getByLabelText('驗證器代碼'), '123456')
  await user.click(screen.getByRole('button',{name:'驗證並領取'}))
  view.unmount()
  await act(async () => { resolve(packet) })
  expect(packet.clear).toHaveBeenCalledOnce()
  expect(packet.open).not.toHaveBeenCalled()
})

it('shares the gateway budget by polling only the inbox every 15s and refreshing devices on return', async () => {
  vi.useFakeTimers()
  const {api} = fixture()
  const view = render(<Receiver api={api}/>)
  try {
    await act(() => vi.advanceTimersByTimeAsync(14999))
    expect(api.inbox).toHaveBeenCalledOnce()
    await act(() => vi.advanceTimersByTimeAsync(30001))
    expect(api.inbox).toHaveBeenCalledTimes(4)
    expect(api.devices).toHaveBeenCalledOnce()
    fireEvent(window,new Event('pagehide'))
    await act(() => vi.advanceTimersByTimeAsync(60000))
    expect(api.inbox).toHaveBeenCalledTimes(4)
    fireEvent(window,new Event('pageshow'))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(api.devices).toHaveBeenCalledTimes(2)
    expect(api.inbox).toHaveBeenCalledTimes(5)
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})
