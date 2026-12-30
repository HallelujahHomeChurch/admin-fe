import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {expect, it, vi} from 'vitest'
import {AnnualOffice} from './AnnualOffice'
import {validExtras, type OfficeTable} from './office-rows'
import userEvent from '@testing-library/user-event'

const event = crypto.randomUUID(),
  version = crypto.randomUUID(),
  assignment = crypto.randomUUID()
const person = (Name: string, Status: string) => ({
  Name,
  Group: crypto.randomUUID() as string,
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
  PassportName: 'DEMO TEST',
  Nationality: 'TWN',
  IssuingCountry: 'TWN',
  Number: 'TEST0001',
  Expiry: '2099-03-15',
}
const zero = '00000000-0000-0000-0000-000000000000'
const member = {...ready, Group: zero}
function mount(rows: unknown[] = [ready, missing, overdue, unavailable], assigned = true, table: OfficeTable = empty()) {
  const overseas = vi.fn().mockResolvedValueOnce(rows)
  render(
    <AnnualOffice
      table={table}
      passports={{canViewOverseas:true,
        api: {overseas},
        event,
        version,
        assignment: assigned ? assignment : undefined,
        endsAt: '2090-04-10T16:00:00Z',
      }}
      documents
      globalAdmin={!assigned}
      verify={(apply) => apply()}
      original={vi.fn()}
      resolve={vi.fn()}
      hide={vi.fn()}
      reviewRooms={vi.fn()}
    />,
  )
  return overseas
}
function empty(): OfficeTable {
  return {
    view: 'roster',
    headers: Array.from({length: 14}, (_, i) => String(i)),
    rows: [],
    until: '2090-04-10T16:00:00Z',
    eventId: event,
    eventVersion: version,
  } as OfficeTable
}
async function filter(label: string) {
  await userEvent.click(screen.getByRole('button', {name: '篩選與排序'}))
  await userEvent.click(screen.getByRole('button', {name: /篩選報名與待辦/}))
  await userEvent.click(await screen.findByRole('option', {name: new RegExp(label + ' ·')}))
  await userEvent.click(screen.getByRole('button', {name: '收合篩選'}))
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', {name}))
it('filters the full roster and separates unknown documents from outstanding ones', async () => {
  const call = mount([ready, {...missing, Missing:['passportPhoto','shortValidity']}, overdue, unavailable,
    {...person('Photo', 'missing'), Missing:['passportPhoto']}])
  await screen.findByText('Demo')
  expect(call.mock.calls[0][0]).toEqual({
    Event: event,
    Version: version,
    Assignment: assignment,
    Action: 'passportList',
  })
  await filter('已逾期')
  expect(screen.getByText('Oak')).toBeVisible()
  expect(screen.queryByText('Sky')).toBeNull()
  await filter('待補件')
  expect(screen.getByText('River')).toBeVisible()
  expect(screen.queryByText('Photo')).toBeNull()
  await filter('待補照片')
  expect(screen.getByText('Photo')).toBeVisible()
  expect(screen.queryByText('River')).toBeNull()
  await filter('無法核對')
  expect(screen.getByText('Sky')).toBeVisible()
  click(/Sky-01/)
  expect(screen.queryByText('查看護照')).toBeNull()
  expect(screen.queryByText('展延護照期限')).toBeNull()
  click('關閉')
  await filter('全部')
  fireEvent.change(screen.getByRole('searchbox'), {target: {value: 'team'}})
  expect(screen.getByText('River')).toBeVisible()
  expect(screen.queryByText('Demo')).toBeNull()
  expect(call).toHaveBeenCalledTimes(1)
})
it('fetches only the selected passport and hides the document after one minute', async () => {
  const call = mount()
  await screen.findByText('Demo')
  click(/Demo-01/)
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
    expect(screen.getByText(doc.PassportName)).toBeVisible()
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
  fireEvent.click(await screen.findByText('River-01'))
  fireEvent.click(await screen.findByText('展延護照期限'))
  expect(screen.getByText(/團體連結效期.*重新啟用或延長效期/)).toBeVisible()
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

it('uses the existing passport extension for an issued participant who only lacks a photo', async () => {
  const issued = {...member, Status: 'missing', Missing: ['passportPhoto'], PhotoOnly: true, CareReview: true}
  const data = empty()
  data.rows = [[issued.Code, 'Member', '已核准', '自行安排', '已出票', ...Array(9).fill('-')]]
  data.participantRefs = {[issued.Code]: {entryId: issued.Entry, subjectId: issued.Subject}}
  const call = mount([issued], false, data)
  call.mockResolvedValueOnce({saved: true}).mockResolvedValueOnce([{...issued, Extended: true, Revision: crypto.randomUUID(), PassportUntil: '2090-03-10T16:00:00Z'}])
  await waitFor(() => expect(call).toHaveBeenCalledTimes(1))
  click(/Member/)
  expect(screen.getByText('已出票，待補交原護照照片。護照文字與票務資料仍鎖定。')).toBeVisible()
  expect(screen.getByText('更正生日後，請核對原照顧安排。')).toBeVisible()
  click('展延護照期限')
  fireEvent.change(screen.getByLabelText('展延至（台灣時間）'), {target: {value: '2090-03-11T00:00'}})
  click('確認展延')
  await waitFor(() => expect(call).toHaveBeenCalledTimes(3))
  expect(call.mock.calls[1][0]).toEqual({
    Action: 'passportExtend', Event: event, Version: version, Entry: issued.Entry, Subject: issued.Subject,
    Expected: issued.Revision, Expires: '2090-03-10T16:00:00.000Z',
  })
})
it('clears the roster on denial and does not retry', async () => {
  const call = mount([ready])
  call.mockRejectedValueOnce(Error())
  fireEvent.click(await screen.findByText('Demo-01'))
  fireEvent.click(await screen.findByText('查看護照'))
  await screen.findByText('無法讀取護照資料，請重新載入清單。')
  expect(screen.queryByText('Demo')).toBeNull()
  expect(call).toHaveBeenCalledTimes(2)
})
it('distinguishes a confirmed save followed by a failed read', async () => {
  const call = mount([{...overdue, Extended: true}])
  call.mockResolvedValueOnce({saved: true}).mockRejectedValueOnce(Error())
  fireEvent.click(await screen.findByText('Oak-01'))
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
    const call = mount([{...missing, Missing:['passportPhoto'], PassportUntil: new Date(at).toISOString()}, ready])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2999)
    })
    expect(screen.getByText('待補照片')).toBeVisible()
    expect(screen.getByText('River')).toBeVisible()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(screen.getByText('已逾期')).toBeVisible()
    click(/River-01/)
    expect(screen.getByText('River')).toBeVisible()
    click('展延護照期限')
    expect(screen.getByLabelText('展延至（台灣時間）')).toBeVisible()
    expect(call).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it('binds member actions to both ids despite colliding display codes', async () => {
  const data = empty()
  data.rows = [[member.Code, 'Member', '已核准', '自行安排', '不適用', ...Array(9).fill('-')]]
  data.participantRefs = {[member.Code]: {entryId: member.Entry, subjectId: member.Subject}}
  expect(validExtras(data)).toBe(true)
  expect(
    validExtras({...data, participantRefs: {[member.Code]: {entryId: member.Entry, subjectId: zero}}}),
  ).toBe(false)
  const other = {...member, Subject: crypto.randomUUID(), Status: 'missing'}
  const visitor = {...ready, Entry: crypto.randomUUID(), Name: 'Visitor'}
  const call = mount([other, member, visitor], false, data)
  await screen.findByText('Visitor')
  click(/Member/)
  call.mockResolvedValueOnce({...doc, PassportName: undefined, Family: 'DEMO', Given: 'TEST'})
  click('查看護照')
  expect(await screen.findByText('DEMO')).toBeVisible()
  expect(screen.getByText('TEST')).toBeVisible()
  expect(call.mock.calls[1][0]).toMatchObject({Entry: member.Entry, Subject: member.Subject})
  click('展延護照期限')
  expect(screen.queryByText(/團體連結效期/)).toBeNull()
  click('關閉')
  click(/Visitor/)
  expect(screen.queryByText('DEMO')).toBeNull()
  expect(screen.queryByText('TEST')).toBeNull()
  expect(screen.queryByText('機票安排')).toBeNull()
  expect(screen.queryByText('同工備註')).toBeNull()
})

it('authorizes an exact completed passport correction and reloads the current document', async () => {
  const PassportVersion=crypto.randomUUID()
  const current={...ready, PassportVersion, CanCorrectPassport:true, CanKeepPhoto:true, TicketProgress:'purchased'}
  const updated={...current, PassportVersion:crypto.randomUUID()}
  const document={Family:'DEMO', Given:'TEST', PassportAlias:'ALIAS BEFORE', Nationality:'TW', IssuingCountry:'TW', Number:'TEST0001', Expiry:'2099-03-15'}
  const call=mount([current])
  call.mockResolvedValueOnce(document).mockResolvedValueOnce({saved:true}).mockResolvedValueOnce([updated])
  await screen.findByText('Demo-01')
  click(/Demo-01/)
  click('查看護照')
  await screen.findByText('更正護照')
  expect(screen.getByText('ALIAS BEFORE')).toBeVisible()
  click('更正護照')
  expect(screen.getByText('請填寫更正原因。')).toBeVisible()
  expect(screen.getByRole('button',{name:'確認更正護照'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('護照英文名'),{target:{value:'CORRECTED'}})
  fireEvent.change(screen.getByLabelText('護照外文別名（選填）'),{target:{value:'ALIAS AFTER'}})
  fireEvent.change(screen.getByLabelText('更正原因'),{target:{value:'已核對證件'}})
  fireEvent.click(screen.getByLabelText('我已核對原護照照片，與更正後資料相符。'))
  click('確認更正護照')
  await waitFor(()=>expect(call).toHaveBeenCalledTimes(4))
  expect(call.mock.calls[2][0]).toEqual({Action:'passportCorrect',Event:event,Version:version,Assignment:assignment,
    Entry:current.Entry,Subject:current.Subject,Expected:current.Revision,PassportVersion,Operation:expect.any(String),
    Reason:'已核對證件',KeepPhoto:true,Passport:{...document,Given:'CORRECTED',PassportAlias:'ALIAS AFTER',NameBlank:undefined}})
  expect(screen.queryByText('CORRECTED')).toBeNull()
  expect(await screen.findByText('已更新護照資料。')).toBeVisible()
  call.mockResolvedValueOnce({...document,Given:'CORRECTED',PassportAlias:'ALIAS AFTER'})
  click('查看護照')
  expect(await screen.findByText('CORRECTED')).toBeVisible()
  expect(screen.getByText('ALIAS AFTER')).toBeVisible()
})

it('requires a replacement photo when the current locked passport has no matching attachment', async () => {
  const current={...ready, PassportVersion:crypto.randomUUID(), Status:'missing', Missing:['passportPhoto'],
    CanCorrectPassport:true, CanKeepPhoto:false, TicketProgress:'purchased'}
  const document={Family:'DEMO', Given:'TEST', Nationality:'TW', IssuingCountry:'TW', Number:'TEST0001', Expiry:'2099-03-15'}
  const call=mount([current])
  call.mockResolvedValueOnce(document).mockResolvedValueOnce({saved:true}).mockResolvedValueOnce([current])
  vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue({width:1000,height:600,close:vi.fn()}))
  const ctx=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({fillRect:vi.fn(),drawImage:vi.fn()} as never)
  const image=vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue('data:image/jpeg;base64,/9j/2Q==')
  try {
    await screen.findByText('Demo-01')
    click(/Demo-01/); click('查看護照'); await screen.findByText('更正護照'); click('更正護照')
    expect(screen.queryByLabelText('我已核對原護照照片，與更正後資料相符。')).toBeNull()
    fireEvent.change(screen.getByLabelText('護照英文名'),{target:{value:'NEW'}})
    fireEvent.change(screen.getByLabelText('更正原因'),{target:{value:'證件核對'}})
    expect(screen.getByRole('button',{name:'確認更正護照'})).toBeDisabled()
    const input=screen.getByRole('dialog').querySelector('input[type=file]')!
    fireEvent.change(input,{target:{files:[new File([Uint8Array.of(255,216,255,217)],'synthetic.jpg',{type:'image/jpeg'})]}})
    await screen.findByText('照片已選好'); click('確認更正護照')
    await waitFor(()=>expect(call).toHaveBeenCalledTimes(4))
    expect(call.mock.calls[2][0]).toMatchObject({Action:'passportCorrect', PassportVersion:current.PassportVersion,ImageBase64:'_9j_2Q'})
    expect(call.mock.calls[2][0]).not.toHaveProperty('KeepPhoto')
  } finally {ctx.mockRestore(); image.mockRestore(); vi.unstubAllGlobals()}
})

it.each(['passportCreate', 'passportAddPhoto'])('saves %s with an automatic reason and refreshes the roster', async action => {
  const create = action === 'passportCreate'
  const current = {...member, Status:'missing', TicketProgress:'purchased', CanRead:!create,
    Missing:create ? ['passportName','passportPhoto'] : ['passportPhoto'], PassportVersion:create ? zero : crypto.randomUUID(),
    CanCreatePassport:create, CanCorrectPassport:!create, CanAddPassportPhoto:!create}
  const data = empty()
  data.rows = [[member.Code, 'Member', '已核准', '自行安排', '不適用', ...Array(9).fill('-')]]
  data.participantRefs = {[member.Code]: {entryId: member.Entry, subjectId: member.Subject}}
  const call = mount([current, {...ready, Entry:crypto.randomUUID(), Name:'Visitor'}], true, data)
  if (!create) call.mockResolvedValueOnce({...doc, Family:'DEMO', Given:'TEST'})
  call.mockResolvedValueOnce({saved:true}).mockResolvedValueOnce([member])
  vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue({width:1000,height:600,close:vi.fn()}))
  const ctx = vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({fillRect:vi.fn(),drawImage:vi.fn()} as never)
  const image = vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue('data:image/jpeg;base64,/9j/2Q==')
  try {
    await screen.findByText('Visitor')
    click(/Member/)
    if (create) {
      expect(screen.queryByText('查看護照')).toBeNull()
      click('新增護照資料')
      for (const [name,value] of [['護照英文姓','DEMO'],['護照英文名','TEST'],['護照號碼','TEST0001'],['護照效期','2099-03-15']]) {
        fireEvent.change(screen.getByLabelText(name),{target:{value}})
      }
      for (const name of [/^國籍/,/^核發國/]) fireEvent.change(screen.getByLabelText(name),{target:{value:'TW'}})
    } else {
      click('查看護照')
      await screen.findByText('補上護照照片')
      click('補上護照照片')
      expect(screen.queryByLabelText('護照英文名')).toBeNull()
    }
    expect(screen.queryByLabelText('更正原因')).toBeNull()
    const confirm = create ? '確認新增護照' : '確認補上照片'
    expect(screen.getByRole('button',{name:confirm})).toBeDisabled()
    const input = screen.getByRole('dialog').querySelector('input[type=file]')!
    fireEvent.change(input,{target:{files:[new File([Uint8Array.of(255,216,255,217)],'synthetic.jpg',{type:'image/jpeg'})]}})
    await screen.findByText('照片已選好')
    click(confirm)
    await screen.findByText('已更新護照資料。')
    const sent = call.mock.calls[create ? 1 : 2][0]
    expect(sent).toMatchObject({Action:action, Expected:current.Revision, Assignment:assignment, ImageBase64:'_9j_2Q'})
    expect(sent).not.toHaveProperty('Reason')
    expect(sent).not.toHaveProperty(create ? 'PassportVersion' : 'Passport')
    if (create) expect(sent.Passport.Number).toBe('TEST0001')
    else expect(sent.PassportVersion).toBe(current.PassportVersion)
  } finally {ctx.mockRestore(); image.mockRestore(); vi.unstubAllGlobals()}
})

it.each([
  {TicketProgress:'purchased'},
  {TicketProgress:'booking', CanCreatePassport:true},
  {TicketProgress:'purchased', CanCreatePassport:true, Status:'unverified'},
])('does not infer first submission access from a missing document %o', async overrides => {
  mount([{...ready, Status:'missing', CanRead:false, Missing:['passportName','passportPhoto'], ...overrides}])
  await screen.findByText('Demo-01')
  click(/Demo-01/)
  expect(screen.queryByText('新增護照資料')).toBeNull()
})
