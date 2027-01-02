import userEvent from '@testing-library/user-event'
import { AdminHeaderContext } from '../../components/admin-header-context'
import { ticketColumns } from './passport-name'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { RegistrationWindows, type WindowProps } from './RegistrationWindows'
import { WindowMemory } from './window-draft'
import { RegistrationsPage } from './RegistrationsPage'
import type { RegistrationGuestType } from './registration-guest-policy'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import annual from './annual.json'
import { ProgramDetails } from './ProgramDesk'
import type { Draft } from './registration-program'
import { fixture } from './fees/fixture.test-data'
import {annualWorkbookCallbackPath,annualWorkbookOAuthMessage,annualWorkbookOAuthChannel} from '../../lib/annual-workbook-oauth-callback'
import type {WorkbookRequest} from './annual-workbook-api'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
const event = {
  eventId: crypto.randomUUID(), eventVersion: crypto.randomUUID(), title: '測試場次',
  opensAt: '2026-12-21T04:00:00Z', closesAt: '2026-12-31T16:00:00Z', endsAt: '2027-04-08T16:00:00Z',
  phase: 'scheduled', paused: false, trialVersion:crypto.randomUUID(), controlVersion:crypto.randomUUID(), officeTables: true, liveCount: 1, trialCount: 1,
}
const officeAuthority=crypto.randomUUID(), assignmentId=crypto.randomUUID()
const users = ['one', 'two'].map(id => ({ id: crypto.randomUUID(), nickname: '同名', email: id + '@example.org' }))
const row = { entryId: crypto.randomUUID(), entryVersion: crypto.randomUUID(), submittedAt: event.opensAt,
  state: 'pending', name: '合成資料', answers: [{ label: '問題', value: '回答' }] }
async function setup(scopes: string[] = [], assigned = false, summary:Omit<typeof event,'officeTables'> & {officeTables?:boolean;annual?:boolean;stayEnabled?:boolean;eventAdmin?:boolean;authorityId?:string;globalAdmin?:boolean;intakePaused?:boolean;stayLocked?:boolean;workingRosterEnabled?:boolean} = event, { supportsGuestPolicy = true, admin = false, workbook, leading }: { leading?: HTMLElement; supportsGuestPolicy?: boolean; admin?: boolean; workbook?: (body:WorkbookRequest,signal:AbortSignal)=>Promise<unknown> } = {}) {
  const annualDesk = assigned && summary.eventAdmin === true
  const profile = { id: 'a', annualDesk, roles: admin ? ['admin'] : [], permissions: annualDesk ? [] : [...(assigned ? ['operations:registrations:assigned'] : ['operations:registrations:manage','memberships:read']), ...scopes.map(s => 'operations:registrations:' + s)] }
  const windows = {
    guestPolicy: vi.fn(),
    pause: vi.fn().mockResolvedValue({eventId:event.eventId,paused:true}), challenge: vi.fn().mockResolvedValue(crypto.randomUUID()), officeView: vi.fn(), officeDownload: vi.fn(), officeCheck: vi.fn(),
    query: vi.fn().mockResolvedValue({ rows: [scopes.includes('logistics')?{...summary,authorityId:officeAuthority,...(assigned?{assignmentId,eventAdmin:true}:{})}:summary], window: { ...event, draft: annual, testerIds: [], managerIds: [] } }),
    preview: vi.fn(async input => ({ window: input, phase: 'scheduled', liveCount: 0, trialCount: 0 })),
    save: vi.fn(async input => ({ ...input, eventVersion: crypto.randomUUID() })),
    desk: vi.fn(async ({ mode }) => summary.workingRosterEnabled&&summary.liveCount===0?{rows:[],total:0}:({ rows: [{ ...row, mode }], total: 1 })),
    decide: vi.fn(async ({ mode, decision }) => ({ ...row, mode, state: decision === 'approve' ? 'confirmed' : 'rejected' })),
    reset: vi.fn().mockResolvedValue({ removed: 1 }),
  }
  const registrations = { queryRegistrationEvents: vi.fn().mockResolvedValue({ rows: [event], total: 1, intakeEnabled: false, maxRetentionDays: 0 }),
    manageRegistrationProgram: vi.fn().mockResolvedValue({ eventVersion: event.eventVersion, revision: crypto.randomUUID(), draft: annual }) }
  vi.mocked(useAuth).mockReturnValue({ profile, status: 'authenticated', authorizationStatus: 'available',
    api: { registrationOffice:{challenge:windows.challenge}, ...(workbook?{annualWorkbook:workbook}:{}), listMembershipDirectoryUsers: vi.fn().mockResolvedValue({ users, total: 2 }) },
    operationsApi: { registrations, windows: supportsGuestPolicy ? windows : {...windows, guestPolicy:undefined} },
    refreshProfile: vi.fn().mockResolvedValue(profile),
  } as unknown as ReturnType<typeof useAuth>)
  const router = <RouterProvider router={createMemoryRouter([{ path: '/', element: <RegistrationsPage /> }])} />
  render(leading ? <AdminHeaderContext.Provider value={{leading,center:null,search:null}}>{router}</AdminHeaderContext.Provider> : router)
  if (admin) await click('返回活動總覽')
  if (!assigned) await click('報名排程與名單')
  return windows
}
async function click(name: string | RegExp) {
  if (name === '更改排程與人員' || name === '另建新場次' || name === '場次綁定資訊') {
    const triggers = await screen.findAllByRole('button', { name: '更多' })
    fireEvent.click(triggers[0])
    fireEvent.click(await screen.findByRole('menuitem', { name }))
    return
  }
  fireEvent.click(await screen.findByRole('button', { name }))
}

it.each([false,true])('opens the annual workspace directly and preserves allowed exports, assigned=%s',async assigned=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:!assigned,workingRosterEnabled:true}
  const api=await setup(['logistics','documents','export'],assigned,summary)
  api.officeView.mockResolvedValue({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),rows:[['001-01','合成會員','已核准','自行安排','不適用',...Array(9).fill('-')]]})
  const nav=await screen.findByRole('navigation',{name:'報名作業'})
  expect(within(nav).getAllByRole('button').map(b=>b.textContent)).toEqual(['總覽','機票','住宿'])
  expect(nav.closest('.admin-page-header')).not.toBeNull()
  expect(screen.queryByText(/最後可報名時間/)).toBeNull()
  const rooms=within(nav).getByRole('button',{name:'住宿'})
  expect(rooms).toBeDisabled()
  const reads=api.officeView.mock.calls.length
  fireEvent.click(rooms)
  expect(within(nav).getByRole('button',{name:'總覽'})).toHaveAttribute('aria-current','page')
  expect(api.officeView).toHaveBeenCalledTimes(reads)
  expect(screen.queryByText('同房審核')).toBeNull()
  expect(screen.queryByText(/試用新版|切回原版/)).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('button',{name:'返回排程'})).toBeVisible()
  expect(screen.getByRole('button',{name:'匯出名單'})).toBeVisible()
  await click('設定')
  expect(await screen.findByRole('dialog')).toBeVisible()
  expect(screen.getByText('報名設定')).toBeVisible()
  expect(screen.getAllByText(/報名與修改期限/)).toHaveLength(1)
  expect(screen.queryByText(/補件期限 ·|住宿修改期限 ·/)).toBeNull()
  await click('關閉設定')
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(screen.getByRole('button',{name:'更多'}))
  expect(screen.getByText('匯出名單')).toBeVisible()
  expect(screen.getByText('補件與例外')).toBeVisible()
  expect(screen.queryByText('代訂機票表')).toBeNull()
  expect(!!screen.queryByText('舊單對齊預覽')).toBe(!assigned)
  expect(api.officeDownload).not.toHaveBeenCalled()
})

it('requires explicit selection and uses the same Taipei schedule and four annual questions for preview and save', async () => {
  const api = await setup()
  await click('建立排程')
  expect(screen.getByLabelText('暫停收件')).toBeChecked()
  expect(screen.getByLabelText('暫停收件')).toBeDisabled()
  expect(screen.getByLabelText('全面開放時間')).toHaveValue('2026-12-20T12:00')
  expect(screen.getByLabelText('截止時間（不含此時刻）')).toHaveValue('2026-12-31T00:00')
  expect(screen.getByText(/最後可報名時間/)).toHaveTextContent('2026/12/30 23:59:59')
  expect(screen.queryByLabelText('搜尋一般審核人員')).toBeNull()
  for (const title of ['提前報名名單']) {
    fireEvent.change(screen.getByLabelText('搜尋' + title), { target: { value: '同名' } })
    await screen.findByText('同名 · one@example.org')
    await click('加入' + title + ' two@example.org')
  }
  await click('預覽排程')
  expect(await screen.findByText(/最後可報名時間/)).toHaveTextContent(/2026.*12.*30.*23:59:59/)
  expect(screen.getByText(/機票預設/)).toHaveTextContent('機票預設「教會協助」，也可選「海外」或「特殊狀況」。')
  expect(screen.queryByText(/免[填交]護照資料/)).toBeNull()
  expect(screen.queryByText(/選項為 .*有特殊情況，希望另行聯絡/)).toBeNull()
  expect(screen.getByText(/活動結束後保留 30 天/)).toHaveTextContent(/2027.*5.*9/)
  expect(screen.getByText('提前報名名單（1）')).toBeVisible()
  expect(screen.getByText(/不用重新報名/)).toBeVisible()
  expect(document.body.textContent).not.toMatch(/試報|試填|重置/)
  expect(api.save).not.toHaveBeenCalled()
  await click('確認套用排程')
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
  expect(api.save.mock.calls[0][0]).toEqual(api.preview.mock.calls[0][0])
  const saved = api.save.mock.calls[0][0]
  expect(saved.paused).toBe(true)
  expect(Date.parse(saved.opensAt)).toBe(Date.parse('2026-12-20T04:00:00Z'))
  expect(Date.parse(saved.closesAt)).toBe(Date.parse('2026-12-30T16:00:00Z'))
  expect(Date.parse(saved.startsAt)).toBe(Date.parse('2027-04-02T16:00:00Z'))
  expect(Date.parse(saved.endsAt)).toBe(Date.parse('2027-04-08T16:00:00Z'))
  expect(saved.testerIds).toEqual([users[1].id])
  expect(saved.managerIds).toEqual([])
  const questions = saved.draft.form.Pages.flatMap((page: typeof annual.form.Pages[number]) => page.Questions)
  expect(questions.filter((q: { Kind: string }) => q.Kind !== 'member')).toHaveLength(4)
  expect(questions).toContainEqual(expect.objectContaining({ Label: '是否第一次參加宣教年會？' }))
  expect(saved.draft.annual).toBe(true)
  expect(saved.draft.form).toEqual(annual.form)
  expect(saved.draft.modules).toContain('exports')
  expect(saved.draft.settings.Exports).toHaveLength(1)
  expect(saved.draft.settings.Exports[0].Kind).toBe('roster')
  expect(saved.draft.settings.Exports[0].Questions).toEqual(questions.map((q: { ID: string }) => q.ID))
  expect(questions.filter((q: { Kind: string }) => q.Kind === 'member').map((q: { Field: string }) => q.Field)).toEqual(['name', 'phone'])
  const ticket = questions[3]
  expect(ticket.Options).toHaveLength(3)
  expect(ticket.Options[1].Label).toContain('自行購票')
  expect(questions.slice(4)).toHaveLength(2)
  for (const check of questions.slice(4)) {
    expect(check.When).toEqual([{ Parent: ticket.ID, Option: ticket.Options[0].ID }])
  }
  expect(await screen.findByText(/已套用/)).toBeVisible()
})
it.each(['draft','preview'])('restores the unsent %s to editing without replaying a preview or write', async stage => {
  const api = await setup()
  await click('更改排程與人員')
  fireEvent.click(await screen.findByLabelText('暫停收件'))
  if (stage !== 'draft') {
    await click('預覽排程')
    await screen.findByRole('button',{name:'確認套用排程'})
  }
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('測試場次')).toBeNull()
  fireEvent(window, new Event('pageshow'))
  await screen.findByText('已恢復未儲存的修改')
  expect(screen.getByLabelText('暫停收件')).toBeChecked()
  expect(screen.queryByRole('button',{name:'確認套用排程'})).toBeNull()
  expect(api.preview).toHaveBeenCalledTimes(stage === 'draft' ? 0 : 1)
  expect(api.save).not.toHaveBeenCalled()
  await click('返回排程')
  await click('Discard changes')
  await screen.findByRole('button', { name: '更多' })
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  await screen.findByRole('button', { name: '更多' })
  expect(screen.queryByLabelText('暫停收件')).toBeNull()
})

it('preserves the immutable event and requires a fresh preview after pausing', async () => {
  const api = await setup()
  await screen.findByRole('button', { name: '更多' })
  expect(screen.queryByRole('link', {name:'單場同工入口'})).toBeNull()
  await click('更改排程與人員')
  expect(await screen.findByLabelText('活動結束時間')).toBeDisabled()
  expect(screen.getByLabelText('暫停收件')).not.toBeChecked()
  await click('預覽排程')
  await click('返回修改')
  fireEvent.click(screen.getByLabelText('暫停收件'))
  expect(screen.queryByText('確認套用排程')).toBeNull()
  await click('預覽排程')
  await click('確認套用排程')
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
  expect(api.save.mock.calls[0][0]).toMatchObject({ eventVersion: event.eventVersion, paused: true })
})
it('imports a draft by selecting an event and clears unrelated dates', async () => {
  await setup()
  await click('建立排程')
  await click(/^匯入 /)
  expect(await screen.findByLabelText('全面開放時間')).toHaveValue('')
  expect(screen.getByText('預覽排程')).toBeDisabled()
})
it.each(['approve', 'reject'])('uses one live desk before the public opening for %s', async decision => {
  const api = await setup()
  await click(/管理名單/)
  await screen.findByText('核准')
  expect(document.body.textContent).not.toMatch(/試報|試填|重置/)
  expect(screen.getByText(/尚未全面開放/)).toBeVisible()
  const choice = decision === 'approve' ? '核准' : '拒絕'
  await click(choice)
  expect(api.decide).not.toHaveBeenCalled()
  await click('確認' + choice)
  expect(api.decide).toHaveBeenCalledWith({ eventId: event.eventId, entryId: row.entryId,
    entryVersion: row.entryVersion, mode: 'live', decision }, expect.any(AbortSignal))
  await waitFor(() => expect(api.desk).toHaveBeenCalledTimes(2))
  expect(api.desk.mock.calls.every(([body]) => body.mode === 'live')).toBe(true)
  expect(api.reset).not.toHaveBeenCalled()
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
  expect(await screen.findByText(/無法確認上次套用結果/)).toBeVisible()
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
  render(<ProgramDetails draft={annual as Draft} />)
  expect(screen.getByText(/可先報名、購票.*護照資料可後補.*照片必填.*報名時提供.*基本資料期限.*海外及特殊狀況.*護照補件期限/)).toBeVisible()
  expect(screen.queryByText(/暫不訂票|核對後才能訂票/)).toBeNull()
})

