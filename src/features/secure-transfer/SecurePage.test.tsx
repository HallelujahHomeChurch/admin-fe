import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { Receiver } from './Receiver'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function fixture(ttl = 600000, reusable = false) {
  const row = {...(reusable ? {reusable} : {}),id:'row',name:'測試甲',sentAt:Date.now(),expiresAt:Date.now()+ttl,passwordRequired:true}
  const api = {
    inbox:vi.fn().mockResolvedValue([row]),count:vi.fn(),
    claim:vi.fn().mockResolvedValue('<b>test</b>'),
  }
  const view = render(<Receiver api={api}/>)
  return {api,row,view}
}

async function select() {
  await userEvent.click(await screen.findByRole('button',{name:'開啟測試甲的訊息'}))
  return screen.getByLabelText('解密密碼')
}

function submit(field:HTMLElement,password = ' synthetic ') {
  fireEvent.change(field,{target:{value:password}})
  fireEvent.submit(field.closest('form')!)
}

it('shows metadata before opening and preserves the exact password for an explicit retry', async () => {
  const {api,row} = fixture()
  expect(await screen.findByText('測試甲')).toBeVisible()
  expect(screen.getByText(/傳送時間/)).toBeVisible()
  expect(screen.getByText(/剩餘時間/)).toBeVisible()
  const field = await select()
  for (const invalid of ['','   ','界'.repeat(129)]) submit(field,invalid)
  expect(api.claim).not.toHaveBeenCalled()
  api.claim.mockRejectedValueOnce({status:422})
  submit(field)
  expect(await screen.findByText(/密碼不正確或訊息已無法領取/)).toBeVisible()
  expect(field).toHaveValue('')
  expect(api.claim).toHaveBeenCalledExactlyOnceWith(row,' synthetic ',expect.any(AbortSignal))
  submit(field,'🌙'.repeat(128))
  expect(await screen.findByText('<b>test</b>')).toBeVisible()
  expect(api.claim).toHaveBeenCalledTimes(2)
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText('<b>test</b>')).toBeNull()
  expect(screen.queryByText('測試甲')).toBeNull()
})

it.each([[429,/次數過多/],[410,/撤回/],[403,/權限/],[503,/無法確認開啟結果/]] as const)(
  'distinguishes status %s without automatic retry',async (status,notice) => {
    const {api} = fixture()
    api.claim.mockRejectedValueOnce({status})
    submit(await select())
    expect(await screen.findByText(notice)).toBeVisible()
    expect(api.claim).toHaveBeenCalledOnce()
  })

it('clears input on hide, rechecks on return, and aborts late results', async () => {
  const {api} = fixture()
  const field = await select()
  fireEvent.change(field,{target:{value:'synthetic'}})
  const hidden = vi.spyOn(document,'hidden','get').mockReturnValue(true)
  fireEvent(document,new Event('visibilitychange'))
  expect(screen.queryByLabelText('解密密碼')).toBeNull()
  hidden.mockReturnValue(false)
  fireEvent(document,new Event('visibilitychange'))
  const fresh = await select()
  expect(fresh).toHaveValue('')
  let resolve!:(text:string)=>void
  api.claim.mockReturnValue(new Promise(done => { resolve = done }))
  submit(fresh)
  fireEvent(window,new Event('pagehide'))
  expect(api.claim.mock.calls[0][2].aborted).toBe(true)
  fireEvent(window,new Event('pageshow'))
  await act(async () => resolve('late result'))
  expect(screen.queryByText('late result')).toBeNull()
})

it('keeps focus and draft across polls, then cancels if the row disappears', async () => {
  const {api,row} = fixture()
  const field = await select()
  field.focus()
  fireEvent.change(field,{target:{value:'synthetic'}})
  api.inbox.mockResolvedValue([{...row}])
  await act(async () => { fireEvent(window,new Event('online')) })
  expect(field).toHaveFocus()
  expect(field).toHaveValue('synthetic')
  api.inbox.mockResolvedValue([])
  fireEvent(window,new Event('online'))
  expect(await screen.findByText(/撤回/)).toBeVisible()
  expect(screen.queryByLabelText('解密密碼')).toBeNull()
})

