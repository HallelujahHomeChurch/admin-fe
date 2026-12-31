import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {it, vi, expect} from 'vitest'
import userEvent from '@testing-library/user-event'
import {overseasUrl} from './overseas-url'
import {OverseasLinks} from './OverseasLinks'
const id = crypto.randomUUID()
it('keeps the link id out of the request path and rejects malformed links', () => {
  const url = new URL(overseasUrl(id, 'admin.alive.org.tw'))
  expect(url.origin).toBe('https://www.alive.org.tw')
  expect(url.hash).toBe('#' + id)
  expect(url.search).toBe('')
  expect(url.pathname).toBe('/zh-Hant/registrations/overseas')
  expect(() => overseasUrl('bad', 'admin.alive.org.tw')).toThrow()
})
it('resumes a pending generation without replaying the password', async () => {
  const Generation = crypto.randomUUID()
  const overseas = vi
    .fn()
    .mockResolvedValueOnce([
      {ID: id, Generation, Label: 'Demo', Pending: true, Expires: '2030-01-01T00:00:00Z'},
    ])
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(Error())
  render(<OverseasLinks api={{overseas}} event={id} version={id} assignment={id} />)
  fireEvent.click(screen.getByText('海外連結'))
  fireEvent.click(await screen.findByText('繼續同步'))
  expect(await screen.findByText('已儲存，請重新載入清單。')).toBeTruthy()
  expect(overseas.mock.calls[1][0]).toEqual({
    Action: 'resume',
    Group: id,
    Expected: Generation,
    Event: id,
    Version: id,
    Assignment: id,
  })
})
it('prefills Taipei cutoff and warns when organizer access expires earlier', async () => {
  const overseas = vi.fn().mockResolvedValue([])
  render(<OverseasLinks api={{overseas}} event={id} version={id} deadline="2027-03-31T16:00:00Z" />)
  fireEvent.click(screen.getByText('海外連結'))
  fireEvent.click(await screen.findByText('建立連結'))
  const expiry = screen.getByLabelText(/有效至/) as HTMLInputElement
  expect(expiry.value).toMatch(/^2027-04-01T00:00/)
  fireEvent.change(expiry, {target: {value: '2027-02-01T00:00'}})
  expect(screen.getByText(/負責人須提早/)).toBeTruthy()
})

it('uses the same passport statuses in the overseas group summary and does not infer missing from an error',async()=>{
  const overseas=vi.fn().mockResolvedValueOnce([{ID:id,Generation:crypto.randomUUID(),Label:'Demo',Pending:false,Expires:'2090-01-01T00:00:00Z'}])
    .mockResolvedValueOnce(['provided','overdue','missing','unverified','missing'].map((Status,i)=>({
      Name:'Demo'+i,Code:'CODE'+i,Room:'00000000-0000-0000-0000-000000000000',Status,Missing:i===2?['passportName','passportPhoto']:['passportPhoto'],Provided:i===0,CareReview:i===1
    })))
  render(<OverseasLinks api={{overseas}} event={id} version={id}/>)
  fireEvent.click(screen.getByText('海外連結'))
  fireEvent.click(await screen.findByText('查看團員'))
  for(const [i,label] of ['已提供','已逾期','待補件','無法核對','待補照片'].entries()){
    expect(await screen.findByText(new RegExp('Demo'+i+' · '+label))).toBeVisible()
  }
  expect(screen.getByText(/Demo1.*照顧安排待確認/)).toBeVisible()
  expect(screen.queryByText(/Demo0.*照顧安排待確認/)).toBeNull()
})

it('filters and clears groups without making another request', async () => {
  const overseas = vi.fn().mockResolvedValue(['North','South'].map(Label => ({
    ID: crypto.randomUUID(), Generation: crypto.randomUUID(), Label, Pending: true, Expires: '2030-01-01T00:00:00Z',
  })))
  render(<OverseasLinks api={{overseas}} event={id} version={id} assignment={id} />)
  fireEvent.click(screen.getByText('海外連結'))
  const filter = await screen.findByRole('searchbox', {name:'搜尋團體'})
  fireEvent.change(filter, {target:{value:'north'}})
  expect(screen.queryByText('South')).toBeNull()
  fireEvent.click(screen.getByRole('button', {name:'清除搜尋'}))
  expect(filter).toHaveFocus()
  expect(screen.getByText('South')).toBeVisible()
  expect(overseas).toHaveBeenCalledOnce()
})