it('shows the same protected office before public opening and clears it when exiting', async () => {
  const api = await setup(['logistics', 'export'])
  await click(/管理名單/)
  await screen.findByText('正式報名表格')
  expect(screen.queryByText('代訂機票')).toBeNull()
  expect(screen.queryByText(/下載完整 Excel/)).toBeNull()
  expect(api.officeView).not.toHaveBeenCalled()
  const proofId = crypto.randomUUID()
  api.challenge.mockResolvedValueOnce(proofId)
  expect(screen.queryByLabelText('一次性驗證碼')).toBeNull()
  api.officeView.mockResolvedValueOnce({...event, view: 'missing', until: new Date(Date.now()+60000).toISOString(),
    headers: ['編號','姓名','電話','Email','缺件','補件','核對'], rows: [['1','合成甲','-','-','效期','待補件','未核對']]})
  await click('補件與例外')
  expect(await screen.findByText('合成甲')).toBeVisible()
  expect(api.challenge).toHaveBeenCalledWith({authorityId:officeAuthority,eventId:event.eventId,eventVersion:event.eventVersion,action:'missing'},expect.any(AbortSignal))
  expect(api.officeView).toHaveBeenCalledWith({authorityId:officeAuthority,eventId:event.eventId, eventVersion:event.eventVersion, proofId, view:'missing'}, expect.any(AbortSignal))
  fireEvent.change(screen.getByLabelText('搜尋本表'), {target:{value:'合成乙'}})
  expect(screen.queryByText('合成甲')).toBeNull()
  await click('返回排程')
  await screen.findByText('管理名單')
  expect(document.body.textContent).not.toMatch(/試報|試填|重置/)
  expect(screen.queryByText('正式報名表格')).toBeNull()
})

it('rejects a different event and requires additional export permission', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  await screen.findByText('正式報名表格')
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
  await screen.findByText('正式報名表格')
  expect(screen.queryByText(/下載完整 Excel/)).toBeNull()
  const result = {...event, view:'roster', until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),
    rows:Array.from({length:21},(_,i)=>['合成人員'+(i+1),...Array(13).fill('-')])}
  api.officeView.mockResolvedValueOnce(result)
  await click('報名總表')
  await screen.findByText('合成人員1')
  expect(screen.queryByText('合成人員21')).toBeNull()
  api.query.mockResolvedValue({rows:[{...event,authorityId:officeAuthority,globalAdmin:true}]})
  await click(/下一頁/)
  expect(await screen.findByText('合成人員21')).toBeVisible()
  const sortButton = within(screen.getByRole('table')).getByRole('button',{name:/欄位0/})
  fireEvent.click(sortButton)
  expect(await screen.findByText('合成人員1')).toBeVisible()
  expect(screen.getByRole('button',{name:'欄位0 ↑'})).toBeVisible()
  fireEvent.click(sortButton)
  await waitFor(()=>expect(screen.getAllByRole('row')[1]).toHaveTextContent('合成人員21'))
  expect(api.officeView).toHaveBeenCalledTimes(1)
  await click('隱藏名單')
  expect(screen.queryByRole('table')).toBeNull()
  let finish!: (value: typeof result) => void
  api.officeView.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click('報名總表')
  await waitFor(() => expect(api.officeView).toHaveBeenCalledTimes(2))
  fireEvent(window, new Event('pagehide'))
  expect(api.officeView.mock.calls[1][1].aborted).toBe(true)
  finish(result)
  await waitFor(() => expect(screen.queryByRole('table')).toBeNull())
})

it('inspects and confirms only the selected revision with separate proofs', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  const target = {entryId:crypto.randomUUID(), subjectId:crypto.randomUUID(), snapshotId:crypto.randomUUID()}
  await screen.findByText('正式報名表格')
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
  await click('補件與例外')
  expect(await screen.findByText('同工只需核對例外案件。缺件或退回補正時，再請會員提供資料。')).toBeVisible()
  await click('核對護照')
  expect(await screen.findByText(/SYNTHETIC/)).toBeVisible()
  expect(screen.getByRole('region',{name:'核對本場護照'})).toHaveFocus()
  expect(screen.getByRole('button',{name:'確認核對無誤'})).toBeEnabled()
  await click('確認核對無誤')
  expect(await screen.findByText(/已核對這份護照/)).toBeVisible()
  expect(screen.getByRole('heading',{name:'補件與例外 · 0 筆'})).toHaveFocus()
  expect(screen.queryByText(/SYNTHETIC/)).toBeNull()
  expect(api.officeCheck.mock.calls[1][0]).toMatchObject({...target,inspectionId,action:'confirm'})
  expect(api.challenge.mock.calls.map(([body]) => body.action)).toEqual(['missing', 'inspect', 'confirm'])
  for (const [body] of api.challenge.mock.calls) expect(body).not.toHaveProperty('code')
})

it('returns to the authorized row after inspection and keeps only the page after rate limiting', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  await screen.findByText('正式報名表格')
  const target = {entryId:crypto.randomUUID(),subjectId:crypto.randomUUID(),snapshotId:crypto.randomUUID()}
  api.query.mockResolvedValue({rows:[{...event,authorityId:officeAuthority,globalAdmin:true}]})
  api.officeView.mockResolvedValue({...event,view:'missing',until:new Date(Date.now()+60000).toISOString(),
    headers:['編號','姓名','電話','Email','缺件','補件','核對'], targets:{'21':target},
    rows:Array.from({length:21},(_,i)=>[String(i+1),'合成人員'+(i+1),'-','-','無','已補件','待同工核對'])})
  api.officeCheck.mockImplementationOnce(()=>new Promise(()=>{})).mockRejectedValueOnce({status:429,retryAfter:15})
  await click('補件與例外')
  await click(/下一頁/)
  await click('核對護照')
  await waitFor(()=>expect(api.officeCheck).toHaveBeenCalledTimes(1))
  await click('返回名冊')
  expect(await screen.findByRole('button',{name:'核對護照'})).toHaveFocus()
  expect(api.officeCheck.mock.calls[0][1].aborted).toBe(true)
  await click('核對護照')
  await screen.findByText(/15 秒後再試/)
  expect(screen.queryByText('合成人員21')).toBeNull()
  api.officeView.mockResolvedValueOnce({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),
    rows:[['1','合成總表','已核准','自行安排','不適用',...Array(9).fill('-')]]})
  await click('報名總表')
  expect(await screen.findByText('合成總表')).toBeVisible()
  fireEvent.click(screen.getByText('補件與例外',{selector:'button'}))
  expect(await screen.findByText('合成人員21')).toBeVisible()
  expect(api.officeCheck).toHaveBeenCalledTimes(2)
})

it('keeps booking assignment exclusive from a second person’s original and clears the target on a new batch', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  await screen.findByText('正式報名表格')
  const code = row.entryId.slice(0,8).toUpperCase()+'-01'
  const table = {...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),
    rows:[['A','合成甲','已核准','辦公室代訂','已交辦，需追蹤',...Array(9).fill('-')],
      [code,'合成乙','已核准','自購','已核對',...Array(9).fill('-')]],
    participantRefs:{[code]:{entryId:row.entryId,subjectId:crypto.randomUUID()}},
    stays:{[code]:{entryId:row.entryId,choice:'family'}}}
  api.officeView.mockResolvedValueOnce({...table,batchId:crypto.randomUUID()})
    .mockResolvedValueOnce({...table,rows:table.rows.slice(1),batchId:crypto.randomUUID()})
  api.query.mockResolvedValue({rows:[{...event,authorityId:officeAuthority,globalAdmin:true}]})
  await click('報名總表')
  await click('處理訂票')
  await screen.findByText(/合成甲 · A · 訂票中/)
  expect(screen.getByRole('button',{name:'查看整筆報名'})).toBeDisabled()
  await click('取消')
  await click('查看整筆報名')
  await click('返回名冊')
  expect(await screen.findByRole('button',{name:'查看整筆報名'})).toHaveFocus()
  await click('處理訂票')
  await screen.findByText(/合成甲 · A · 訂票中/)
  await click('報名總表')
  await screen.findByText('合成乙')
  expect(screen.queryByText(/合成甲/)).toBeNull()
  expect(screen.queryByRole('button',{name:'已確認未購票，結案'})).toBeNull()
  expect(api.decide).not.toHaveBeenCalled()
  expect(api.officeView).toHaveBeenCalledTimes(2)
})

it('focuses ticket assignment on entry and restores the trigger on cancellation', async () => {
  const api = await setup(['logistics','documents'])
  await click(/管理名單/)
  await screen.findByText('正式報名表格')
  api.officeView.mockResolvedValueOnce({...event, view:'tickets', batchId:crypto.randomUUID(), until:new Date(Date.now()+60000).toISOString(),
    headers:ticketColumns, rows:[['A','合成甲','ORIGINAL NAME',...Array(8).fill('-'),'可訂票'],
      ['B','合成乙','VAN TEST',...Array(8).fill('-'),'可訂票']],
    passportNames:{B:{surname:'VAN',givenNames:'TEST'}}})
  await click('代訂機票')
  api.query.mockResolvedValue({rows:[{...event,authorityId:officeAuthority,globalAdmin:true}]})
  expect(await screen.findByRole('columnheader',{name:'護照英文姓'})).toBeVisible()
  expect(screen.getByRole('columnheader',{name:'護照英文名'})).toBeVisible()
  const legacy=screen.getByText('合成甲').closest('tr')!
  const split=screen.getByText('合成乙').closest('tr')!
  const headers = screen.getAllByRole('columnheader')
  expect(headers.at(-1)).toHaveTextContent('處理')
  for (const [label,value] of [['護照英文姓','VAN'],['護照英文名','TEST']]) {
    const index = headers.indexOf(screen.getByRole('columnheader',{name:label}))
    expect(split.cells[index]).toHaveTextContent(value)
  }
  expect(screen.queryByText('ORIGINAL NAME')).toBeNull()
  expect(screen.queryByText('VAN TEST')).toBeNull()
  await click('查看護照姓名')
  expect(await screen.findByText('ORIGINAL NAME')).toBeVisible()
  await click('查看護照姓名')
  expect(screen.queryByText('ORIGINAL NAME')).toBeNull()
  const assign=within(legacy).getByRole('button',{name:'開始訂票'})
  fireEvent.click(assign)
  const recipient = await screen.findByLabelText('承辦人')
  expect(recipient.closest('fieldset')).toHaveFocus()
  await click('取消')
  expect(assign).toHaveFocus()
  expect(api.officeView).toHaveBeenCalledTimes(1)
})

it('takes assigned staff straight to their only desk without querying the global list', async () => {
  const api = await setup([], true)
  await waitFor(() => expect(api.desk).toHaveBeenCalledTimes(1))
  expect(api.desk.mock.calls[0][0]).toMatchObject({eventId:event.eventId, mode:'live'})
  const operations = vi.mocked(useAuth)().operationsApi
  if (!('registrations' in operations)) throw Error('missing test API')
  expect(operations.registrations.queryRegistrationEvents).not.toHaveBeenCalled()
  for (const label of ['建立排程','更改排程與人員','另建新場次','場次綁定資訊','返回活動總覽']) expect(screen.queryByText(label)).toBeNull()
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

it('opens the assigned live roster and obtains a fresh download proof independent of the filter', async () => {
  const api = await setup(['logistics','documents','export'], true,{...event,workingRosterEnabled:true})
  const scope = {assignmentId,authorityId:officeAuthority,eventId:event.eventId, eventVersion:event.eventVersion}
  const proofId = crypto.randomUUID()
  api.challenge.mockResolvedValueOnce(crypto.randomUUID()).mockResolvedValueOnce(proofId)
  api.officeView.mockResolvedValueOnce({...scope, view:'roster', until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i), rows:[['合成甲',...Array(13).fill('-')]]})
  await screen.findByText('合成甲')
  expect(api.challenge).toHaveBeenCalledWith({...scope,action:'roster'},expect.any(AbortSignal))
  fireEvent.change(screen.getByLabelText('搜尋本表'), {target:{value:'不存在'}})
  expect(screen.queryByText('合成甲')).toBeNull()
  api.officeDownload.mockRejectedValueOnce(Error('revoked'))
  await click('匯出名單')
  await click('下載 Excel')
  expect(await screen.findByText('無法下載工作名冊，請重試。')).toBeVisible()
  expect(api.challenge).toHaveBeenLastCalledWith({...scope,action:'download'},expect.any(AbortSignal))
  expect(api.officeDownload).toHaveBeenCalledWith({...scope,proofId,workingRoster:true},expect.any(AbortSignal))
  expect(api.officeDownload).toHaveBeenCalledTimes(1)
  await click('關閉')
  expect(screen.getByLabelText('搜尋本表')).toHaveValue('不存在')
})

it('does not open an office view on the assigned desk without logistics permission', async () => {
  const api = await setup(['documents','export'], true)
  await screen.findByText('正式共 1 筆')
  expect(screen.getByRole('table',{name:'報名審核'})).toHaveTextContent(annualReceipt)
  expect(api.challenge).not.toHaveBeenCalled()
  expect(screen.queryByText(/下載完整 Excel/)).toBeNull()
})

it('clears the assigned roster on leave without requesting a new proof on return', async () => {
  const api = await setup(['logistics'], true)
  api.officeView.mockResolvedValueOnce({...event, view:'roster', until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i), rows:[['合成甲',...Array(13).fill('-')]]})
  await screen.findByText('合成甲')
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('合成甲')).toBeNull()
  fireEvent(window, new Event('pageshow'))
  await screen.findByText('正式報名表格')
  expect(api.challenge).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('合成甲')).toBeNull()
})

it('downloads the single server workbook once for a double click, regardless of roster pagination', async () => {
  const api = await setup(['logistics','documents','export'],false,{...event,workingRosterEnabled:true})
  await click(/管理名單/)
  await click('匯出名單')
  const button = await screen.findByRole('button', {name:'下載 Excel'})
  const file = new Blob(['synthetic workbook'])
  api.officeDownload.mockResolvedValueOnce(file)
  const create = vi.fn(() => 'blob:synthetic')
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = vi.fn() })
  try {
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(()=>expect(save).toHaveBeenCalledOnce())
    expect(api.challenge).toHaveBeenCalledTimes(1)
    expect(api.officeDownload).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(file)
    expect(save).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic'), {timeout:3000})
  } finally {
    save.mockRestore()
    vi.unstubAllGlobals()
  }
})