it.each([20000,600000])('honors expiry and 60s limit after removal by a successful claim (%s)',async ttl => {
  const {api,row} = fixture(ttl)
  const field = await select()
  vi.useFakeTimers()
  api.inbox.mockResolvedValue([])
  await act(async () => { submit(field) })
  await act(async () => { fireEvent(window,new Event('online')) })
  const until = Math.min(row.expiresAt-Date.now(),60000)
  await act(() => vi.advanceTimersByTimeAsync(until-1))
  expect(screen.getByText('<b>test</b>')).toBeVisible()
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(screen.queryByText('<b>test</b>')).toBeNull()
})

it('polls every 15s, clears names on failure, and pauses when hidden', async () => {
  vi.useFakeTimers()
  const {api} = fixture()
  await act(() => vi.advanceTimersByTimeAsync(14999))
  expect(api.inbox).toHaveBeenCalledOnce()
  await act(() => vi.advanceTimersByTimeAsync(30001))
  expect(api.inbox).toHaveBeenCalledTimes(4)
  expect(screen.getByText('測試甲')).toBeVisible()
  api.inbox.mockRejectedValueOnce(Error())
  await act(() => vi.advanceTimersByTimeAsync(15000))
  expect(screen.queryByText('測試甲')).toBeNull()
  fireEvent(window,new Event('pagehide'))
  await act(() => vi.advanceTimersByTimeAsync(60000))
  expect(api.inbox).toHaveBeenCalledTimes(5)
  fireEvent(window,new Event('pageshow'))
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(api.inbox).toHaveBeenCalledTimes(6)
})

it('keeps a labelled read-only text region separate from the countdown and clears it on close', async () => {
  const {api} = fixture(7*86400000)
  const text = '第一行\n  <b>第二行</b>\n' + '文'.repeat(3900)
  api.claim.mockResolvedValueOnce(text)
  const field = await select()
  expect(screen.getByText(/這則訊息只能開啟一次/)).toBeVisible()
  submit(field)
  const content = await screen.findByRole('region',{name:'訊息內容'})
  expect(content.textContent).toBe(text)
  expect(content).toHaveAttribute('tabindex','0')
  expect(content.querySelector('b')).toBeNull()
  expect(screen.getByRole('timer')).toHaveTextContent(/剩餘 .* 秒/)
  await userEvent.click(screen.getByRole('button',{name:'關閉並清除'}))
  expect(content).not.toBeInTheDocument()
  expect(api.claim).toHaveBeenCalledOnce()
})

it('requires a fresh password each time a reusable message opens', async () => {
  const {api} = fixture(600000,true)
  for (let i=0;i<2;i++) {
    const field = await select()
    expect(field).toHaveValue('')
    expect(screen.getByText('期限內可用原密碼重複開啟')).toBeVisible()
    submit(field)
    await screen.findByRole('region',{name:'訊息內容'})
    await userEvent.click(screen.getByRole('button',{name:'關閉並清除'}))
    expect(screen.queryByText('<b>test</b>')).toBeNull()
  }
  expect(api.claim).toHaveBeenCalledTimes(2)
})

it('reports a reusable message only after rendering the decrypted text',async () => {
  const report = vi.fn(async () => ({}))
  const row = {id:'row',name:'測試甲',sentAt:Date.now(),expiresAt:Date.now()+600000,passwordRequired:true,reusable:true}
  const api = {
    inbox:vi.fn().mockResolvedValue([row]), count:vi.fn(), claim:vi.fn(),
    read:vi.fn().mockRejectedValueOnce({status:422}).mockResolvedValue({text:'已解密的內容',report}),
  }
  render(<Receiver api={api}/>)
  const field = await select()
  submit(field)
  await screen.findByText(/密碼不正確/)
  expect(report).not.toHaveBeenCalled()
  submit(field)
  await screen.findByText('已解密的內容')
  await vi.waitFor(() => expect(report).toHaveBeenCalledOnce())
})

it('searches across pages and resets pagination when filtering',async () => {
  const page = vi.fn().mockResolvedValue({rows:[],hasMore:true})
  render(<Receiver api={{page,inbox:vi.fn(),count:vi.fn(),claim:vi.fn()}}/>)
  await screen.findByText('目前沒有訊息。')
  await userEvent.click(screen.getByRole('button',{name:'下一頁'}))
  expect(page.mock.lastCall?.[0]).toEqual({page:1,code:'',unopened:false})
  await userEvent.type(screen.getByLabelText('訊息短編號'),'#AB1234EF')
  await userEvent.click(screen.getByRole('button',{name:'查詢'}))
  expect(page.mock.lastCall?.[0]).toEqual({page:0,code:'ab1234ef',unopened:false})
  await userEvent.click(screen.getByRole('button',{name:'尚無開啟紀錄'}))
  expect(page.mock.lastCall?.[0]).toEqual({page:0,code:'ab1234ef',unopened:true})
})

