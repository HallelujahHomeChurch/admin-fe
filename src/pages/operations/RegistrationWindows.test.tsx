import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { RegistrationsPage } from './RegistrationsPage'
import annual from './annual.json'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
const event = {
  eventId: crypto.randomUUID(), eventVersion: crypto.randomUUID(), title: '測試場次',
  opensAt: '2026-12-21T04:00:00Z', closesAt: '2026-12-31T16:00:00Z', endsAt: '2027-04-08T16:00:00Z',
  phase: 'scheduled', paused: false, trialVersion:crypto.randomUUID(), controlVersion:crypto.randomUUID(), officeTables: true, liveCount: 1, trialCount: 1,
}
const users = ['one', 'two'].map(id => ({ id: crypto.randomUUID(), nickname: '同名', email: id + '@example.org' }))
const row = { entryId: crypto.randomUUID(), entryVersion: crypto.randomUUID(), submittedAt: event.opensAt,
  state: 'pending', name: '合成資料', answers: [{ label: '問題', value: '回答' }] }
async function setup(scopes: string[] = [], assigned = false) {
  const profile = { id: 'a', permissions: [...(assigned ? ['operations:registrations:assigned'] : ['operations:registrations:manage','memberships:read']), ...scopes.map(s => 'operations:registrations:' + s)] }
  const windows = {
    pause: vi.fn().mockResolvedValue({eventId:event.eventId,paused:true}), challenge: vi.fn().mockResolvedValue(crypto.randomUUID()), officeView: vi.fn(), officeDownload: vi.fn(), officeCheck: vi.fn(),
    query: vi.fn().mockResolvedValue({ rows: [event], window: { ...event, draft: annual, testerIds: [], managerIds: [] } }),
    preview: vi.fn(async input => ({ window: input, phase: 'scheduled', liveCount: 0, trialCount: 0 })),
    save: vi.fn(async input => ({ ...input, eventVersion: crypto.randomUUID() })),
    desk: vi.fn(async ({ mode }) => ({ rows: [{ ...row, mode }], total: 1 })),
    decide: vi.fn(async ({ mode, decision }) => ({ ...row, mode, state: decision === 'approve' ? 'confirmed' : 'rejected' })),
    reset: vi.fn().mockResolvedValue({ removed: 1 }),
  }
  const registrations = { queryRegistrationEvents: vi.fn().mockResolvedValue({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: 0 }),
    manageRegistrationProgram: vi.fn().mockResolvedValue({ eventVersion: event.eventVersion, revision: crypto.randomUUID(), draft: annual }) }
  vi.mocked(useAuth).mockReturnValue({ profile, status: 'authenticated', authorizationStatus: 'available',
    api: { registrationOffice:{challenge:windows.challenge}, listMembershipDirectoryUsers: vi.fn().mockResolvedValue({ users, total: 2 }) },
    operationsApi: { registrations, windows }, refreshProfile: vi.fn().mockResolvedValue(profile),
  } as unknown as ReturnType<typeof useAuth>)
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <RegistrationsPage /> }])} />)
  if (!assigned) await click('報名排程與名單')
  return windows
}
async function click(name: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

it('requires explicit selection and uses the same Taipei schedule and four annual questions for preview and save', async () => {
  const api = await setup()
  await click('建立排程')
  expect(screen.getByLabelText('開放時間')).toHaveValue('2026-12-20T12:00')
  expect(screen.getByLabelText('截止時間')).toHaveValue('2027-01-01T00:00')
  for (const title of ['試報會員', '單場管理員']) {
    fireEvent.change(screen.getByLabelText('搜尋' + title), { target: { value: '同名' } })
    await screen.findByText('同名 · one@example.org')
    await click('加入' + title + ' two@example.org')
  }
  await click('預覽排程')
  expect(await screen.findByText(/最後可報名時間/)).toHaveTextContent(/2026.*12.*31.*23:59:59/)
  expect(api.save).not.toHaveBeenCalled()
  await click('確認套用排程')
  expect(api.save.mock.calls[0][0]).toEqual(api.preview.mock.calls[0][0])
  const saved = api.save.mock.calls[0][0]
  expect(Date.parse(saved.opensAt)).toBe(Date.parse('2026-12-20T04:00:00Z'))
  expect(Date.parse(saved.closesAt)).toBe(Date.parse('2026-12-31T16:00:00Z'))
  expect(Date.parse(saved.endsAt)).toBe(Date.parse('2027-04-08T16:00:00Z'))
  expect(saved.testerIds).toEqual([users[1].id])
  expect(saved.managerIds).toEqual([users[1].id])
  const questions = saved.draft.form.Pages.flatMap((page: typeof annual.form.Pages[number]) => page.Questions)
  expect(questions.filter((q: { Kind: string }) => q.Kind !== 'member')).toHaveLength(4)
  expect(questions).toContainEqual(expect.objectContaining({ Label: '是否第一次參加宣教年會？' }))
  expect(saved.draft.settings.Exports[0].Questions).toEqual(questions.map((q: { ID: string }) => q.ID))
  expect(questions.filter((q: { Kind: string }) => q.Kind === 'member').map((q: { Field: string }) => q.Field)).toEqual(['name', 'phone'])
  const ticket = questions[3]
  expect(ticket.Options[1].Label).toContain('自行購票')
  expect(questions.slice(4)).toHaveLength(2)
  for (const check of questions.slice(4)) {
    expect(check.When).toEqual([{ Parent: ticket.ID, Option: ticket.Options[0].ID }])
  }
  expect(await screen.findByText(/已套用/)).toBeVisible()
})
it('preserves the immutable event and requires a fresh preview after pausing', async () => {
  const api = await setup()
  const link = await screen.findByRole('link', {name:'單場同工入口'})
  expect(link).toHaveAttribute('href', expect.stringContaining('/registrations#desk-' + event.eventId))
  expect(link).toHaveAttribute('rel','noreferrer')
  await click('更改排程與人員')
  expect(await screen.findByLabelText('活動結束時間')).toBeDisabled()
  await click('預覽排程')
  await click('返回修改')
  fireEvent.click(screen.getByLabelText('暫停收件'))
  expect(screen.queryByText('確認套用排程')).toBeNull()
  await click('預覽排程')
  await click('確認套用排程')
  expect(api.save.mock.calls[0][0]).toMatchObject({ eventVersion: event.eventVersion, paused: true })
})
it('imports a draft by selecting an event and clears unrelated dates', async () => {
  await setup()
  await click('建立排程')
  await click(/^匯入 /)
  expect(await screen.findByLabelText('開放時間')).toHaveValue('')
  expect(screen.getByText('預覽排程')).toBeDisabled()
})
it.each(['approve', 'reject'])('confirms scoped decision %s, keeping reset trial-only', async decision => {
  const api = await setup()
  await click(/管理名單/)
  await screen.findByText('核准')
  expect(screen.queryByText('重置試報')).toBeNull()
  const choice = decision === 'approve' ? '核准' : '拒絕'
  await click(choice)
  expect(api.decide).not.toHaveBeenCalled()
  await click('確認' + choice)
  expect(api.decide).toHaveBeenCalledWith({ eventId: event.eventId, entryId: row.entryId,
    entryVersion: row.entryVersion, mode: 'live', decision }, expect.any(AbortSignal))
  await click('試報名單')
  await click('重置試報')
  expect(screen.getByText('重置「測試場次」的全部試報（目前 1 筆）？')).toBeInTheDocument()
  expect(api.reset).not.toHaveBeenCalled()
  await click('確認重置試報')
  await waitFor(() => expect(api.reset).toHaveBeenCalledWith({ eventId: event.eventId, eventVersion: event.trialVersion }, expect.any(AbortSignal)))
})

it('blocks a mismatched preview and never resubmits an uncertain save', async () => {
  const api = await setup()
  api.preview.mockImplementationOnce(async input => ({ window: { ...input, managerIds: [users[0].id] },
    phase: 'scheduled', liveCount: 0, trialCount: 0 }))
  await click('建立排程')
  await click('預覽排程')
  expect(await screen.findByText(/無法預覽/)).toBeVisible()
  expect(screen.queryByText('確認套用排程')).toBeNull()
  api.save.mockRejectedValueOnce(Error())
  await click('預覽排程')
  await click('確認套用排程')
  expect(await screen.findByText(/無法確認套用結果/)).toBeVisible()
  expect(screen.queryByText('確認套用排程')).toBeNull()
  expect(api.save).toHaveBeenCalledTimes(1)
})
it('does not disclose rows received in the wrong mode', async () => {
  const api = await setup()
  api.desk.mockResolvedValueOnce({ rows: [{ ...row, mode: 'trial' }], total: 1 })
  await click(/管理名單/)
  expect(await screen.findByText(/無法核對名單/)).toBeVisible()
  expect(screen.queryByText(row.name)).toBeNull()
  expect(screen.queryByText('核准')).toBeNull()
})

it('keeps the annual passport step limited to the office choice with a deferred option',()=>{
  expect(annual.form.ID).toBe('3d487a41-0ad0-4264-84cc-634274037b16')
  const [passport, spelling] = annual.form.Pages[1].Questions
  const when = [{Parent:'0b362ae9-b152-4a93-ba38-569d04ce0dd6',Option:'b1d58d80-b1d7-4066-83e5-1f7d2d4d5500'}]
  expect(passport).toMatchObject({ID:'e86794ff-e38f-48db-8991-bfc3909b4ff7', When:when})
  expect(spelling).toMatchObject({When:when})
  expect(passport.Options).toContainEqual({ID:'fce53fa8-e222-4c59-801f-fca601f4aaa4',Label:expect.stringContaining('待補件')})
})

it('restricts proof-backed office tables to the live desk and clears them on trial switch', async () => {
  const api = await setup(['logistics', 'export'])
  await click(/管理名單/)
  await screen.findByText('正式報名表格')
  expect(screen.queryByText('代訂機票')).toBeNull()
  expect(screen.queryByText(/下載完整 Excel/)).toBeNull()
  expect(api.officeView).not.toHaveBeenCalled()
  const proofId = crypto.randomUUID()
  api.challenge.mockResolvedValueOnce(proofId)
  const input = screen.getByLabelText('一次性驗證碼')
  fireEvent.change(input, {target: {value: "012345"}})
  api.officeView.mockResolvedValueOnce({...event, view: 'missing', until: new Date(Date.now()+60000).toISOString(),
    headers: ['編號','姓名','電話','Email','缺件','補件','核對'], rows: [['1','合成甲','-','-','效期','待補件','未核對']]})
  await click('待補件')
  expect(await screen.findByText('合成甲')).toBeVisible()
  expect(input).toHaveValue('')
  expect(api.challenge).toHaveBeenCalledWith({eventId:event.eventId,eventVersion:event.eventVersion,code:'012345',action:'missing'},expect.any(AbortSignal))
  expect(api.officeView).toHaveBeenCalledWith({eventId:event.eventId, eventVersion:event.eventVersion, proofId, view:'missing'}, expect.any(AbortSignal))
  fireEvent.change(screen.getByLabelText('搜尋本表'), {target:{value:'合成乙'}})
  expect(screen.queryByText('合成甲')).toBeNull()
  await click('試報名單')
  await screen.findByText('試報共 1 筆')
  expect(screen.queryByText('正式報名表格')).toBeNull()
})

it('rejects a different event and requires additional export permission', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  fireEvent.change(await screen.findByLabelText('一次性驗證碼'), {target:{value:'012345'}})
  expect(screen.queryByText(/下載完整 Excel/)).toBeNull()
  api.officeView.mockResolvedValueOnce({...event, eventId:crypto.randomUUID(), view:'tickets', until:new Date(Date.now()+60000).toISOString(),
    headers:Array(13).fill('標題'), rows:[Array(13).fill('不應顯示')]})
  await click('代訂機票')
  expect(await screen.findByText(/無法確認資料或權限/)).toBeVisible()
  expect(screen.queryByText('不應顯示')).toBeNull()
})