it.each([true, false])('only shortens current annual flight answers on the basic desk (annual=%s)', async annual => {
  const api = await setup([], false, {...event, annual})
  const question = '這次的機票如何安排？'
  const answers = [
    {label:`1 · ${question}`, value:'請辦公室協助訂票'},
    {label:`2 · ${question}`, value:'從海外飛行（請洽辦公室）'},
    {label:`3 · ${question}`, value:'特殊狀況者（請洽辦公室）'},
    {label:`4 · ${question}`, value:'自行購票或有特殊情況'},
    {label:'其他問題', value:'特殊狀況者（請洽辦公室）'},
  ]
  api.desk.mockResolvedValueOnce({rows:[{...row, mode:'live', answers}], total:1})
  await click(/管理名單/)
  fireEvent.click(await screen.findByText(/查看回答/))
  await screen.findByText(answers[0].label)
  const labels = ['教會協助', '海外', '特殊狀況']
  answers.forEach(({label, value}, i) => {
    expect(screen.getByText(label).closest('p')).toHaveTextContent(label + '　' + (annual && i < labels.length ? labels[i] : value), {normalizeWhitespace:false})
  })
})

it('keeps flight answers per person on the roster and original without enabling document returns for non-bookings', async () => {
  const api = await setup(['logistics'], true)
  const flights = ['請辦公室協助訂票', '從海外飛行（請洽辦公室）', '特殊狀況者（請洽辦公室）']
  const ids = flights.map(()=>crypto.randomUUID())
  const codes = flights.map((_, i) => row.entryId.slice(0, 8).toUpperCase() + '-0' + (i + 1))
  api.officeView.mockResolvedValueOnce({
    ...event, view: 'roster', until: new Date(Date.now() + 60000).toISOString(),
    headers: Array(14).fill('欄位'),
    rows: flights.map((flight, i) => [codes[i], '家人' + i, '已核准', flight, i ? '不適用' : '已核對', ...Array(9).fill('-')]),
    participantRefs:Object.fromEntries(codes.map((code,i)=>[code,{entryId:row.entryId,subjectId:ids[i]}])),
    stays: Object.fromEntries(codes.map(code => [code, { entryId: row.entryId, choice: 'family' }])),
    needs: { [codes[2]]: '請留嬰兒床' },
  })
  const buttons = await screen.findAllByRole('button', { name: '查看整筆報名' })
  const labels = ['教會協助', '海外', '特殊狀況']
  labels.forEach((label, i) => expect(screen.getByText(label).closest('tr')).toHaveTextContent(codes[i]))
  await click('篩選與排序')
  expect(screen.getByRole('button', { name: '可訂票 1' })).toBeVisible()
  const participants = flights.map((_, i) => ({
    position: i + 1, state: 'active', subjectId: ids[i], revision: crypto.randomUUID(),
  }))
  const original = { ...row, mode: 'live', state: 'confirmed', participants }
  api.desk.mockResolvedValueOnce({ rows: [original], total: 1 })
  fireEvent.click(buttons[2])
  expect(await screen.findAllByRole('button', { name: '退回補正' })).toHaveLength(1)
  labels.forEach((label, i) => {
    const person = screen.getByText('家人' + i).parentElement!
    expect(person).toHaveTextContent(label)
    expect(person).not.toHaveTextContent(flights[i])
    if (i === 0) expect(person).toHaveTextContent('退回補正')
    else expect(person).not.toHaveTextContent('退回補正')
  })
  expect(screen.getByText(/^特殊需求/).textContent).toBe('特殊需求　請留嬰兒床')
  expect(screen.getByRole('region',{name:'報名明細'})).toHaveFocus()
  await click('返回名冊')
  const restored = await screen.findAllByRole('button',{name:'查看整筆報名'})
  await waitFor(()=>expect(restored[2]).toHaveFocus())
})

it.each([false,true])('keeps annual recovery scoped when the shared header replaces roster settings, assigned=%s', async assigned => {
  const summary={...event,annual:true,roomsEnabled:true,boundAnnualOffice:true,paused:true,stayLocked:false,globalAdmin:!assigned}
  const api=await setup(['logistics'],assigned,summary,{leading:document.createElement('div')})
  expect(await screen.findByText(/本場已全面暫停/)).toBeVisible()
  expect(api.desk).not.toHaveBeenCalled()
  expect(api.officeView).not.toHaveBeenCalled()
  if (assigned) {
    expect(screen.queryByRole('button',{name:'恢復原排程'})).toBeNull()
    return
  }
  api.pause.mockResolvedValue({eventId:event.eventId,paused:false})
  await click('恢復原排程')
  expect(api.pause).not.toHaveBeenCalled()
  await click('確認恢復原排程')
  await screen.findByText(/已恢復原排程/)
  expect(api.pause).toHaveBeenCalledExactlyOnceWith({eventId:event.eventId,controlVersion:event.controlVersion,authorityId:officeAuthority,paused:false},expect.any(AbortSignal))
})

it('restores a paused window without requesting the blocked roster', async () => {
  const authorityId=crypto.randomUUID()
  const api=await setup([],false,{...event,paused:true,intakePaused:false,globalAdmin:true,authorityId})
  api.pause.mockResolvedValue({eventId:event.eventId,paused:false})
  await click('恢復原排程')
  expect(api.desk).not.toHaveBeenCalled()
  await click('確認恢復原排程')
  await screen.findByText(/已恢復原排程/)
  expect(api.pause).toHaveBeenCalledWith({eventId:event.eventId,controlVersion:event.controlVersion,authorityId,paused:false},expect.any(AbortSignal))
  expect(screen.queryByText('更改排程與人員')).toBeNull()
})

it('preserves special needs line breaks and wraps long text in the original registration', async () => {
  const api = await setup(['logistics'], true)
  const code = row.entryId.slice(0, 8).toUpperCase() + '-01'
  const note = '需要低樓層\n請留嬰兒床\n' + 'ABCD1234'.repeat(20)
  api.officeView.mockResolvedValueOnce({
    ...event, view: 'roster', until: new Date(Date.now() + 60000).toISOString(),
    headers: Array(14).fill('欄位'), rows: [[code, row.name, '已核准', ...Array(11).fill('-')]],
    participantRefs:{[code]:{entryId:row.entryId,subjectId:crypto.randomUUID()}},
    stays: { [code]: { entryId: row.entryId, choice: 'family' } }, needs: { [code]: note },
  })
  await click('查看整筆報名')
  const paragraph = await screen.findByText(/需要低樓層/)
  expect(paragraph.textContent).toBe('特殊需求　' + note)
  expect(paragraph).toHaveStyle({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })
})

it('shows the affected family before deciding one pending stay change', async () => {
  const api=await setup(['logistics','documents','export'])
  await click(/管理名單/)
  const subjectId=crypto.randomUUID(), revision=crypto.randomUUID(), groupId=crypto.randomUUID()
  const [parent,child]=['01','02'].map(n=>row.entryId.slice(0,8).toUpperCase()+'-'+n)
  const childId=crypto.randomUUID()
  const pending={choice:'friends',groupId}
  const stay={entryId:row.entryId,choice:'family',pending}
  api.officeView.mockResolvedValue({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    participantRefs:{[parent]:{entryId:row.entryId,subjectId},[child]:{entryId:row.entryId,subjectId:childId}},
    headers:Array.from({length:14},(_,i)=>'欄位'+i), stays:{[parent]:stay,[child]:stay},
    rows:[[parent,'家長','已核准',...Array(11).fill('-')],[child,'小孩','已核准',...Array(11).fill('-')]]})
  await click('報名總表')
  api.query.mockResolvedValue({rows:[{...event,authorityId:officeAuthority,globalAdmin:true}]})
  await click('篩選與排序')
  await click('待審 2')
  api.desk.mockResolvedValueOnce({rows:[{...row,mode:'live',state:'confirmed',participants:[
    {position:1,state:'active',subjectId,revision,pendingStay:{...pending,affectedPositions:[1,2]}},
    {position:2,state:'active',subjectId:childId,revision:crypto.randomUUID()},
  ]} as typeof row & {mode:string}],total:1})
  fireEvent.click((await screen.findAllByRole('button',{name:'查看整筆報名'}))[1])
  await click('核准同房調整')
  const approval=await screen.findByText(/確定核准家長.*小孩.*同房調整/)
  expect(approval).toBeVisible()
  expect(approval).toHaveTextContent('目標為自行找同住人 · 同房組 '+groupId.slice(0,8).toUpperCase())
  expect(document.body.textContent?.toLowerCase()).not.toContain(groupId)
  expect(api.decide).not.toHaveBeenCalled()
  await click('確認核准同房調整')
  await waitFor(()=>expect(api.decide).toHaveBeenCalledWith(expect.objectContaining({subjectId,personRevision:revision,decision:'approve',entryId:row.entryId}),expect.any(AbortSignal)))
})

it('shows family selection changes before approving a group without exposing identifiers', async () => {
  const api=await setup([],false,{...event,stayLocked:false})
  const keep=crypto.randomUUID(), remove=crypto.randomUUID(), added=crypto.randomUUID()
  const revision=crypto.randomUUID()
  const stayDesk=vi.fn().mockResolvedValue({locked:false,total:1,rows:[{...row,state:'confirmed',
    choice:'family',revision,people:1,familySubjects:[keep,remove],pending:{choice:'family',familySubjects:[keep,added]}}]})
  Object.assign(api,{stayDesk})
  await click(/管理名單/)
  await click('同房需求')
  expect(await screen.findByText(/由 2 人改為 2 人，新增 1 人、移出 1 人/)).toBeVisible()
  expect(document.body.textContent).not.toContain(added)
  await click('核准調整')
  expect(api.decide).not.toHaveBeenCalled()
  let failRead!: (cause:Error)=>void
  stayDesk.mockImplementationOnce(()=>new Promise((_,reject)=>{failRead=reject}))
  await click('確認核准調整')
  await screen.findByText('已核准同房調整。')
  expect(screen.queryByRole('button',{name:'重新查詢'})).toBeNull()
  await waitFor(()=>expect(stayDesk).toHaveBeenCalledTimes(2))
  await act(async()=>failRead(new Error('offline')))
  expect(await screen.findByText('無法讀取同房需求。')).toBeVisible()
  expect(screen.getByText('已核准同房調整。')).toBeVisible()
  await click('重新查詢')
  await waitFor(()=>expect(stayDesk).toHaveBeenCalledTimes(3))
  expect(api.decide).toHaveBeenCalledTimes(1)
  await waitFor(()=>expect(api.decide).toHaveBeenCalledWith(expect.objectContaining({stayRevision:revision,decision:'approve',entryId:row.entryId}),expect.any(AbortSignal)))
})

it('reads the first page after a decision empties the last page without repeating the decision', async () => {
  const api = await setup([],false,{...event,stayLocked:false})
  const room = {...row,state:'confirmed',choice:'office',people:1,revision:crypto.randomUUID(),pending:{choice:'family'}}
  const stayDesk = vi.fn()
    .mockResolvedValueOnce({locked:false,total:21,rows:[{...room,pending:undefined}]})
    .mockResolvedValueOnce({locked:false,total:21,rows:[room]})
    .mockResolvedValueOnce({locked:false,total:20,rows:[]})
    .mockResolvedValueOnce({locked:false,total:20,rows:[{...room,pending:undefined}]})
  Object.assign(api,{stayDesk})
  await click(/管理名單/)
  await click('同房需求')
  await click(/下一頁/)
  await click('拒絕調整')
  await click('確認拒絕調整')
  expect(await screen.findByText(/已拒絕調整/)).toBeVisible()
  await screen.findByText(/共 20 筆/)
  expect(stayDesk.mock.calls.map(([args])=>args.page)).toEqual([1,2,2,1])
  expect(api.decide).toHaveBeenCalledTimes(1)
})

it('checks current assignment again before showing a basic desk after office denial', async () => {
  const api=await setup(['logistics'],true)
  api.challenge.mockRejectedValueOnce({status:404})
  await screen.findByText(/無法確認資料或權限/)
  expect(screen.queryByText('合成資料')).toBeNull()
  api.desk.mockRejectedValueOnce({status:403})
  await click('重新查詢基本審核名單')
  await screen.findByText(/無法核對名單/)
  expect(screen.queryByText('合成資料')).toBeNull()
  expect(api.desk.mock.calls.at(-1)?.[0]).toMatchObject({eventId:event.eventId,assignmentId,authorityId:officeAuthority})
})

async function assignedRoster(exportEnabled=false) {
  const api = await setup(exportEnabled?['logistics','export']:['logistics'], true,exportEnabled?{...event,workingRosterEnabled:true}:event)
  api.officeView.mockResolvedValueOnce({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),
    needs:{'1':'合成特殊需求'},
    rows:Array.from({length:21},(_,i)=>[String(i+1),'受保護人員'+(i+1),...Array(12).fill('-')])})
  await screen.findByText('受保護人員1')
  return api
}

it.each([
  ['removed', []],
  ['reassigned', [{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId:crypto.randomUUID()}]],
  ['new authority', [{...event,authorityId:crypto.randomUUID(),eventAdmin:true,assignmentId}]],
  ['other event', [{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId,eventId:crypto.randomUUID()}]],
  ['new version', [{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId,eventVersion:crypto.randomUUID()}]],
  ['paused', [{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId,paused:true}]],
  ['unbound', [{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId,officeTables:false}]],
])('discards protected rows before a local page change if access changed (%s)', async (_,rows) => {
  const api = await assignedRoster()
  api.query.mockResolvedValueOnce({rows})
  await click(/下一頁/)
  await screen.findByText(/無法確認本場最新權限/)
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.queryByText('受保護人員21')).toBeNull()
  expect(api.officeView).toHaveBeenCalledTimes(1)
  expect(api.challenge).toHaveBeenCalledTimes(1)
})

it('revokes a visible inactive roster and aborts a late office download', async () => {
  const intervals=vi.spyOn(globalThis,'setInterval')
  const api = await assignedRoster(true)
  let finish!: (value: Blob) => void
  api.officeDownload.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click('匯出名單')
  await click('下載 Excel')
  await waitFor(()=>expect(api.officeDownload).toHaveBeenCalledTimes(1))
  api.query.mockRejectedValueOnce(new Error('revoked'))
  const tick=[...intervals.mock.calls].reverse().find(([,ms])=>ms===30_000)?.[0] as ()=>void
  intervals.mockRestore()
  await act(async()=>tick())
  await screen.findByText(/無法確認本場最新權限/)
  expect(api.officeDownload.mock.calls[0][1].aborted).toBe(true)
  await act(async()=>finish(new Blob(['synthetic'])))
  expect(screen.queryByText(/已送出下載/)).toBeNull()
  expect(screen.queryByRole('table')).toBeNull()
  expect(api.challenge).toHaveBeenCalledTimes(2)
}, 12000)

it('does not render special needs until the same assignment is revalidated, or after hiding', async () => {
  const api = await assignedRoster(true)
  let finish!: (value: unknown) => void
  api.query.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click('特殊需求')
  expect(screen.queryByText('合成特殊需求')).toBeNull()
  fireEvent(window, new Event('pagehide'))
  expect(api.query.mock.calls.at(-1)?.[1].aborted).toBe(true)
  await act(async()=>finish({rows:[{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId}]}))
  expect(screen.queryByText('合成特殊需求')).toBeNull()
  expect(screen.queryByRole('table')).toBeNull()
})