it('keeps the reader open when a row leaves the filter but clears it on revocation',async () => {
  const row = {id:'ab1234ef-1234',name:'測試甲',sentAt:Date.now(),expiresAt:Date.now()+600000,passwordRequired:true,reusable:true}
  const page = vi.fn().mockResolvedValue({rows:[row],hasMore:false})
  render(<Receiver api={{page,inbox:vi.fn(),count:vi.fn(),claim:vi.fn().mockResolvedValue('已解密的內容')}}/>)
  await userEvent.click(screen.getByRole('button',{name:'尚無開啟紀錄'}))
  submit(await select())
  await screen.findByText('已解密的內容')
  page.mockResolvedValueOnce({rows:[],hasMore:false})
  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(page.mock.lastCall?.[0]).toEqual({page:0,code:'ab1234ef',unopened:false})
  expect(screen.getByText('已解密的內容')).toBeVisible()
  page.mockResolvedValue({rows:[],hasMore:false})
  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(screen.queryByText('已解密的內容')).toBeNull()
})
it('copies only the exact opened text on demand, handles denial and blocks late clicks', async () => {
  const {api} = fixture()
  const field = await select()
  const text = '  第一行\n<b>第二行</b> 🌱  '
  api.claim.mockResolvedValueOnce(text)
  const writeText = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined)
  const previous = Object.getOwnPropertyDescriptor(navigator,'clipboard')
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}})
  try {
    expect(screen.queryByRole('button',{name:'複製'})).toBeNull()
    submit(field)
    const button = await screen.findByRole('button',{name:'複製'})
    expect(writeText).not.toHaveBeenCalled()
    await userEvent.click(button)
    expect(await screen.findByText(/請手動選取/)).toBeVisible()
    await userEvent.click(button)
    expect(await screen.findByText(/不會清除剪貼簿/)).toBeVisible()
    expect(writeText.mock.calls).toEqual([[text],[text]])
    vi.spyOn(Date,'now').mockReturnValue(Date.now()+61000)
    fireEvent.click(button)
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(api.claim).toHaveBeenCalledOnce()
    fireEvent(window,new Event('pagehide'))
    expect(screen.queryByText('已複製')).toBeNull()
  } finally {
    if (previous) Object.defineProperty(navigator,'clipboard',previous)
    else Reflect.deleteProperty(navigator,'clipboard')
  }
})

it('keeps search before results and hides irrelevant controls on a single page', async () => {
  const page = vi.fn().mockResolvedValue({rows:[],hasMore:false})
  render(<Receiver api={{page,inbox:vi.fn(),count:vi.fn(),claim:vi.fn()}}/>)
  await screen.findByText('目前沒有訊息。')
  const input = screen.getByLabelText('訊息短編號')
  expect(screen.getByRole('heading',{name:'加密訊息'}).compareDocumentPosition(input)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(screen.queryByRole('button',{name:'下一頁'})).toBeNull()
  expect(screen.queryByRole('button',{name:'清除查詢'})).toBeNull()
  await userEvent.type(input,'#')
  expect(input).toHaveAttribute('aria-invalid','true')
  await userEvent.type(input,'12345678')
  await userEvent.click(screen.getByRole('button',{name:'查詢'}))
  await screen.findByText('找不到符合此編號的訊息。')
  await userEvent.click(screen.getByRole('button',{name:'清除查詢'}))
  expect(input).toHaveValue('')
  expect(input).toHaveFocus()
  await screen.findByText('目前沒有訊息。')
})

it('keeps a way back from an empty last page', async () => {
  const page = vi.fn().mockResolvedValueOnce({rows:[],hasMore:true}).mockResolvedValue({rows:[],hasMore:false})
  render(<Receiver api={{page,inbox:vi.fn(),count:vi.fn(),claim:vi.fn()}}/>)
  await userEvent.click(await screen.findByRole('button',{name:'下一頁'}))
  await screen.findByText('第 2 頁')
  await userEvent.click(screen.getByRole('button',{name:'上一頁'}))
  expect(page.mock.lastCall?.[0].page).toBe(0)
})