it('reveals and copies only a requested group password and hides it on demand', async () => {
  const user = userEvent.setup()
  const password = 'fixture-password-0123'
  const Generation = crypto.randomUUID()
  const overseas = vi.fn().mockResolvedValueOnce([
    {ID: id, Generation, Label: 'Demo', Pending: false, PasswordAvailable: true, Expires: '2090-01-01T00:00:00Z'},
  ]).mockResolvedValue({Password: password})
  const copy = vi.spyOn(navigator.clipboard, 'writeText')
  render(<OverseasLinks api={{overseas}} event={id} version={id} assignment={id}/>)
  await user.click(screen.getByText('海外連結'))
  await screen.findByText('Demo')
  expect(screen.queryByDisplayValue(password)).toBeNull()
  expect(overseas).toHaveBeenCalledOnce()
  await user.click(screen.getByText('顯示密碼'))
  expect(await screen.findByDisplayValue(password)).toHaveAttribute('readonly')
  expect(overseas.mock.calls[1][0]).toEqual({Action: 'passwordRead', Group: id, Expected: Generation, Event: id, Version: id, Assignment: id})
  await user.click(screen.getByText('隱藏密碼'))
  expect(screen.queryByDisplayValue(password)).toBeNull()
  await user.click(screen.getByText('複製密碼'))
  expect(await screen.findByText('已複製密碼')).toBeVisible()
  expect(copy).toHaveBeenCalledWith(password)
  expect(overseas.mock.calls[2][0]).toEqual(overseas.mock.calls[1][0])
  expect(screen.queryByDisplayValue(password)).toBeNull()
  copy.mockRestore()
})

it('offers a reset for an existing hash-only password and enables retrieval after save', async () => {
  const Generation = crypto.randomUUID()
  const row = {ID: id, Generation, Label: 'Demo', Pending: false, PasswordAvailable: false, Expires: '2090-01-01T00:00:00Z'}
  const overseas = vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce({}).mockResolvedValueOnce([{...row, Generation: crypto.randomUUID(), PasswordAvailable: true}])
  render(<OverseasLinks api={{overseas}} event={id} version={id}/>)
  fireEvent.click(screen.getByText('海外連結'))
  expect(await screen.findByText('密碼尚未可查閱，請修改密碼一次。')).toBeVisible()
  expect(screen.queryByText('顯示密碼')).toBeNull()
  fireEvent.click(screen.getByText('修改設定／密碼'))
  const password = screen.getByLabelText('新密碼（留空沿用）')
  expect(password).toHaveAttribute('type', 'password')
  fireEvent.change(password, {target: {value: 'fixture-reset-password'}})
  fireEvent.click(screen.getByRole('button', {name: '顯示密碼'}))
  expect(password).toHaveAttribute('type', 'text')
  expect(password).toHaveValue('fixture-reset-password')
  expect(overseas).toHaveBeenCalledOnce()
  fireEvent.submit(password.closest('form')!)
  await waitFor(() => expect(overseas.mock.calls[1][0]).toMatchObject({Action:'configure', Group:id, Expected:Generation, Password:'fixture-reset-password'}))
  expect(await screen.findByText('顯示密碼')).toBeVisible()
  expect(screen.queryByText('密碼尚未可查閱，請修改密碼一次。')).toBeNull()
})

it('reloads a changed group before retrying password retrieval', async () => {
  const row = {ID: id, Generation: crypto.randomUUID(), Label: 'Demo', Pending: false, PasswordAvailable: true, Expires: '2090-01-01T00:00:00Z'}
  const next = {...row, Generation: crypto.randomUUID()}
  const overseas = vi.fn().mockResolvedValueOnce([row]).mockRejectedValueOnce(Error())
    .mockResolvedValueOnce([next]).mockResolvedValueOnce({Password: 'fresh-fixture-password'})
  render(<OverseasLinks api={{overseas}} event={id} version={id}/>)
  fireEvent.click(screen.getByText('海外連結'))
  fireEvent.click(await screen.findByText('顯示密碼'))
  expect(await screen.findByText('無法查閱密碼，請重新載入清單。')).toBeVisible()
  expect(screen.queryByText('顯示密碼')).toBeNull()
  fireEvent.click(screen.getByText('重新載入清單'))
  fireEvent.click(await screen.findByText('顯示密碼'))
  expect(await screen.findByDisplayValue('fresh-fixture-password')).toBeVisible()
  expect(overseas.mock.calls[3][0]).toMatchObject({Action: 'passwordRead', Expected: next.Generation})
})

it.each(['顯示密碼', '複製密碼'])('cancels pending %s when the document becomes hidden', async action => {
  userEvent.setup()
  const copy = vi.spyOn(navigator.clipboard, 'writeText')
  const visibility = vi.spyOn(document, 'hidden', 'get')
  visibility.mockReturnValue(false)
  let resolve!: (value: {Password: string}) => void
  const pending = new Promise<{Password: string}>(done => { resolve = done })
  const overseas = vi.fn().mockResolvedValueOnce([
    {ID: id, Generation: crypto.randomUUID(), Label: 'Demo', Pending: false, PasswordAvailable: true, Expires: '2090-01-01T00:00:00Z'},
  ]).mockReturnValueOnce(pending)
  try {
    render(<OverseasLinks api={{overseas}} event={id} version={id}/>)
    fireEvent.click(screen.getByText('海外連結'))
    fireEvent.click(await screen.findByText(action))
    visibility.mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    expect(overseas.mock.calls[1][1].aborted).toBe(true)
    visibility.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    await act(async () => resolve({Password: 'hidden-fixture-password'}))
    expect(screen.queryByDisplayValue('hidden-fixture-password')).toBeNull()
    expect(copy).not.toHaveBeenCalled()
  } finally {
    copy.mockRestore()
    visibility.mockRestore()
  }
})