it('uses the same permission check for narrow sorting, resets the page and drops stale rows', async () => {
  const api = await assignedRoster()
  await click(/下一頁/)
  await screen.findByText('受保護人員21')
  expect(screen.queryByRole('combobox',{name:'本表排序'})).toBeNull()
  await click('篩選與排序')
  const control = screen.getByRole('combobox', {name:'本表排序'})
  expect(within(control).queryByText('欄位12 · 升冪')).toBeNull()
  api.query.mockClear()
  fireEvent.change(control, {target:{value:'1:desc'}})
  await screen.findByText('受保護人員20')
  expect(screen.queryByText('受保護人員1')).toBeNull()
  expect(control).toHaveValue('1:desc')
  expect(api.query).toHaveBeenCalledTimes(1)
  api.query.mockResolvedValueOnce({rows:[]})
  fireEvent.change(control, {target:{value:'0:asc'}})
  await screen.findByText(/無法確認本場最新權限/)
  expect(screen.queryByRole('table')).toBeNull()
  expect(api.officeDownload).not.toHaveBeenCalled()
})

it('coalesces search input and checks permission before rendering filtered rows', async () => {
  const api = await assignedRoster()
  const search = screen.getByLabelText('搜尋本表')
  api.query.mockClear()
  for (const value of ['人員','人員2','人員21']) fireEvent.change(search,{target:{value}})
  expect(screen.queryByText('受保護人員21')).toBeNull()
  await screen.findByText('受保護人員21')
  expect(api.query).toHaveBeenCalledTimes(1)
  expect(api.query).toHaveBeenCalledWith({},expect.any(AbortSignal))
  api.query.mockResolvedValueOnce({rows:[]})
  fireEvent.click(screen.getByRole('button',{name:'清除搜尋'}))
  expect(search).toHaveFocus()
  expect(screen.queryByText('受保護人員1')).toBeNull()
  await screen.findByText(/無法確認本場最新權限/)
  expect(screen.queryByLabelText('搜尋本表')).toBeNull()
})

it('keeps global authority when only its optional event assignment is removed', async () => {
  const api=await setup([],false,{...event,authorityId:officeAuthority,globalAdmin:true,eventAdmin:true})
  api.officeView.mockResolvedValueOnce({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    headers:Array(14).fill('欄位'),needs:{'1':'合成需求'},rows:[['1','合成甲',...Array(12).fill('-')]]})
  await screen.findByText('合成甲')
  api.query.mockResolvedValueOnce({rows:[{...event,authorityId:officeAuthority,globalAdmin:true,eventAdmin:false}]})
  await click('特殊需求')
  await screen.findByText('合成需求')
  expect(api.challenge).toHaveBeenCalledTimes(1)
})

it.each([
  [false, false, false, false],
  [true, false, true, false],
  [true, true, true, true],
  [undefined, true, true, true],
] as const)('shows eligible manager and deadline actions for annual=%s, protected=%s',async (annual,protectedWindow,managers,deadline)=>{
  await setup([],false,{...event,...(annual===undefined?{}:{annual}),globalAdmin:true,
    officeTables:false,stayEnabled:protectedWindow,authorityId:officeAuthority})
  await screen.findByText('正式共 1 筆')
  expect(!!screen.queryByText('活動設定 · 管理員')).toBe(managers)
  expect(!!screen.queryByText(/補件期限 ·/)).toBe(deadline)
  expect(screen.queryByText('確認設定補件期限')).toBeNull()
})

it('aborts a stalled permission check and clears the previous page', async () => {
  const api = await assignedRoster()
  api.query.mockImplementationOnce(() => new Promise(() => {}))
  const next = screen.getByRole('button',{name:/下一頁/})
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']})
  try {
    fireEvent.click(next)
    expect(screen.queryByText('受保護人員21')).toBeNull()
    await act(async()=>{ await vi.advanceTimersByTimeAsync(10000) })
    expect(api.query.mock.calls.at(-1)?.[1].aborted).toBe(true)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText(/無法確認本場最新權限/)).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})

const annualReceipt='報名編號 '+row.entryId.slice(0,8).toUpperCase()

it('requires current authority before rendering answers on the basic fallback desk', async () => {
  const api = await setup(['logistics'], true)
  api.challenge.mockRejectedValueOnce({status:404})
  await screen.findByText(/無法確認資料或權限/)
  await click('重新查詢基本審核名單')
  await screen.findByText(annualReceipt)
  expect(screen.queryByText(row.name)).toBeNull()
  expect(screen.queryByText('回答')).toBeNull()
  await click(/查看回答/)
  expect(await screen.findByText('回答')).toBeVisible()
  await click(/收起回答/)
  api.query.mockResolvedValueOnce({rows:[{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId:crypto.randomUUID()}]})
  await click(/查看回答/)
  await screen.findByText(/無法確認本場最新權限/)
  expect(screen.queryByText('回答')).toBeNull()
  expect(screen.queryByText(annualReceipt)).toBeNull()
  expect(api.challenge).toHaveBeenCalledTimes(1)
})