it('paginates one authorized result locally, clears it on pagehide and drops late replies', async () => {
  const api = await setup(['logistics','documents','export'])
  await click(/管理名單/)
  const input = await screen.findByLabelText('一次性驗證碼')
  expect(screen.getByText(/下載完整 Excel/)).toBeVisible()
  const result = {...event, view:'roster', until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),
    rows:Array.from({length:21},(_,i)=>['合成人員'+(i+1),...Array(13).fill('-')])}
  api.officeView.mockResolvedValueOnce(result)
  fireEvent.change(input, {target:{value:'012345'}})
  await click('報名總表')
  await screen.findByText('合成人員1')
  expect(screen.queryByText('合成人員21')).toBeNull()
  await click(/下一頁/)
  expect(screen.getByText('合成人員21')).toBeVisible()
  await click(/欄位0/)
  expect(screen.getByText('合成人員1')).toBeVisible()
  await click(/欄位0/)
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('合成人員21')
  expect(api.officeView).toHaveBeenCalledTimes(1)
  await click('清除表格')
  expect(screen.queryByRole('table')).toBeNull()
  let finish!: (value: typeof result) => void
  api.officeView.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  fireEvent.change(input, {target:{value:'012345'}})
  await click('報名總表')
  await waitFor(() => expect(api.officeView).toHaveBeenCalledTimes(2))
  fireEvent(window, new Event('pagehide'))
  expect(api.officeView.mock.calls[1][1].aborted).toBe(true)
  finish(result)
  await waitFor(() => expect(screen.queryByRole('table')).toBeNull())
})