it('toggles password visibility for new links without submitting or retaining visibility on reopening', async () => {
  const user = userEvent.setup()
  const overseas = vi.fn().mockResolvedValue([])
  render(<OverseasLinks api={{overseas}} event={id} version={id}/>)
  await user.click(screen.getByText('海外連結'))
  await user.click(await screen.findByText('建立連結'))
  const password = screen.getByLabelText('密碼')
  expect(password).toHaveAttribute('type', 'password')
  await user.type(password, 'fixture-password-123')
  await user.click(screen.getByRole('button', {name: '顯示密碼'}))
  expect(password).toHaveAttribute('type', 'text')
  expect(password).toHaveValue('fixture-password-123')
  await user.click(screen.getByRole('button', {name: '隱藏密碼'}))
  expect(password).toHaveAttribute('type', 'password')
  expect(password).toHaveValue('fixture-password-123')
  await user.click(screen.getByRole('button', {name: '顯示密碼'}))
  await user.click(screen.getByText('取消'))
  await user.click(screen.getByText('建立連結'))
  expect(screen.getByLabelText('密碼')).toHaveAttribute('type', 'password')
  expect(screen.getByLabelText('密碼')).toHaveValue('')
  expect(overseas).toHaveBeenCalledOnce()
})

it('filters mixed group states, handles empty search matches, and toggles empty participant rosters', async () => {
  const user = userEvent.setup()
  const activeId = crypto.randomUUID()
  const pausedId = crypto.randomUUID()
  const overseas = vi
    .fn()
    .mockResolvedValueOnce([
      {ID: activeId, Generation: crypto.randomUUID(), Label: 'Vancouver', Pending: false, Paused: false, Expires: '2090-01-01T00:00:00Z'},
      {ID: pausedId, Generation: crypto.randomUUID(), Label: 'Tokyo', Pending: false, Paused: true, Expires: '2090-01-01T00:00:00Z'},
    ])
    .mockResolvedValueOnce([])
  render(<OverseasLinks api={{overseas}} event={id} version={id} />)
  await user.click(screen.getByText('海外連結'))
  expect(await screen.findByText('Vancouver')).toBeVisible()
  expect(screen.getByText('Tokyo')).toBeVisible()

  await user.click(screen.getByRole('button', {name: /已停用/}))
  expect(screen.queryByText('Vancouver')).toBeNull()
  expect(screen.getByText('Tokyo')).toBeVisible()

  const searchbox = screen.getByRole('searchbox', {name: '搜尋團體'})
  await user.type(searchbox, 'Sydney')
  expect(screen.getByText('沒有符合條件的海外團體')).toBeVisible()
  await user.click(screen.getByRole('button', {name: '清除篩選'}))
  expect(screen.getByText('Vancouver')).toBeVisible()
  expect(screen.getByText('Tokyo')).toBeVisible()

  const viewButtons = screen.getAllByRole('button', {name: '查看團員'})
  await user.click(viewButtons[0]!)
  expect(await screen.findByText('目前尚無團員報名。')).toBeVisible()
  const collapseBtn = screen.getByRole('button', {name: '收合團員'})
  expect(collapseBtn).toHaveAttribute('aria-expanded', 'true')
  await user.click(collapseBtn)
  expect(screen.queryByText('目前尚無團員報名。')).toBeNull()
  expect(overseas).toHaveBeenCalledTimes(2)
})

it('generates a compliant secure password and masks it automatically when hidden', async () => {
  const user = userEvent.setup()
  const visibility = vi.spyOn(document, 'hidden', 'get')
  visibility.mockReturnValue(false)
  const overseas = vi.fn().mockResolvedValue([])
  try {
    render(<OverseasLinks api={{overseas}} event={id} version={id} />)
    await user.click(screen.getByText('海外連結'))
    expect(await screen.findByText('尚未建立海外團體連結')).toBeVisible()
    await user.click(screen.getByRole('button', {name: '建立連結'}))
    const password = screen.getByLabelText('密碼') as HTMLInputElement
    await user.click(screen.getByRole('button', {name: '產生安全密碼'}))
    expect(password).toHaveAttribute('type', 'text')
    expect(password.value).toMatch(/^[!-~]{12,72}$/)
    expect(password.value).not.toContain(' ')

    visibility.mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    expect(password).toHaveAttribute('type', 'password')
  } finally {
    visibility.mockRestore()
  }
})