it.each(['basic','stay'])('removes an idle %s desk after revocation', async view => {
  vi.useFakeTimers({toFake:['setInterval','clearInterval']})
  try {
    const api = await setup(['logistics'], true, {...event,officeTables:false,stayLocked:false})
    const stayDesk = vi.fn().mockResolvedValue({locked:false,total:1,rows:[{...row,
      choice:'family',revision:crypto.randomUUID(),people:1,name:'合成住宿'}]})
    Object.assign(api,{stayDesk})
    await screen.findByText(annualReceipt)
    expect(screen.queryByText(row.name)).toBeNull()
    if(view==='stay') {
      await click('同房需求')
      await screen.findByText(row.entryId.slice(0,8).toUpperCase())
      expect(screen.queryByText('合成住宿')).toBeNull()
    } else {
      await click('核准')
      await screen.findByText(new RegExp('核准'+annualReceipt))
    }
    api.query.mockResolvedValueOnce({rows:[]})
    await act(async()=>{ await vi.advanceTimersByTimeAsync(30000) })
    expect(screen.getByText(/無法確認本場最新權限/)).toBeVisible()
    expect(document.body.textContent).not.toMatch(/合成資料|合成住宿/)
    expect(document.body.textContent).not.toContain(row.entryId.slice(0,8).toUpperCase())
    expect(api.desk).toHaveBeenCalledTimes(1)
    expect(stayDesk).toHaveBeenCalledTimes(view==='stay'?1:0)
    expect(api.challenge).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('discards basic rows and aborts a pending answer check on page hide', async () => {
  const api = await setup(['logistics'], true, {...event,officeTables:false})
  await screen.findByText(row.name)
  let finish!: (value: unknown) => void
  api.query.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await click(/查看回答/)
  fireEvent(window,new Event('pagehide'))
  expect(api.query.mock.calls.at(-1)?.[1].aborted).toBe(true)
  await act(async()=>finish({rows:[{...event,authorityId:officeAuthority,eventAdmin:true,assignmentId}]}))
  expect(screen.queryByText(row.name)).toBeNull()
  expect(screen.queryByText('回答')).toBeNull()
})


it('leaves the whole desk if the manager list loses its global authority', async () => {
  const api = await setup([],false,{...event,globalAdmin:true,annual:true,authorityId:officeAuthority,officeTables:false})
  const managers = vi.fn().mockResolvedValue({revision:crypto.randomUUID(),managerIds:[users[0].id]})
  Object.assign(api,{managers})
  Object.assign(vi.mocked(useAuth)().api,{getUser:vi.fn().mockResolvedValue({...users[0],roles:['admin']})})
  await click('活動設定 · 管理員')
  await click('移除')
  await screen.findByText(/確定移除.*one@example.org/)
  api.query.mockResolvedValueOnce({rows:[{...event,eventAdmin:true,assignmentId,authorityId:officeAuthority}]})
  await click('取消')
  await screen.findByText(/無法確認本場最新權限/)
  expect(document.body.textContent).not.toContain(users[0].email)
  expect(screen.queryByText(row.name)).toBeNull()
  expect(managers).toHaveBeenCalledTimes(1)
})

it('does not reuse cached rows after leaving the room list', async () => {
  const api = await setup(['logistics'],true,{...event,officeTables:false,stayLocked:false})
  Object.assign(api,{stayDesk:vi.fn().mockResolvedValue({locked:false,total:0,rows:[]})})
  await screen.findByText(annualReceipt)
  expect(screen.queryByText(row.name)).toBeNull()
  await click('同房需求')
  await screen.findByText(/可調整同房/)
  api.desk.mockRejectedValueOnce({status:403})
  await click('正式名單')
  await screen.findByText(/無法核對名單/)
  expect(screen.queryByText(annualReceipt)).toBeNull()
  expect(api.desk).toHaveBeenCalledTimes(2)
})

it('does not carry an unpaused import into a new annual schedule', async () => {
  const api = await setup()
  const operations = vi.mocked(useAuth)().operationsApi
  if (!('registrations' in operations)) throw Error('missing test API')
  vi.mocked(operations.registrations.manageRegistrationProgram).mockResolvedValueOnce({
    eventVersion: event.eventVersion, revision: crypto.randomUUID(),
    draft: {...annual, annual:false, form:{...annual.form,ID:crypto.randomUUID()}},
  } as Awaited<ReturnType<typeof operations.registrations.manageRegistrationProgram>>)
  await click('建立排程')
  fireEvent.change(screen.getByLabelText('搜尋提前報名名單'), {target:{value:'同名'}})
  await click('加入提前報名名單 two@example.org')
  await click(/^匯入 /)
  expect(await screen.findByLabelText('暫停收件')).not.toBeChecked()
  expect(screen.queryByLabelText('搜尋提前報名名單')).toBeNull()
  await click('載入年會預設')
  expect(screen.getByLabelText('暫停收件')).toBeChecked()
  expect(screen.getByLabelText('暫停收件')).toBeDisabled()
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  expect(api.preview.mock.calls[0][0]).toMatchObject({paused:true, testerIds:[]})
})

it('refuses a changed early list in the preview and never applies it', async () => {
  const api = await setup()
  api.preview.mockImplementationOnce(async input => ({window:{...input, testerIds:[users[0].id]},
    phase:'scheduled',liveCount:0,trialCount:0}))
  await click('建立排程')
  await click('預覽排程')
  expect(await screen.findByText(/無法預覽/)).toBeVisible()
  expect(screen.queryByText('確認套用排程')).toBeNull()
  expect(api.save).not.toHaveBeenCalled()
})

it('counts only live submissions and keeps protected settings locked before public opening', async () => {
  const api = await setup([],false,{...event,globalAdmin:true,authorityId:officeAuthority,
    stayLocked:false,annual:true,liveCount:0,trialCount:20,officeTables:false})
  await screen.findByText(/尚未全面開放/)
  expect(screen.getByText('活動設定 · 管理員')).toBeVisible()
  expect(screen.getByText(/補件期限 ·/)).toBeVisible()
  await click('返回排程')
  await screen.findByText('管理名單')
  expect(screen.queryByText('更改排程與人員')).toBeNull()
  expect(document.body.textContent).not.toMatch(/試報|試填|重置/)
  expect(api.reset).not.toHaveBeenCalled()
  expect(api.save).not.toHaveBeenCalled()
})

const templateSource = { ...event, startsAt:'2027-04-02T16:00:00Z', annual:true, globalAdmin:true, authorityId:officeAuthority, stayLocked:false }
const earlyUsers = Array.from({length:4},(_,i)=>({id:crypto.randomUUID(),nickname:'合成會員',email:'early'+i+'@example.org'}))
const sourceWindow = { ...event, startsAt:templateSource.startsAt, testerIds:earlyUsers.map(u=>u.id), managerIds:[users[0].id],
  draft:{...annual,form:{...annual.form,ID:crypto.randomUUID()}}, registrationEntries:[{name:'不應複製'}] }
async function openSource() {
  const api = await setup([],false,templateSource)
  api.query.mockResolvedValue({rows:[templateSource],window:sourceWindow,globalAdmin:true})
  Object.assign(vi.mocked(useAuth)().api,{getMembershipDirectoryUser:vi.fn(async (id:string) =>
    [...earlyUsers,...users].find(u=>u.id===id))})
  await click('返回排程')
  await screen.findByRole('button', { name: '更多' })
  return api
}

it('previews a fresh paused annual event with four early members, no legacy reviewers and no prior records', async () => {
  const api=await openSource()
  await click('另建新場次')
  expect(await screen.findByText('提前報名名單（4）')).toBeVisible()
  expect(screen.queryByText(/一般審核人員/)).toBeNull()
  expect(screen.getByLabelText('暫停收件')).toBeDisabled()
  expect(screen.getByLabelText('暫停收件')).toBeChecked()
  expect(screen.queryByText('載入年會預設')).toBeNull()
  const cutoff = screen.getByLabelText('截止時間（不含此時刻）')
  expect(cutoff).toBeEnabled()
  expect(cutoff).toHaveValue('2027-01-01T00:00')
  fireEvent.change(cutoff, { target:{value:'2026-12-31T00:00'} })
  expect(screen.getByText(/最後可報名時間/)).toHaveTextContent('2026/12/30 23:59:59')
  await waitFor(()=>expect(screen.getByText('預覽排程')).toBeEnabled())
  await click('預覽排程')
  await screen.findByText('確認建立新場次')
  expect(screen.getByText(/最後可報名時間/)).toHaveTextContent('2026/12/30 23:59:59')
  expect(api.save).not.toHaveBeenCalled()
  const body = api.preview.mock.calls[0][0]
  expect(body).toEqual({eventId:expect.any(String),title:event.title,opensAt:event.opensAt,closesAt:'2026-12-31T00:00:00+08:00',
    startsAt:sourceWindow.startsAt,endsAt:event.endsAt,paused:true,testerIds:sourceWindow.testerIds,managerIds:[],draft:annual})
  expect(body.eventId).not.toBe(event.eventId)
  expect(document.body.textContent).not.toContain('不應複製')
  const eventVersion=crypto.randomUUID()
  api.save.mockImplementationOnce(async input=>({...input,eventVersion,liveCount:0}))
  api.query.mockResolvedValueOnce({rows:[templateSource],window:sourceWindow,globalAdmin:true})
    .mockResolvedValue({rows:[templateSource,{...templateSource,...body,eventVersion,liveCount:0}],globalAdmin:true})
  await click('確認建立新場次')
  await screen.findByText(/已另建/)
  expect(api.save.mock.calls[0][0]).toEqual(body)
  expect(api.save).toHaveBeenCalledTimes(1)
  const ranges = await screen.findAllByTitle(/最後可報名時間/)
  expect(ranges).toHaveLength(2)
  const [original, created] = ranges
  expect(original.getAttribute('title')).toMatch(/2026\/12\/31\s+23:59:59/)
  expect(created.getAttribute('title')).toMatch(/2026\/12\/30\s+23:59:59/)
  const moreButtons = screen.getAllByRole('button', { name: '更多' })
  fireEvent.click(moreButtons[1])
  fireEvent.click(await screen.findByRole('menuitem', { name: '場次綁定資訊' }))
  expect(await screen.findByText(body.eventId)).toBeInTheDocument()
  expect(screen.getByText(eventVersion)).toBeInTheDocument()
  expect(api.reset).not.toHaveBeenCalled()
})

it('discards copied people if the source authority is revoked before confirmation', async () => {
  const api=await openSource()
  await click('另建新場次')
  await waitFor(()=>expect(screen.getByText('預覽排程')).toBeEnabled())
  await click('預覽排程')
  await screen.findByText('確認建立新場次')
  api.query.mockResolvedValue({rows:[{...templateSource,globalAdmin:false,eventAdmin:true,assignmentId}]})
  await click('確認建立新場次')
  await screen.findByText(/已清除/)
  expect(document.body.textContent).not.toContain('early0@example.org')
  expect(screen.queryByText('另建新場次')).toBeNull()
  expect(api.save).not.toHaveBeenCalled()
})

it('never imports a different source version into the new annual event', async () => {
  const api=await openSource()
  api.query.mockResolvedValueOnce({rows:[templateSource],window:{...sourceWindow,eventVersion:crypto.randomUUID()}})
  await click('另建新場次')
  await screen.findByText(/無法核對最新排程/)
  expect(document.body.textContent).not.toContain('early0@example.org')
  expect(api.preview).not.toHaveBeenCalled()
  expect(api.save).not.toHaveBeenCalled()
})

it('hides early membership for ordinary events without changing other settings', async () => {
  const api=await setup([],false,{...event,annual:false,officeTables:false})
  const ordinary={...event,annual:false,officeTables:false}
  api.query.mockResolvedValue({rows:[ordinary],window:{...ordinary,draft:{...annual,annual:false,form:{...annual.form,ID:crypto.randomUUID()}},
    testerIds:[users[1].id],managerIds:[]}})
  expect(screen.queryByText('另建新場次')).toBeNull()
  await click('更改排程與人員')
  await screen.findByText('一般審核人員（0）')
  expect(screen.queryByText(/提前報名/)).toBeNull()
  expect(screen.queryByLabelText('搜尋提前報名名單')).toBeNull()
  await click('預覽排程')
  await click('確認套用排程')
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
  expect(api.save.mock.calls[0][0]).toMatchObject({eventId:event.eventId,testerIds:[users[1].id]})
})

it.each(['姓名', '中文姓名'])('shows a neutral name header for %s and keeps generated answers out of roster search', async (header) => {
  const api = await setup(['logistics'], true)
  const code = row.entryId.slice(0, 8).toUpperCase() + '-01'
  api.officeView.mockResolvedValueOnce({
    ...event, view:'roster', until:new Date(Date.now()+60000).toISOString(),
    headers:['報名編號',header,'報名狀態','購票方式','目前補件狀態','家庭同行','首次參加','手機','Email','性別','生日','送件時間（台灣）','報名時回答（護照效期）','報名時回答（英文姓名）'],
    rows:[[code,'合成甲','已核准','請辦公室協助訂票','資料已齊，待同工核對','否','是','0900000000','test@example.org','女','2000-01-01','2026-12-20 12:00','還沒確認','我知道，訂票前會再次核對。']],
    emergencyContacts:{[code]:{name:'合成聯絡人',phone:'0912345678'}},
    stays:{[code]:{entryId:row.entryId,choice:'office'}},
  })
  await screen.findByText('合成甲')
  expect(screen.getAllByRole('columnheader').map(h => h.textContent?.replace('↕', ''))).toEqual([
    '姓名','報名編號','報名狀態','購票方式','護照狀態','住宿','處理',
  ])
  expect(screen.getByText('資料已齊，待同工核對')).toBeVisible()
  expect(screen.getByText('教會協助')).toBeVisible()
  expect(screen.queryByText('test@example.org')).toBeNull()
  expect(document.body.textContent).not.toMatch(/合成聯絡人|0912345678/)
  await click('詳細資料')
  expect(await screen.findByText('合成聯絡人')).toBeVisible()
  expect(screen.getByText('0912345678')).toBeVisible()
  expect(await screen.findByText('test@example.org')).toBeVisible()
  expect(document.body.textContent).not.toMatch(/報名時回答|還沒確認|訂票前會再次核對/)
  const field = screen.getByLabelText('搜尋本表')
  fireEvent.change(field, {target:{value:'還沒確認'}})
  await screen.findByText('沒有符合的資料')
  fireEvent.change(field, {target:{value:'test@example.org'}})
  await screen.findByText('合成甲')
  expect(screen.queryByText('test@example.org')).toBeNull()
  expect(api.officeView).toHaveBeenCalledTimes(1)
})

it('keeps issued bookings in the review filter and confirms the exact flight request', async () => {
  const api = await setup(['logistics'], true)
  const code = row.entryId.slice(0, 8).toUpperCase() + '-01'
  const subjectId=crypto.randomUUID()
  const target = '從海外飛行（請洽辦公室）'
  api.officeView.mockResolvedValueOnce({
    ...event, view: 'roster', until: new Date(Date.now() + 60000).toISOString(),
    headers: Array(14).fill('欄位'),
    rows: [[code, '家人', '已核准', '請辦公室協助訂票', '已出票，需追蹤', ...Array(9).fill('-')]],
    stays: { [code]: { entryId: row.entryId, choice: 'office' } },
    participantRefs:{[code]:{entryId:row.entryId,subjectId}},
    flightRequests: { [code]: target },
  })
  await click('篩選與排序')
  fireEvent.click(await screen.findByRole('button', { name: '待審 1' }))
  expect(screen.getByText(/已出票，需追蹤/)).toHaveTextContent('申請改為 海外')
  expect(screen.queryByText(/請洽辦公室/)).toBeNull()
  const participants = [{
    position: 1, state: 'active', choice: 'office', ticketChange: 'pending',
    subjectId, revision: crypto.randomUUID(),
    pendingFlightOptionId: 'e6ff075c-7b52-45d3-a4fd-1459ff25c19b',
  }]
  const original = { ...row, mode: 'live', state: 'confirmed', participants }
  api.desk.mockResolvedValueOnce({ rows: [original], total: 1 })
  fireEvent.click(screen.getByRole('button', { name: '查看整筆報名' }))
  fireEvent.click(await screen.findByRole('button', { name: '核准更改機票安排為海外' }))
  expect(screen.getByText(/確定核准/)).toHaveTextContent('更改機票安排為海外')
})

const policyEvent = { ...templateSource, officeTables: false, phase: 'open' }
const scope = { eventId: event.eventId, eventVersion: event.eventVersion, authorityId: officeAuthority }
const child: RegistrationGuestType = {
  typeId:'child', labels:{'zh-Hant':'孩子'}, rule:'ageBased', enabled:true, sortOrder:0, maxPerEntry:0, remindMembership:false,
}
const elder: RegistrationGuestType = { ...child, typeId:'elder', labels:{'zh-Hant':'長輩'}, rule:'adultOnly', sortOrder:1 }
const policy = { ...scope, revision:crypto.randomUUID(), types:[child,elder], liveCount:17 }
const previewId = crypto.randomUUID()

async function editGuests(types = policy.types) {
  const api = await setup([],false,policyEvent)
  api.guestPolicy.mockResolvedValueOnce({...policy,types})
  await click('家屬代報設定')
  await screen.findByRole('group',{name:'孩子'})
  expect(api.guestPolicy).toHaveBeenCalledWith({...scope,action:'query'},expect.any(AbortSignal))
  return api
}

it.each([
  { ...policyEvent, globalAdmin:false, eventAdmin:true },
  { ...policyEvent, annual:false },
  { ...policyEvent, stayLocked:undefined, stayEnabled:false },
  { ...policyEvent, authorityId:'invalid' },
])('hides guest policy outside current global protected annual authority', async summary => {
  const api = await setup([],false,summary)
  await screen.findByText('正式共 1 筆')
  expect(screen.queryByText('家屬代報設定')).toBeNull()
  expect(api.guestPolicy).not.toHaveBeenCalled()
})

it('previews and applies a guest policy reminder on an open event without writing a schedule', async () => {
  const api = await editGuests()
  const types = [{...child, remindMembership:true},elder]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId})
    .mockResolvedValueOnce({...policy,types,revision:crypto.randomUUID()})
  const fields = within(screen.getByRole('group',{name:'孩子'}))
  expect(fields.getByLabelText('行為規則')).toBeDisabled()
  fireEvent.click(fields.getByLabelText('提醒辦會員'))
  await click('預覽家屬設定')
  expect(await screen.findByText(/提醒辦會員：關 → 開/)).toBeVisible()
  expect(screen.getByText(/測試場次.*17/)).toBeVisible()
  expect(screen.getByText(/不影響既有報名/)).toBeVisible()
  const expected = {...scope,expectedPolicyRevision:policy.revision,types}
  expect(api.guestPolicy.mock.calls[1][0]).toEqual({...expected,action:'preview'})
  expect(api.guestPolicy).toHaveBeenCalledTimes(2)
  await click('確認套用家屬設定')
  await screen.findByText('已更新本場家屬代報設定。')
  expect(api.guestPolicy.mock.calls[2][0]).toEqual({...expected,action:'apply',previewId})
  expect(api.preview).not.toHaveBeenCalled()
  expect(api.save).not.toHaveBeenCalled()
})

it('adds disabled custom guest policy types with multilingual labels, limits, stable server IDs and order', async () => {
  const api = await editGuests()
  await click('新增類型')
  const fields = within(screen.getByRole('group',{name:'新類型'}))
  expect(fields.getByLabelText('允許代報')).not.toBeChecked()
  const change = (name:string,value:string) => fireEvent.change(fields.getByLabelText(name),{target:{value}})
  change('繁體中文','配偶')
  expect(screen.getByRole('button',{name:'預覽家屬設定'})).toBeDisabled()
  change('繁體中文','親友')
  change('英文','Friend')
  change('順序','0')
  change('每筆上限','2')
  change('行為規則','ageBased')
  const custom = {...child, typeId:'', labels:{'zh-Hant':'親友',en:'Friend'}, maxPerEntry:2, enabled:false}
  const types = [child,{...custom,typeId:crypto.randomUUID()},elder]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId})
    .mockResolvedValueOnce({...policy,types,revision:crypto.randomUUID()})
  await click('預覽家屬設定')
  expect(await screen.findByText(/Friend/)).toBeVisible()
  expect(api.guestPolicy.mock.calls[1][0].types[2]).toEqual(custom)
  await click('確認套用家屬設定')
  await screen.findByText('已更新本場家屬代報設定。')
  expect(api.guestPolicy.mock.calls[2][0].types).toEqual(types)
  expect(within(screen.getByRole('group',{name:'親友'})).getByLabelText('行為規則')).toBeDisabled()
})

it.each([new OperationsApiError(409,'conflict'),new Error('offline')])('rereads guest policy after conflict or lost apply without repeating the write',async error=>{
  const api = await editGuests()
  const types = [{...child,enabled:false},elder]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId}).mockRejectedValueOnce(error)
    .mockResolvedValueOnce({...policy,revision:crypto.randomUUID()})
  fireEvent.click(within(screen.getByRole('group',{name:'孩子'})).getByLabelText('允許代報'))
  await click('預覽家屬設定')
  await click('確認套用家屬設定')
  await screen.findByText(/已重新查詢/)
  expect(api.guestPolicy.mock.calls.map(([input])=>input.action)).toEqual(['query','preview','apply','query'])
  expect(screen.queryByText('確認套用家屬設定')).toBeNull()
  expect(within(screen.getByRole('group',{name:'孩子'})).getByLabelText('允許代報')).toBeChecked()
})

it('clears guest policy and roster immediately on authority denial',async()=>{
  const api = await editGuests()
  api.guestPolicy.mockRejectedValueOnce(new OperationsApiError(403,'forbidden'))
  fireEvent.click(within(screen.getByRole('group',{name:'孩子'})).getByLabelText('允許代報'))
  await click('預覽家屬設定')
  await screen.findByText(/無法確認本場最新權限/)
  expect(screen.queryByText('孩子')).toBeNull()
  expect(screen.queryByText('合成資料')).toBeNull()
})

it.each([
  { eventId:crypto.randomUUID() },
  { revision:crypto.randomUUID() },
  { types:[child,elder] },
  { previewId:undefined },
])('rejects mismatched guest policy receipts before confirmation',async change=>{
  const api = await editGuests()
  const types = [{...child,enabled:false},elder]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId,...change})
  fireEvent.click(within(screen.getByRole('group',{name:'孩子'})).getByLabelText('允許代報'))
  await click('預覽家屬設定')
  await screen.findByText(/無法核對預覽/)
  expect(screen.queryByText('確認套用家屬設定')).toBeNull()
  expect(api.guestPolicy).toHaveBeenCalledTimes(2)
})

it('aborts a late guest policy apply when leaving the desk',async()=>{
  const api = await editGuests()
  const types = [{...child,enabled:false},elder]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId}).mockImplementationOnce(()=>new Promise(()=>{}))
  fireEvent.click(within(screen.getByRole('group',{name:'孩子'})).getByLabelText('允許代報'))
  await click('預覽家屬設定')
  await click('確認套用家屬設定')
  fireEvent(window,new Event('pagehide'))
  expect(api.guestPolicy.mock.calls[2][1].aborted).toBe(true)
  expect(screen.queryByText('確認套用家屬設定')).toBeNull()
})

it('hides guest policy with a legacy operations client while keeping the desk available',async()=>{
  await setup([], false, policyEvent, { supportsGuestPolicy: false })
  await screen.findByText('正式共 1 筆')
  expect(screen.queryByText('家屬代報設定')).toBeNull()
})

function background() {
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
  fireEvent(window, new Event('pageshow'))
}
function change(field: string, value: string) {
  fireEvent.change(screen.getByLabelText(field), { target: { value } })
}

it.each([899999, 900000, 900001])('expires the first interruption after 15 minutes, elapsed %d ms', async elapsed => {
  const api = await setup()
  await click('建立排程')
  change('活動名稱', '暫存資料')
  change('活動結束時間', '')
  const start = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
  try {
    fireEvent(window, new Event('pagehide'))
    clock.mockReturnValue(start + 300000)
    fireEvent(window, new Event('pagehide'))
    clock.mockReturnValue(start + elapsed)
    fireEvent(window, new Event('pageshow'))
    fireEvent(window, new Event('pageshow'))
    if (elapsed < 900000) {
      await screen.findByText('已恢復未儲存的修改')
      expect(screen.getByLabelText('活動結束時間')).toHaveValue('')
      expect(screen.getByLabelText('活動名稱')).toHaveValue('暫存資料')
      clock.mockReturnValue(start + 1800000)
      background()
      await screen.findByText('已恢復未儲存的修改')
    } else {
      await screen.findByText(/15 分鐘/)
      expect(screen.queryByDisplayValue('暫存資料')).toBeNull()
    }
    expect(api.save).not.toHaveBeenCalled()
  } finally { clock.mockRestore() }
})