it('inspects and confirms only the selected revision with separate codes', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  const target = {entryId:crypto.randomUUID(), subjectId:crypto.randomUUID(), snapshotId:crypto.randomUUID()}
  const input = await screen.findByLabelText('一次性驗證碼')
  api.officeView.mockResolvedValueOnce({...event,view:'missing',until:new Date(Date.now()+60000).toISOString(),
    targets:{A:target},headers:['編號','姓名','電話','Email','缺件','補件','核對'],rows:[['A','合成甲','-','-','無','已補件','待同工核對']]})
  const inspectionId=crypto.randomUUID()
  api.challenge.mockResolvedValueOnce(crypto.randomUUID()).mockResolvedValueOnce(inspectionId).mockResolvedValueOnce(crypto.randomUUID())
  api.officeCheck.mockImplementation(async body=>({
    Event:event.eventId,Version:event.eventVersion,Entry:target.entryId,Subject:target.subjectId,Snapshot:target.snapshotId,
    Proof:body.proofId,Until:new Date(Date.now()+60000).toISOString(),Checked:body.action==='confirm',
    Document:body.action==='confirm'?null:{Name:'合成甲',Birthday:'1990-01-02',Gender:'female',Revision:target.snapshotId,
      Passport:{Family:'TEST',Given:'A',Number:'SYNTHETIC',Expiry:'2030-01-01',Nationality:'TW',IssuingCountry:'TW'}}
  }))
  fireEvent.change(input,{target:{value:'100001'}})
  await click('待補件')
  await click('核對護照')
  expect(screen.queryByText(/SYNTHETIC/)).toBeNull()
  fireEvent.change(input,{target:{value:'100002'}})
  await click('查驗本場護照')
  expect(await screen.findByText(/SYNTHETIC/)).toBeVisible()
  expect(screen.getByRole('button',{name:'確認核對無誤'})).toBeDisabled()
  fireEvent.change(input,{target:{value:'100003'}})
  await click('確認核對無誤')
  expect(await screen.findByText(/已核對這份護照/)).toBeVisible()
  expect(screen.queryByText(/SYNTHETIC/)).toBeNull()
  expect(api.officeCheck.mock.calls[1][0]).toMatchObject({...target,inspectionId,action:'confirm'})
  expect(JSON.stringify(api.officeCheck.mock.calls)).not.toContain('100003')
})

it('takes assigned staff straight to their only desk without querying the global list', async () => {
  const api = await setup([], true)
  await waitFor(() => expect(api.desk).toHaveBeenCalledTimes(1))
  expect(api.desk.mock.calls[0][0]).toMatchObject({eventId:event.eventId, mode:'live'})
  const operations = vi.mocked(useAuth)().operationsApi
  if (!('registrations' in operations)) throw Error('missing test API')
  expect(operations.registrations.queryRegistrationEvents).not.toHaveBeenCalled()
  for (const label of ['建立排程','更改排程與人員','返回活動總覽']) expect(screen.queryByText(label)).toBeNull()
})

it('requires confirmation and only submits the assigned intake control', async () => {
  const api = await setup([],true)
  await click('暫停收件')
  expect(api.pause).not.toHaveBeenCalled()
  await click('確認暫停收件')
  expect(api.pause).toHaveBeenCalledWith({eventId:event.eventId, controlVersion:event.controlVersion, paused:true},expect.any(AbortSignal))
  expect(api.save).not.toHaveBeenCalled()
  expect(await screen.findByText(/已暫停收件/)).toBeVisible()
})
