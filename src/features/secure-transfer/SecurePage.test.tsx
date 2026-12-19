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
  return { api, packet, row }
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
  expect(api.claim.mock.calls[0][2]).toBe('here')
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
  fireEvent(window,new Event('pagehide'))
  fireEvent(window,new Event('pageshow'))
  expect(await screen.findByRole('button',{name:'領取測試甲的訊息'})).toBeVisible()
  expect(screen.queryByLabelText('驗證器代碼')).toBeNull()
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

it.each(['register','approve','revoke','claim'] as const)('resumes %s only after revalidation, with an empty code', async kind => {
  const user = userEvent.setup()
  const {api,row} = fixture()
  if (kind === 'register') api.devices.mockResolvedValue({localId:null,devices:[]})
  if (kind === 'approve') api.devices.mockResolvedValue({localId:'here',devices:[{...device,active:false}]})
  const names = {register:'登記此裝置',approve:'核准此裝置',revoke:'撤銷裝置',claim:'領取測試甲的訊息'}
  render(<Receiver api={api}/>)
  await user.click(await screen.findByRole('button',{name:names[kind]}))
  if (kind === 'claim') await user.click(screen.getByRole('button',{name:'確認領取'}))
  await user.type(screen.getByLabelText('驗證器代碼'),'123456')
  const hidden = vi.spyOn(document,'hidden','get').mockReturnValue(true)
  try {
    fireEvent(document,new Event('visibilitychange'))
    expect(screen.queryByLabelText('驗證器代碼')).toBeNull()
    api.inbox.mockResolvedValue([{...row,name:'更新姓名'}])
    hidden.mockReturnValue(false)
    fireEvent(document,new Event('visibilitychange'))
    expect(screen.queryByLabelText('驗證器代碼')).toBeNull()
    expect(await screen.findByLabelText('驗證器代碼')).toHaveValue('')
    expect(api.devices).toHaveBeenCalledTimes(2)
    if (kind === 'claim') {
      expect(api.inbox).toHaveBeenCalledTimes(2)
      expect(screen.queryByText(/更新姓名|測試甲/)).toBeNull()
    }
    expect(api[kind]).not.toHaveBeenCalled()
  } finally { hidden.mockRestore() }
})

it.each(['expired','removed','revoked','changed'] as const)('drops a pending claim if %s on return', async reason => {
  const user = userEvent.setup()
  const {api,row} = fixture()
  render(<Receiver api={api}/>)
  await user.click(await screen.findByRole('button',{name:'領取測試甲的訊息'}))
  await user.click(screen.getByRole('button',{name:'確認領取'}))
  fireEvent(window,new Event('pagehide'))
  if (reason === 'expired') api.inbox.mockResolvedValue([{...row,expiresAt:Date.now()-1}])
  if (reason === 'removed') api.inbox.mockResolvedValue([])
  if (reason === 'revoked') api.devices.mockResolvedValue({localId:null,devices:[]})
  if (reason === 'changed') api.devices.mockResolvedValue({localId:'new',devices:[{...device,deviceId:'new'}]})
  fireEvent(window,new Event('pageshow'))
  expect(await screen.findByText(/操作已取消/)).toBeVisible()
  expect(screen.queryByLabelText('驗證器代碼')).toBeNull()
  expect(api.claim).not.toHaveBeenCalled()
})

it('removes stale names after proof failure and recovers registration on retry', async () => {
  vi.useFakeTimers()
  const {api} = fixture()
  const view = render(<Receiver api={api}/>)
  try {
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText('測試甲')).toBeVisible()
    api.inbox.mockRejectedValue(Error())
    api.devices.mockResolvedValue({localId:null,devices:[]})
    await act(() => vi.advanceTimersByTimeAsync(15000))
    expect(screen.queryByText('測試甲')).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(60000))
    expect(screen.getByText('登記此裝置')).toBeVisible()
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it.each([false,true])('expires only unsubmitted verification (submitted=%s)', async submitted => {
  const user = userEvent.setup()
  const {api,row} = fixture()
  api.claim.mockReturnValue(new Promise(() => {}))
  const view = render(<Receiver api={api}/>)
  await user.click(await screen.findByRole('button',{name:'領取測試甲的訊息'}))
  vi.useFakeTimers()
  try {
    fireEvent.click(screen.getByRole('button',{name:'確認領取'}))
    const field = screen.getByLabelText('驗證器代碼')
    fireEvent.change(field,{target:{value:'123456'}})
    expect(field).toHaveValue('123456')
    if (submitted) fireEvent.submit(field.closest('form')!)
    await act(() => vi.advanceTimersByTimeAsync(row.expiresAt-Date.now()+1))
    if (submitted) {
      expect(api.claim).toHaveBeenCalledOnce()
      expect(api.claim.mock.calls[0][3].aborted).toBe(false)
      expect(field).toBeDisabled()
    } else {
      expect(api.claim).not.toHaveBeenCalled()
      expect(screen.queryByLabelText('驗證器代碼')).toBeNull()
      expect(screen.getByText(/訊息已到期/)).toBeVisible()
    }
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('cancels verification without submitting when the inbox is rate limited on return', async () => {
  const user = userEvent.setup()
  const {api} = fixture()
  render(<Receiver api={api}/>)
  await user.click(await screen.findByRole('button',{name:'撤銷裝置'}))
  await user.type(screen.getByLabelText('驗證器代碼'),'123456')
  fireEvent(window,new Event('pagehide'))
  api.inbox.mockRejectedValueOnce(new Error('429'))
  fireEvent(window,new Event('pageshow'))
  expect(await screen.findByText(/操作已取消/)).toBeInTheDocument()
  expect(screen.queryByLabelText('驗證器代碼')).toBeNull()
  expect(api.revoke).not.toHaveBeenCalled()
})