it('retries a transient failure without extending expiry or revealing stale content during a delayed response', async () => {
  const api = await setup()
  await click('建立排程')
  change('活動名稱', '必須隱藏')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
  try {
    api.query.mockRejectedValueOnce(Error())
    background()
    await screen.findByText(/無法核對最新排程/)
    expect(document.body.textContent).not.toContain('必須隱藏')
    let resolve!: (value: unknown) => void
    api.query.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    clock.mockReturnValue(900000)
    await click('重新載入')
    await waitFor(() => expect(api.query).toHaveBeenCalledTimes(3))
    clock.mockReturnValue(901000)
    resolve({rows:[]})
    await screen.findByText(/15 分鐘/)
    expect(screen.queryByLabelText('活動名稱')).toBeNull()
  } finally { clock.mockRestore() }
})

it.each([
  {controlVersion: crypto.randomUUID()}, {controlVersion: undefined},
  {authorityId: officeAuthority, officeTables:false, stayLocked:false},
  {eventVersion:crypto.randomUUID()}, {archived:true},
])('discards edits after the summary or access changed (%o)', async update => {
  const api = await setup()
  await click('更改排程與人員')
  fireEvent.click(await screen.findByLabelText('暫停收件'))
  api.query.mockResolvedValue({rows:[{...event,...update}],window:{...event,draft:annual,testerIds:[],managerIds:[]}})
  background()
  await screen.findByText(/已清除暫存/)
  expect(screen.queryByLabelText('暫停收件')).toBeNull()
  expect(api.save).not.toHaveBeenCalled()
})

it('re-resolves only visible accounts and keeps hidden ordinary early members from the latest window', async () => {
  const ordinary = {...event, annual:false, officeTables:false}
  const api = await setup([],false,ordinary)
  const draft = {...annual,annual:false}
  const lookup = vi.fn(async (id:string) => users.find(user => user.id === id))
  Object.assign(vi.mocked(useAuth)().api,{getMembershipDirectoryUser:lookup})
  api.query.mockResolvedValue({rows:[ordinary],window:{...ordinary,draft,testerIds:[users[1].id],managerIds:[users[0].id]}})
  await click('更改排程與人員')
  await click('移除')
  change('搜尋一般審核人員','同名')
  await click('加入一般審核人員 two@example.org')
  lookup.mockClear()
  api.query.mockResolvedValue({rows:[ordinary],window:{...ordinary,draft,testerIds:[users[0].id],managerIds:[users[0].id]}})
  background()
  await screen.findByText('已恢復未儲存的修改')
  expect(lookup.mock.calls.map(([id]) => id)).toEqual([users[1].id])
  expect(screen.queryByText(/one@example.org/)).toBeNull()
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  expect(api.preview.mock.calls[0][0]).toMatchObject({testerIds:[users[0].id],managerIds:[users[1].id]})
})

it('keeps the copied target and people changes but starts over at preview with a fresh template', async () => {
  const api = await openSource()
  await click('另建新場次')
  await screen.findByText('提前報名名單（4）')
  fireEvent.click(screen.getAllByRole('button',{name:'移除'})[0])
  change('活動名稱', '新年會')
  await click('預覽排程')
  await screen.findByText('確認建立新場次')
  background()
  await screen.findByText('已恢復未儲存的修改')
  expect(screen.getByLabelText('活動名稱')).toHaveValue('新年會')
  expect(screen.queryByText(/early0@example/)).toBeNull()
  expect(screen.getByText('提前報名名單（3）')).toBeVisible()
  expect(screen.queryByText('確認建立新場次')).toBeNull()
  await click('預覽排程')
  await screen.findByText('確認建立新場次')
  expect(api.preview.mock.calls[1][0]).toEqual(api.preview.mock.calls[0][0])
  expect(api.save).not.toHaveBeenCalled()
})

it('cancels the remaining directory lookups on forbidden, clears names and drops the draft', async () => {
  const api = await openSource()
  await click('另建新場次')
  await screen.findByText('提前報名名單（4）')
  change('活動名稱','不再顯示')
  const lookup = vi.fn().mockRejectedValueOnce({status:403}).mockImplementation(() => new Promise(() => {}))
  Object.assign(vi.mocked(useAuth)().api, {getMembershipDirectoryUser:lookup})
  background()
  await screen.findByText(/無法確認會員目錄權限/)
  expect(lookup).toHaveBeenCalledTimes(4)
  expect(lookup.mock.calls[1][1].aborted).toBe(true)
  expect(document.body.textContent).not.toMatch(/@example|不再顯示/)
  expect(api.save).not.toHaveBeenCalled()
})

it('preserves unresolved IDs as explicit choices and prevents preview until corrected', async () => {
  await openSource()
  await click('另建新場次')
  await screen.findByText('提前報名名單（4）')
  change('活動名稱','待核對')
  Object.assign(vi.mocked(useAuth)().api,{getMembershipDirectoryUser:vi.fn().mockRejectedValue({status:404})})
  background()
  await screen.findByText(/請移除無法辨識的帳號/)
  expect(screen.getByText('提前報名名單（4）')).toBeVisible()
  expect(screen.getByText('預覽排程')).toBeDisabled()
  expect(screen.queryByText('已恢復未儲存的修改')).toBeNull()
})

function registrations() {
  const api = vi.mocked(useAuth)().operationsApi
  if (!('registrations' in api)) throw Error('missing test API')
  return api.registrations
}

it('keeps the last complete program when another import is interrupted, even after the source leaves the page', async () => {
  await setup()
  const client = registrations()
  const query = vi.mocked(client.manageRegistrationProgram)
  const program = { eventVersion:event.eventVersion, revision:crypto.randomUUID(),
    draft:{...annual, annual:false, form:{...annual.form,ID:crypto.randomUUID()}} } as Awaited<ReturnType<typeof query>>
  query.mockResolvedValue(program)
  await click('建立排程')
  await click(/^匯入 /)
  fireEvent.click(await screen.findByLabelText('暫停收件'))
  change('活動名稱','保留原活動')
  change('全面開放時間','2026-12-02T02:00')
  let resolve!: (value: typeof program) => void
  query.mockImplementationOnce(() => new Promise(done => {resolve = done}))
  await click(/^匯入 /)
  vi.mocked(client.queryRegistrationEvents).mockResolvedValueOnce({rows:[],total:0,intakeEnabled:false,maxRetentionDays:0})
  background()
  await screen.findByText(/上次匯入中斷/)
  expect(query.mock.calls[1][2]?.aborted).toBe(true)
  expect(query).toHaveBeenLastCalledWith(event.eventId,{action:'query',eventVersion:event.eventVersion},expect.any(AbortSignal))
  await act(async () => resolve({...program,revision:crypto.randomUUID(),draft:{...program.draft!,annual:true}}))
  expect(screen.getByLabelText('活動名稱')).toHaveValue('保留原活動')
  expect(screen.getByLabelText('全面開放時間')).toHaveValue('2026-12-02T02:00')
  expect(screen.getByLabelText('截止時間（不含此時刻）')).toHaveValue('')
  expect(screen.getByLabelText('暫停收件')).toBeChecked()
  expect(screen.getByLabelText('暫停收件')).toBeEnabled()
  expect(screen.queryByText('已恢復未儲存的修改')).toBeNull()
  await click('載入年會預設')
  background()
  await screen.findByText('已恢復未儲存的修改')
  expect(query).toHaveBeenCalledTimes(3)
  expect(screen.getByLabelText('暫停收件')).toBeDisabled()
  expect(screen.getByLabelText('活動名稱')).toHaveValue('2027 馬來西亞宣教年會')
})

it('drops an imported schedule if the program revision changes independently', async () => {
  const api = await setup()
  const query = vi.mocked(registrations().manageRegistrationProgram)
  await click('建立排程')
  await click(/^匯入 /)
  await screen.findByText(/已匯入活動草稿/)
  query.mockResolvedValueOnce({eventVersion:event.eventVersion,revision:crypto.randomUUID(),draft:annual} as Awaited<ReturnType<typeof query>>)
  background()
  await screen.findByText(/已清除暫存/)
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
  expect(api.save).not.toHaveBeenCalled()
})

it('shows the same form questions sent to save if an annual response includes different questions', async () => {
  const api = await setup()
  const changed = structuredClone(annual)
  changed.form.Pages[0].Questions[0].Label = '未送出題目'
  api.preview.mockImplementationOnce(async input => ({window:{...input,draft:changed},phase:'paused',liveCount:0,trialCount:0}))
  await click('建立排程')
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  expect(screen.getByText(/^會員姓名/)).toBeVisible()
  expect(screen.queryByText(/未送出題目/)).toBeNull()
  await click('確認套用排程')
  await screen.findByText(/已套用/)
  expect(api.save.mock.calls[0][0].draft).toEqual(annual)
})

it('stops restoring a preset when its target exists and does not create a replacement', async () => {
  const api = await setup()
  await click('建立排程')
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  const target = api.preview.mock.calls[0][0].eventId
  api.query.mockResolvedValueOnce({rows:[{...event,eventId:target}]})
  background()
  await screen.findByText(/新場次編號已存在/)
  expect(api.save).not.toHaveBeenCalled()
  expect(api.preview).toHaveBeenCalledTimes(1)
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
})

it('retains an acknowledged save after list failure, retries only the query and never restores the editor', async () => {
  const api = await setup()
  await click('建立排程')
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  api.query.mockRejectedValueOnce(Error())
  await click('確認套用排程')
  await screen.findByText(/無法核對最新排程/)
  expect(screen.getByText(/已套用「/)).toBeVisible()
  await click('重新載入')
  await screen.findByText('建立排程')
  expect(screen.getByText(/已套用「/)).toBeVisible()
  background()
  await screen.findByText('建立排程')
  expect(screen.queryByLabelText('活動名稱')).toBeNull()
  expect(api.save).toHaveBeenCalledTimes(1)
})

it('treats even an existing new target as uncertain until the operator reviews it and keeps other events usable', async () => {
  const api = await setup()
  await click('建立排程')
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  const target = api.preview.mock.calls[0][0].eventId
  api.save.mockRejectedValueOnce(Error())
  api.query.mockResolvedValue({rows:[{...event,eventId:target,title:'同名新場次'},event]})
  await click('確認套用排程')
  await screen.findByText('同名新場次')
  expect(screen.getByText(/無法確認上次套用結果/)).toBeVisible()
  expect(screen.queryByText('更改排程與人員')).toBeNull()
  expect(screen.queryByText(event.title)).toBeNull()
  await click('查看全部排程')
  await screen.findByText(event.title)
  expect(screen.getAllByRole('button', { name: '更多' })).toHaveLength(1)
  expect(api.save).toHaveBeenCalledTimes(1)
})

it.each([899999, 900000])('keeps the original draft deadline after reviewing another pending target at %d ms', async elapsed => {
  const api = await setup()
  await click('建立排程')
  await click('預覽排程')
  await screen.findByText('確認套用排程')
  const target = api.preview.mock.calls[0][0].eventId
  api.save.mockRejectedValueOnce(Error())
  api.query.mockResolvedValue({
    rows:[{...event,eventId:target,title:'待核對場次'},event],
    window:{...event,draft:annual,testerIds:[],managerIds:[]},
  })
  await click('確認套用排程')
  await click('查看全部排程')
  await click('更改排程與人員')
  fireEvent.click(await screen.findByLabelText('暫停收件'))
  const overview = vi.mocked(registrations().queryRegistrationEvents)
  overview.mockClear()
  const start = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
  try {
    background()
    await screen.findByText('待核對場次')
    expect(screen.queryByLabelText('暫停收件')).toBeNull()
    expect(api.query).toHaveBeenLastCalledWith({eventId:target},expect.any(AbortSignal))
    await click(/管理名單/)
    await screen.findByText('待核對場次 · 正式名單')
    clock.mockReturnValue(start + 600000)
    await click('返回排程')
    await screen.findByText('待核對場次')
    expect(api.query).toHaveBeenLastCalledWith({eventId:target},expect.any(AbortSignal))
    expect(overview).not.toHaveBeenCalled()
    clock.mockReturnValue(start + elapsed)
    await click('繼續編輯其他排程')
    if (elapsed < 900000) {
      await screen.findByText('已恢復未儲存的修改')
      expect(screen.getByLabelText('暫停收件')).toBeChecked()
      expect(screen.getByLabelText('活動名稱')).toHaveValue(event.title)
    } else {
      await screen.findByText(/15 分鐘/)
      expect(screen.queryByLabelText('活動名稱')).toBeNull()
    }
    expect(api.save).toHaveBeenCalledTimes(1)
  } finally { clock.mockRestore() }
})

it.each(['interrupted', 'imported'])('reopens import choices independently for an admin returning from the overview (%s)', async stage => {
  const api = await setup([], false, event, { admin: true })
  const client = registrations()
  const choices = vi.mocked(client.queryRegistrationEvents)
  const program = vi.mocked(client.manageRegistrationProgram)
  await click('建立排程')
  if (stage === 'interrupted') {
    change('活動名稱','保留上次完整設定')
    program.mockImplementationOnce(() => new Promise(() => {}))
    await click(/^匯入 /)
  } else {
    await click(/^匯入 /)
    await screen.findByText(/已匯入活動草稿/)
    change('活動名稱','保留上次完整設定')
  }
  choices.mockClear().mockRejectedValueOnce(Error('overview temporarily unavailable'))
  background()
  await screen.findByText(/無法讀取可匯入的活動/)
  expect(screen.getByLabelText('活動名稱')).toHaveValue('保留上次完整設定')
  if (stage === 'interrupted') {
    expect(screen.getByText(/上次匯入中斷/)).toBeVisible()
    expect(program.mock.calls[0][2]?.aborted).toBe(true)
  }
  await click('重新讀取可匯入的活動')
  await screen.findByRole('button',{name:/^匯入 /})
  expect(choices).toHaveBeenCalledTimes(2)
  expect(choices).toHaveBeenLastCalledWith({page:1,pageSize:10},expect.any(AbortSignal))
  expect(screen.getByLabelText('活動名稱')).toHaveValue('保留上次完整設定')
  await click(/^匯入 /)
  await screen.findByText(/已匯入活動草稿/)
  expect(screen.getByLabelText('全面開放時間')).toHaveValue('')
  expect(api.save).not.toHaveBeenCalled()
})

it('times out the initial identity check on resume and permits retry without waiting for late responses', async () => {
  const api = await setup()
  await click('建立排程')
  change('活動名稱', '授權重驗中隱藏')
  const auth = vi.mocked(useAuth)()
  const refresh = vi.mocked(auth.refreshProfile)
  let finish!: (value: NonNullable<typeof auth.profile>) => void
  refresh.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  fireEvent(window, new Event('pagehide'))
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']})
  try {
    fireEvent(window, new Event('pageshow'))
    const signal = refresh.mock.calls.at(-1)?.[0]
    await act(async () => { await vi.advanceTimersByTimeAsync(10001) })
    expect(signal?.aborted).toBe(true)
    expect(screen.getByText(/無法確認身分或取得活動/)).toBeVisible()
    expect(screen.queryByLabelText('活動名稱')).toBeNull()
  } finally { vi.useRealTimers() }
  await click('重新載入')
  await screen.findByText('已恢復未儲存的修改')
  await act(async () => finish({...auth.profile!, id:'other'}))
  expect(screen.getByLabelText('活動名稱')).toHaveValue('授權重驗中隱藏')
  expect(api.save).not.toHaveBeenCalled()
})

