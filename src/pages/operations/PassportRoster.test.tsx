import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {expect, it, vi} from 'vitest'
import {PassportRoster} from './PassportRoster'

const event = crypto.randomUUID(),
  version = crypto.randomUUID(),
  assignment = crypto.randomUUID()
const person = (Name: string, Status: string) => ({
  Name,
  Status,
  Entry: crypto.randomUUID(),
  Subject: crypto.randomUUID(),
  Revision: crypto.randomUUID(),
  Code: Name + '-01',
  PassportMode: 'event',
  PassportUntil: '2090-03-01T16:00:00Z',
  GroupLabel: '',
  Extended: false,
  CanRead: true,
  CanExtend: true,
})
const ready = {...person('Demo', 'provided'), PassportMode: 'booking'}
const missing = {...person('River', 'missing'), GroupLabel: 'Overseas team'}
const overdue = {...person('Oak', 'overdue'), PassportUntil: '2020-03-01T16:00:00Z'}
const unavailable = person('Sky', 'unverified')
const doc = {
  Family: 'DEMO',
  Given: 'TEST',
  Nationality: 'TWN',
  IssuingCountry: 'TWN',
  Number: 'TEST0001',
  Expiry: '2099-03-15',
}
function mount(rows = [ready, missing, overdue, unavailable], assigned = true) {
  const overseas = vi.fn().mockResolvedValueOnce(rows)
  render(
    <PassportRoster
      api={{overseas}}
      event={event}
      version={version}
      assignment={assigned ? assignment : undefined}
      endsAt="2090-04-10T16:00:00Z"
      busy={vi.fn()}
    />,
  )
  return overseas
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', {name}))
it('filters the full roster and separates unknown documents from outstanding ones', async () => {
  const call = mount()
  await screen.findByText('Demo')
  expect(call.mock.calls[0][0]).toEqual({
    Event: event,
    Version: version,
    Assignment: assignment,
    Action: 'passportList',
  })
  click(/已逾期 1/)
  expect(screen.getByText('Oak')).toBeVisible()
  expect(screen.queryByText('Sky')).toBeNull()
  click(/待補件 1/)
  expect(screen.getByText('River')).toBeVisible()
  click(/無法核對 1/)
  expect(screen.getByText('Sky')).toBeVisible()
  expect(screen.queryByText('查看護照')).toBeNull()
  expect(screen.queryByText('展延護照期限')).toBeNull()
  click(/全部 4/)
  fireEvent.change(screen.getByRole('searchbox'), {target: {value: 'team'}})
  expect(screen.getByText('River')).toBeVisible()
  expect(screen.queryByText('Demo')).toBeNull()
  expect(call).toHaveBeenCalledTimes(1)
})
it('fetches only the selected passport and hides the document after one minute', async () => {
  const call = mount()
  await screen.findByText('Demo')
  call.mockResolvedValueOnce(doc)
  vi.useFakeTimers()
  try {
    await act(async () => click('查看護照'))
    expect(call.mock.calls[1][0]).toEqual({
      Action: 'passportRead',
      Event: event,
      Version: version,
      Assignment: assignment,
      Entry: ready.Entry,
      Subject: ready.Subject,
      Expected: ready.Revision,
    })
    expect(screen.getByText(doc.Number)).toBeVisible()
    act(() => vi.advanceTimersByTime(60000))
    expect(screen.queryByText(doc.Number)).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})
it('extends just one deadline, refreshes the revision and restores without a ticket action', async () => {
  const call = mount([missing], false)
  const extended = {
    ...missing,
    Extended: true,
    Revision: crypto.randomUUID(),
    PassportUntil: '2090-03-10T16:00:00Z',
  }
  call
    .mockResolvedValueOnce({saved: true})
    .mockResolvedValueOnce([extended])
    .mockResolvedValueOnce({saved: true})
    .mockResolvedValueOnce([missing])
  fireEvent.click(await screen.findByText('展延護照期限'))
  const field = screen.getByLabelText('展延至（台灣時間）')
  for (const value of ['2090-03-01T00:00', '2090-04-12T00:00']) {
    fireEvent.change(field, {target: {value}})
    expect(screen.getByText('確認展延')).toBeDisabled()
  }
  fireEvent.change(field, {target: {value: '2090-03-11T00:00'}})
  click('確認展延')
  fireEvent.click(await screen.findByText('恢復場次期限'))
  const scope = {Event: event, Version: version, Entry: missing.Entry, Subject: missing.Subject}
  expect(call.mock.calls[1][0]).toEqual({
    ...scope,
    Action: 'passportExtend',
    Expected: missing.Revision,
    Expires: '2090-03-10T16:00:00.000Z',
  })
  click('確認恢復')
  await waitFor(() => expect(call).toHaveBeenCalledTimes(5))
  expect(call.mock.calls[3][0]).toEqual({...scope, Action: 'passportRestore', Expected: extended.Revision})
  expect(screen.queryByText('恢復場次期限')).toBeNull()
})
it('clears the roster on denial and does not retry', async () => {
  const call = mount([ready])
  call.mockRejectedValueOnce(Error())
  fireEvent.click(await screen.findByText('查看護照'))
  await screen.findByText('無法讀取護照資料，請重新載入清單。')
  expect(screen.queryByText('Demo')).toBeNull()
  expect(call).toHaveBeenCalledTimes(2)
})
it('distinguishes a confirmed save followed by a failed read', async () => {
  const call = mount([{...overdue, Extended: true}])
  call.mockResolvedValueOnce({saved: true}).mockRejectedValueOnce(Error())
  fireEvent.click(await screen.findByText('恢復場次期限'))
  click('確認恢復')
  await screen.findByText('已儲存，請重新載入清單。')
  expect(call.mock.calls.map(([q]) => q.Action)).toEqual(['passportList', 'passportRestore', 'passportList'])
  expect(screen.queryByText('Oak')).toBeNull()
})
it('moves a missing passport to overdue at its own deadline without another document request', async () => {
  vi.useFakeTimers()
  try {
    const at = Date.now() + 3000
    const call = mount([{...missing, PassportUntil: new Date(at).toISOString()}, ready])
    await act(async () => { await vi.advanceTimersByTimeAsync(2999) })
    click(/待補件 1/)
    expect(screen.getByText('River')).toBeVisible()
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(screen.queryByText('River')).toBeNull()
    click(/已逾期 1/)
    expect(screen.getByText('River')).toBeVisible()
    click('展延護照期限')
    expect(screen.getByLabelText('展延至（台灣時間）')).toBeVisible()
    expect(call).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})