it('keeps the aggregate preview separate from pending schedule checks and navigation', async () => {
  const memory = new WindowMemory()
  memory.pending.set(event.eventId, event.eventVersion)
  const route = { current: { desk: 'previous' } }
  const api = { query: vi.fn().mockResolvedValue({ rows: [] }) }
  const props = { api, route, memory } as unknown as WindowProps
  const router = createMemoryRouter([{ path: '/', element: <RegistrationWindows {...props} /> }],
    { initialEntries: ['/?view=alignment'] })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('目前沒有可預覽的場次。')).toBeVisible()
  expect(api.query.mock.calls[0][0]).toEqual({})
  expect(route.current).toEqual({ desk: 'previous' })
  expect(memory.pending.get(event.eventId)).toBe(event.eventVersion)
  await act(async () => { await router.navigate('/') })
  expect(await screen.findByText('待核對排程')).toBeVisible()
  expect(api.query.mock.calls.at(-1)?.[0]).toEqual({ eventId: event.eventId })
})

const spouse: RegistrationGuestType = {
  ...elder, typeId:'spouse', labels:{'zh-Hant':'配偶',en:'Spouse'}, sortOrder:2,
  enabled:false, maxPerEntry:1, remindMembership:true,
}

it('limits the spouse guest policy to one adult, with a separate reminder and explicit event preview',async()=>{
  const api = await editGuests([child,elder,spouse])
  const fields = within(screen.getByRole('group',{name:'配偶'}))
  expect(fields.getByLabelText('允許代報')).not.toBeChecked()
  expect(fields.getByLabelText('提醒辦會員')).toBeChecked()
  expect(fields.getByLabelText('行為規則')).toHaveValue('adultOnly')
  expect(fields.getByLabelText('行為規則')).toBeDisabled()
  expect(fields.getByLabelText('每筆上限')).toHaveValue(1)
  expect(fields.getByLabelText('每筆上限')).toBeDisabled()
  const types = [child,elder,{...spouse,enabled:true}]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId})
    .mockResolvedValueOnce({...policy,types,revision:crypto.randomUUID()})
  fireEvent.click(fields.getByLabelText('允許代報'))
  await click('預覽家屬設定')
  await screen.findByRole('button',{name:'確認套用家屬設定'})
  expect(screen.getByText(/配偶限成年，每筆最多 1 位/)).toBeVisible()
  expect(screen.getByText(/僅適用「測試場次」/)).toBeVisible()
  expect(screen.getByText('允許代報：關 → 開')).toBeVisible()
  expect(api.guestPolicy).toHaveBeenCalledTimes(2)
  await click('確認套用家屬設定')
  await screen.findByText('已更新本場家屬代報設定。')
  expect(api.guestPolicy.mock.calls[2][0].types).toEqual(types)
  expect(api.save).not.toHaveBeenCalled()
})

it.each([
  {remindMembership:false},
  {enabled:false},
])('independently disables the spouse reminder or admission in the guest policy',async change=>{
  const api = await editGuests([child,elder,{...spouse,enabled:true}])
  const fields = within(screen.getByRole('group',{name:'配偶'}))
  const types = [child,elder,{...spouse,enabled:true,...change}]
  api.guestPolicy.mockResolvedValueOnce({...policy,types,previewId})
    .mockResolvedValueOnce({...policy,types,revision:crypto.randomUUID()})
  fireEvent.click(fields.getByLabelText('enabled' in change ? '允許代報' : '提醒辦會員'))
  await click('預覽家屬設定')
  await click('確認套用家屬設定')
  await screen.findByText('已更新本場家屬代報設定。')
  expect(api.guestPolicy.mock.calls[2][0].types).toEqual(types)
})

it.each([{maxPerEntry:0},{maxPerEntry:2},{rule:'ageBased'}])('rejects a weakened spouse guest policy',async change=>{
  const api = await setup([],false,policyEvent)
  api.guestPolicy.mockResolvedValueOnce({...policy,types:[child,elder,{...spouse,...change}]})
  await click('家屬代報設定')
  await screen.findByText(/無法讀取本場設定/)
  expect(screen.queryByText('預覽家屬設定')).toBeNull()
})

it('opens 費用 from the verified annual roster with code-matched aliases, never carrying a passport or contact fields',async()=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:true}
  const api=await setup(['logistics','finance'],false,summary)
  const {scope,view,people}=fixture()
  const feeRead=vi.fn().mockResolvedValue(view)
  const auth=vi.mocked(useAuth).mock.results.at(-1)!.value
  auth.operationsApi.registrations.queryRegistrationFees=feeRead
  api.officeView.mockResolvedValue({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),rows:[[people[0],'合成甲','已核准','自行安排','不適用',...Array(9).fill('不應顯示的聯絡值')]]})
  const nav=await screen.findByRole('navigation',{name:'報名作業'})
  const link=within(nav).getByRole('button',{name:'費用'})
  const current={...summary,authorityId:officeAuthority}
  api.query.mockImplementation(async body=>body.annualSettlement?{
    items:[{...scope,eventId:event.eventId,eventVersion:event.eventVersion}]}:{rows:[current]})
  fireEvent.click(link)
  expect(await screen.findByText('合成甲 · ABCD1234-01')).toBeVisible()
  expect(screen.queryByText(/不應顯示的聯絡值/)).toBeNull()
  expect(api.officeView.mock.calls.every(([body])=>body.view==='roster')).toBe(true)
  expect(feeRead.mock.calls[0][1]).toEqual({annualSettlement:true,eventVersion:event.eventVersion})
  expect(screen.queryByRole('button',{name:'登記購票'})).toBeNull()
  await click('返回年會費用')
  await click('費用')
  expect(await screen.findByText('逐人明細')).toBeVisible()
  expect(screen.queryByText(/合成甲/)).toBeNull()
})

it('keeps the finance-only event index independent of ended rosters and fails closed against a legacy server',async()=>{
  const api=await setup(['finance'])
  api.query.mockResolvedValue({rows:[]})
  await click('年會費用')
  expect(await screen.findByText(/無法確認費用場次/)).toBeVisible()
  expect(api.query).toHaveBeenCalledWith({annualSettlement:true},expect.anything())
  expect(api.desk).not.toHaveBeenCalled()
  expect(api.officeView).not.toHaveBeenCalled()
})

it('does not open the retired ticket-only assignment returned by an older server',async()=>{
  const former={...event,ticketOperator:true,assignmentId,authorityId:officeAuthority,annual:true,ticketDeskEnabled:true}
  const api=await setup([],true,former)
  await waitFor(()=>expect(api.query).toHaveBeenCalled())
  expect(screen.queryByText('代訂清單')).toBeNull()
  expect(screen.queryByText(event.title)).toBeNull()
  expect(api.challenge).not.toHaveBeenCalled()
  expect(api.desk).not.toHaveBeenCalled()
})

it('refreshes a visible roster with a new proof and never challenges for background summaries',async()=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:false}
  const api=await setup(['logistics','documents','export'],true,summary)
  const result=()=>({...event,view:'roster',until:new Date(Date.now()+120000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),rows:[['001-01','續驗會員','已核准','自行安排','不適用',...Array(9).fill('-')]]})
  api.officeView.mockImplementation(async()=>result())
  vi.useFakeTimers()
  try{
    await act(async()=>{await vi.advanceTimersByTimeAsync(1)})
    await act(async()=>{await vi.advanceTimersByTimeAsync(30000)})
    expect(api.challenge).toHaveBeenCalledTimes(1)
    await act(async()=>{await vi.advanceTimersByTimeAsync(76000)})
    expect(api.challenge).toHaveBeenCalledTimes(2)
    expect(api.officeView).toHaveBeenCalledTimes(2)
    expect(screen.getByText('續驗會員')).toBeVisible()
  }finally{vi.useRealTimers()}
})

it('keeps the initial ten-second access deadline across repeated stalled interactions',async()=>{
  const api=await assignedRoster()
  api.query.mockImplementation(()=>new Promise(()=>{}))
  const next=screen.getByRole('button',{name:/下一頁/})
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']})
  try{
    for(let i=0;i<10;i++){
      fireEvent.click(next)
      await act(async()=>{await vi.advanceTimersByTimeAsync(1000)})
    }
    expect(api.query.mock.calls.at(-1)?.[1].aborted).toBe(true)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText(/無法確認本場最新權限/)).toBeVisible()
  }finally{vi.useRealTimers()}
})

it('prioritizes an explicit table request over renewal and ignores its late result',async()=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:false}
  const api=await setup(['logistics','documents','export'],true,summary)
  const table=()=>({...event,view:'roster',until:new Date(Date.now()+120000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),rows:[['001-01','過期名冊','已核准','自行安排','不適用',...Array(9).fill('-')]]})
  let finish!:()=>void
  api.officeView.mockImplementationOnce(async()=>table())
    .mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve(table())}))
    .mockImplementationOnce(async()=>({...table(),view:'missing',headers:Array(7).fill('欄位'),rows:[]}))
  vi.useFakeTimers()
  try{
    await act(async()=>{await vi.advanceTimersByTimeAsync(1)})
    await act(async()=>{await vi.advanceTimersByTimeAsync(5000)})
    await act(async()=>{await vi.advanceTimersByTimeAsync(106000)})
    expect(api.officeView).toHaveBeenCalledTimes(2)
    const renewal=api.officeView.mock.calls.at(-1)?.[1]
    expect(renewal.aborted).toBe(false)
    fireEvent.click(screen.getByRole('button',{name:'更多'}))
    await act(async()=>{fireEvent.click(screen.getByText('補件與例外'))})
    expect(renewal.aborted).toBe(true)
    expect(api.officeView).toHaveBeenLastCalledWith(expect.objectContaining({view:'missing'}),expect.anything())
    await act(async()=>finish())
    expect(screen.queryByText('過期名冊')).toBeNull()
    expect(api.officeView).toHaveBeenCalledTimes(3)
  }finally{vi.useRealTimers()}
})

it('uses a fresh summary timeout after a cooldown longer than 30 seconds',async()=>{
  const query=vi.fn().mockRejectedValueOnce({status:429,retryAfter:'45'}).mockResolvedValue({rows:[]})
  const props={api:{query},grants:{},events:[],back:vi.fn()} as unknown as WindowProps
  vi.useFakeTimers()
  const timeout=vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{
    const request=new AbortController()
    setTimeout(()=>request.abort(),ms)
    return request.signal
  })
  try{
    render(<RegistrationWindows {...props}/>)
    await act(async()=>{await vi.advanceTimersByTimeAsync(44000)})
    expect(query).toHaveBeenCalledTimes(1)
    await act(async()=>{await vi.advanceTimersByTimeAsync(1000)})
    expect(query).toHaveBeenCalledTimes(2)
    expect(query.mock.calls[1][1].aborted).toBe(false)
    expect(screen.queryByText('無法核對最新排程，請重新載入。')).toBeNull()
  }finally{timeout.mockRestore();vi.useRealTimers()}
})

it('throttles rapid short-lived roster renewals and still hides the expired table',async()=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:false}
  const api=await setup(['logistics','documents','export'],true,summary)
  api.officeView.mockImplementation(async()=>({...event,view:'roster',until:new Date(Date.now()+23000).toISOString(),
    headers:Array.from({length:14},(_,i)=>'欄位'+i),rows:[['001-01','短效名冊','已核准','自行安排','不適用',...Array(9).fill('-')]]}))
  vi.useFakeTimers()
  try{
    await act(async()=>{await vi.advanceTimersByTimeAsync(1)})
    await act(async()=>{await vi.advanceTimersByTimeAsync(1000)})
    for(let i=0;i<6;i++)await act(async()=>{await vi.advanceTimersByTimeAsync(8000)})
    expect(api.challenge).toHaveBeenCalledTimes(6)
    expect(screen.getByText('短效名冊')).toBeVisible()
    await act(async()=>{await vi.advanceTimersByTimeAsync(16000)})
    expect(screen.queryByText('短效名冊')).toBeNull()
    expect(api.challenge).toHaveBeenCalledTimes(6)
  }finally{vi.useRealTimers()}
})

it('filters schedules without exposing registration counts or hiding the clearing action',async()=>{
  await setup()
  expect(await screen.findByRole('button',{name:'管理名單'})).toBeVisible()
  expect(screen.queryByText(/正式 1 筆/)).toBeNull()
  fireEvent.change(screen.getByLabelText('搜尋場次'),{target:{value:'不存在'}})
  expect(screen.queryByText(event.title)).toBeNull()
  await click('清除條件')
  fireEvent.click(screen.getByRole('button',{name:/已截止/}))
  expect(screen.queryByText(event.title)).toBeNull()
  await click('清除條件')
  expect(screen.getByText(event.title)).toBeVisible()
})

it.each([false,true])('retains mobile workbook authorization only in the original scope, revoked=%s',async revoked=>{
  const state='q'.repeat(43),code='4/test-only'
  const authorization=new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authorization.searchParams.set('state',state)
  authorization.searchParams.set('redirect_uri',location.origin+annualWorkbookCallbackPath)
  let completed=false,closed=false
  const workbook=vi.fn(async(body:WorkbookRequest)=>{
    if(body.action==='status')return {state:completed?'connected':'unlinked',canManage:true}
    if(body.action==='beginCreate')return {authorizationUrl:authorization.href}
    if(body.action==='complete'){completed=true;return {eventId:event.eventId}}
    throw Error()
  })
  const popup={get closed(){return closed},location:{replace:vi.fn()},close:vi.fn(()=>{closed=true})}
  const opener=vi.spyOn(window,'open').mockReturnValue(popup as unknown as Window)
  const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(false)
  try{
    const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:true,canViewOverseas:true,workingRosterEnabled:true}
    const api=await setup(['logistics','documents','export'],false,summary,{workbook})
    api.officeView.mockResolvedValue({...event,view:'roster',until:new Date(Date.now()+60000).toISOString(),
      headers:Array.from({length:14},(_,i)=>'欄位'+i),rows:[['001-01','合成手機名單','已核准','自行安排','不適用',...Array(9).fill('-')]]})
    await screen.findByText('合成手機名單')
    await click('匯出名單')
    await click('建立 Google 試算表')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(()=>expect(popup.location.replace).toHaveBeenCalledWith(authorization.href))
    hidden.mockReturnValue(true)
    fireEvent(document,new Event('visibilitychange'))
    expect(screen.queryByText('合成手機名單')).toBeNull()
    expect(popup.close).not.toHaveBeenCalled()
    if(revoked){
      api.query.mockResolvedValue({rows:[{...summary,canViewOverseas:false}]})
      hidden.mockReturnValue(false)
      fireEvent(document,new Event('visibilitychange'))
      await waitFor(()=>expect(popup.close).toHaveBeenCalled())
      expect(screen.queryByText('合成手機名單')).toBeNull()
      expect(workbook.mock.calls.some(([body])=>body.action==='complete')).toBe(false)
      return
    }
    // The provider may sever the opener while the protected roster is hidden.
    closed=true
    const channel=annualWorkbookOAuthChannel(state)!
    try {
      await new Promise(resolve=>setTimeout(resolve,350))
      channel.postMessage({type:annualWorkbookOAuthMessage,state,code})
      await waitFor(()=>expect(workbook).toHaveBeenCalledWith({action:'complete',state,code},expect.any(AbortSignal)))
    } finally {channel.close()}
    hidden.mockReturnValue(false)
    fireEvent(document,new Event('visibilitychange'))
    expect(await screen.findByText('合成手機名單')).toBeVisible()
    await click('匯出名單')
    expect(await screen.findByText('已連結')).toBeVisible()
  }finally{hidden.mockRestore();opener.mockRestore()}
})

it.each([
  [false,false,'approve'],[true,false,'reject'],[false,true,'reject'],[true,true,'approve'],[true,false,'changed-target'],
  [true,true,'lost'],[false,false,'stale'],[false,true,'unchanged'],
  [false,false,'host'],[true,false,'host'],[false,true,'host'],[true,true,'host'],
] as const)('reviews a stay from the protected roster with rooms off, people=%s individual=%s result=%s',async(people,individual,result)=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:true,
    itineraryEnabled:people,ticketDeskEnabled:people,ticketRegistrationEnabled:people}
  const api=await setup(['logistics','documents'],false,summary)
  const {entryId}=row
  const code=entryId.slice(0,8).toUpperCase()+'-01',subjectId=crypto.randomUUID(),revision=crypto.randomUUID(),stayRevision=crypto.randomUUID()
  const awaiting=result==='host',reject=awaiting||result==='reject'
  const pending=awaiting?{choice:'friends',groupId:crypto.randomUUID(),...people?{waitReason:'host'}:{awaitingHost:true}}:
    {choice:'friends',create:true,waitReason:'office'}
  const current=awaiting?{choice:'family',groupId:crypto.randomUUID()}:{choice:'office'}
  const person={subjectId,revision,position:1,state:'active'}
  const active={...row,mode:'live' as const,state:'confirmed'}
  const until=new Date(Date.now()+60000).toISOString()
  let sent=false
  const desk=vi.fn(async({entryId:requested})=>{
    if(sent&&requested&&result==='stale')throw Error()
    const latest=sent&&result!=='unchanged'?{...person,revision:crypto.randomUUID()}:person
    return {rows:[{...active,participants:[!sent&&individual?{...person,pendingStay:pending}:latest]}],total:1}
  })
  const stayDesk=vi.fn(async()=>({locked:false,total:1,rows:[{...active,...current,revision:sent?crypto.randomUUID():stayRevision,
    people:1,pending:result==='changed-target'?{choice:'office'}:!individual&&!sent?pending:undefined}]}))
  Object.assign(api,{desk,stayDesk})
  api.officeView.mockImplementation(async({view})=>view==='tickets'?{...summary,until,rows:[]}:{
    ...summary,view:'roster',until,headers:Array(14).fill('欄位'),
    participantRefs:{[code]:{entryId,subjectId}},
    stays:{[code]:{entryId,...current,pending:sent?undefined:pending,room:'05/18 · 203'}},
    rows:[[code,'合成家人','已核准','自行安排','不適用','無',...Array(8).fill('-')]]})
  api.decide.mockImplementation(async()=>{
    sent=true
    if(result==='lost')throw Error()
    return active
  })
  const nav=await screen.findByRole('navigation',{name:'報名作業'})
  expect(within(nav).getByRole('button',{name:'住宿'})).toBeDisabled()
  if(people)await click('待處理 (1)')
  fireEvent.click(await screen.findByText(code))
  const drawer=within(await screen.findByRole('dialog'))
  expect(drawer.getByText('活動同行組')).toBeVisible()
  expect(drawer.getByText('05/18 · 203')).toBeVisible()
  fireEvent.click(drawer.getByRole('button',{name:'審核同房調整'}))
  if(result==='changed-target'){
    expect(await screen.findByText('無法讀取同房需求。')).toBeVisible()
    expect(screen.queryByRole('button',{name:'核准調整'})).toBeNull()
    expect(api.decide).not.toHaveBeenCalled()
    return
  }
  const operation=individual?'同房調整':'調整'
  if(awaiting){
    expect(await screen.findByRole('button',{name:'核准'+operation},{timeout:4000})).toBeDisabled()
    expect(screen.getByText(/等邀請人完成報名/)).toBeVisible()
    expect(api.decide).not.toHaveBeenCalled()
  }
  const label=(reject?'拒絕':'核准')+operation
  fireEvent.click(await screen.findByRole('button',{name:label},{timeout:4000}))
  await click('確認'+label)
  await waitFor(()=>expect(api.decide).toHaveBeenCalledTimes(1))
  expect(api.decide.mock.calls[0][0]).toMatchObject({entryId,entryVersion:row.entryVersion,authorityId:officeAuthority,
    decision:reject?'reject':'approve',...individual?{subjectId,personRevision:revision}:{stayRevision}})
  if(result==='lost'||result==='stale'||result==='unchanged'){
    await screen.findByText(/請重新查詢|請重查/)
    expect(screen.queryByRole('button',{name:'確認'+label})).toBeNull()
    await click('查詢工作名單')
    await screen.findAllByText(code)
    expect(screen.queryByText('審核同房調整')).toBeNull()
  }else{
    await waitFor(()=>expect(desk.mock.calls.filter(([q])=>q.entryId===entryId)).toHaveLength(2))
    await waitFor(()=>expect(api.officeView.mock.calls.filter(([q])=>q.view==='roster')).toHaveLength(2))
    await screen.findAllByText(code)
    expect(screen.queryByText('審核同房調整')).toBeNull()
    if(!individual)expect(stayDesk).toHaveBeenCalledWith(expect.objectContaining({entryId,stay:true}),expect.any(AbortSignal))
    if(awaiting){
      if(!screen.queryByRole('dialog'))fireEvent.click(screen.getByText(code))
      const refreshed=within(await screen.findByRole('dialog'))
      expect(refreshed.getByText(/與家人同住/)).toHaveTextContent(current.groupId!.slice(0,8).toUpperCase())
      expect(refreshed.queryByText(/等邀請人完成報名/)).toBeNull()
    }
  }
  expect(api.decide).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('安排房間')).toBeNull()
},15000)

it.each([false,true])('shows initial verification only on the authorized pending participant, people=%s',async people=>{
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:true,
    itineraryEnabled:people,ticketDeskEnabled:people,ticketRegistrationEnabled:people}
  const api=await setup(['logistics','documents'],false,summary)
  const until=new Date(Date.now()+60000).toISOString()
  const first=row.entryId.slice(0,8).toUpperCase()+'-01',otherId=crypto.randomUUID(),other=otherId.slice(0,8).toUpperCase()+'-01'
  api.officeView.mockImplementation(async({view})=>view==='tickets'?{...summary,until,rows:[]}:{
    ...summary,view:'roster',until,headers:Array(14).fill('欄位'),
    participantRefs:{[first]:{entryId:row.entryId,subjectId:crypto.randomUUID(),waitReason:'verifying'},
      [other]:{entryId:otherId,subjectId:crypto.randomUUID(),waitReason:'office'}},
    rows:[first,other].map(code=>[code,'同名申請人','待審查','自行安排','不適用','無',...Array(8).fill('-')])})
  if(people){
    await click('篩選與排序')
    await userEvent.click(screen.getByRole('button',{name:/報名狀態/}))
    await userEvent.click(await screen.findByRole('option',{name:'已收到，系統核對中'}))
  }
  const code=await screen.findByText(first)
  const checking=within(code.closest('tr')!)
  expect(checking.getByText('已收到，系統核對中')).toBeVisible()
  expect(checking.queryByText('待審查')).toBeNull()
  expect(checking.queryByText('審核報名申請')).toBeNull()
  if(people)expect(screen.queryByText(other)).toBeNull()
  else{
    const manual=within(screen.getByText(other).closest('tr')!)
    expect(manual.queryByText('已收到，系統核對中')).toBeNull()
    expect(manual.getByText('審核報名申請')).toBeVisible()
  }
  fireEvent.click(code)
  const drawer=within(await screen.findByRole('dialog'))
  expect(drawer.getByText('已收到，系統核對中')).toBeVisible()
  expect(drawer.queryByText('審核報名申請')).toBeNull()
  expect(drawer.queryByText('待審查')).toBeNull()
  expect(api.decide).not.toHaveBeenCalled()
})

it('keeps initial verification read-only on the authorized fallback desk',async()=>{
  const api=await setup(['logistics'],true)
  api.challenge.mockRejectedValueOnce({status:404})
  await screen.findByText(/無法確認資料或權限/)
  api.desk.mockImplementationOnce(async({mode})=>({rows:[{...row,mode,waitReason:'verifying'}],total:1}))
  await click('重新查詢基本審核名單')
  await screen.findByText(annualReceipt)
  expect(screen.getByText(/已收到，系統核對中/)).toBeVisible()
  expect(screen.queryByText(/待審查/)).toBeNull()
  expect(screen.queryByRole('button',{name:/核准|拒絕/})).toBeNull()
  expect(api.decide).not.toHaveBeenCalled()
})

it.each([false,true])('opens the unified export for an empty enabled annual roster, assigned=%s',async assigned=>{
  const {officeTables:_,...emptyEvent}=event
  const summary={...emptyEvent,annual:true,liveCount:0,workingRosterEnabled:true,canViewOverseas:!assigned,globalAdmin:!assigned,boundAnnualOffice:true,authorityId:officeAuthority,...(assigned?{assignmentId,eventAdmin:true}:{})}
  const workbook=vi.fn().mockResolvedValue({state:'unlinked',canManage:true})
  const api=await setup([],assigned,summary,{workbook})
  const scope={eventId:event.eventId,eventVersion:event.eventVersion,authorityId:officeAuthority,...(assigned?{assignmentId}:{})}
  await click('匯出名單')
  const dialog=within(await screen.findByRole('dialog',{name:'匯出名單'}))
  expect(dialog.getAllByRole('button',{name:/下載.*Excel/})).toHaveLength(1)
  if(assigned){
    expect(dialog.queryByText(/Google/)).toBeNull()
    expect(dialog.getByText(/會員及家屬/)).toBeVisible()
    expect(workbook).not.toHaveBeenCalled()
  }else{
    expect(await dialog.findByRole('button',{name:'建立 Google 試算表'})).toBeVisible()
    expect(workbook).toHaveBeenCalledWith({action:'status',...scope},expect.any(AbortSignal))
  }
  api.officeDownload.mockRejectedValueOnce(Error())
  await click('下載 Excel')
  await waitFor(()=>expect(api.officeDownload).toHaveBeenCalledOnce())
  expect(api.officeDownload).toHaveBeenCalledWith(expect.objectContaining({...scope,workingRoster:true}),expect.any(AbortSignal))
  expect(api.officeView).not.toHaveBeenCalled()
  expect(api.challenge).toHaveBeenCalledTimes(1)
  expect(api.challenge).toHaveBeenCalledWith(expect.objectContaining({...scope,action:'download'}),expect.any(AbortSignal))
})

it('pages the schedule table after filtering and sorting and returns to the first page', async () => {
  const rows = Array.from({length:41}, (_,i) => ({
    ...event, eventId:crypto.randomUUID(), title:'年會 '+String(i+1).padStart(2,'0'),
  }))
  const props = { api:{query:async()=>({rows})}, grants:{}, events:[], back:vi.fn() } as unknown as WindowProps
  render(<RegistrationWindows {...props}/>)
  const table = await screen.findByRole('table',{name:'報名排程與名單'})
  expect(table.closest('.annual-matrix-frame')).not.toBeNull()
  expect(within(table).getAllByRole('row')).toHaveLength(21)
  const jump = screen.getByLabelText('跳至頁碼')
  fireEvent.change(jump,{target:{value:'3'}})
  expect(within(table).getAllByRole('row')).toHaveLength(2)
  expect(within(table).getByText('年會 41')).toBeVisible()
  fireEvent.click(within(table).getByRole('button',{name:/活動名稱/}))
  expect(jump).toHaveValue('1')
  fireEvent.change(jump,{target:{value:'2'}})
  fireEvent.change(screen.getByLabelText('搜尋場次'),{target:{value:'年會 01'}})
  expect(within(table).getByText('年會 01')).toBeVisible()
  expect(screen.queryByLabelText('跳至頁碼')).toBeNull()
  await click('清除條件')
  expect(screen.getByLabelText('跳至頁碼')).toHaveValue('1')
})

it('hides a stuck annual check at ten seconds and restores input only after fresh access',async()=>{
  const intervals=vi.spyOn(globalThis,'setInterval')
  const summary={...event,annual:true,roomsEnabled:true,stayLocked:false,authorityId:officeAuthority,globalAdmin:true,
    itineraryEnabled:true,ticketDeskEnabled:true,ticketRegistrationEnabled:true}
  const api=await setup(['logistics','documents'],false,summary)
  const until=new Date(Date.now()+60000).toISOString()
  const code=row.entryId.slice(0,8).toUpperCase()+'-01'
  const ref={entryId:row.entryId,subjectId:crypto.randomUUID()}
  api.officeView.mockImplementation(async({view})=>view==='tickets'?{...summary,until,rows:[]}:{
    ...summary,view:'roster',until,headers:Array(14).fill('欄位'),participantRefs:{[code]:ref},
    rows:[[code,'測試同工','已核准','自行安排','不適用','無',...Array(8).fill('-')]]})
  await screen.findByText(code)
  const input=await screen.findByLabelText('搜尋名單')
  fireEvent.change(input,{target:{value:'測試'}})
  const tick=[...intervals.mock.calls].reverse().find(([,ms])=>ms===30_000)?.[0] as ()=>void
  intervals.mockRestore()
  api.query.mockClear().mockImplementationOnce(()=>new Promise(()=>{})).mockRejectedValueOnce({status:503})
  const timers=vi.spyOn(globalThis,'setTimeout')
  await act(async()=>tick())
  const expire=timers.mock.calls.find(([,ms])=>ms===10_000)?.[0] as ()=>void
  timers.mockRestore()
  expect(api.query).toHaveBeenCalledOnce()
  expect(input).toHaveValue('測試')
  await act(async()=>expire())
  expect(input).not.toBeInTheDocument()
  expect(await screen.findByDisplayValue('測試')).toBeVisible()
  expect(api.query).toHaveBeenCalledTimes(3)
  expect(api.decide).not.toHaveBeenCalled()
})
