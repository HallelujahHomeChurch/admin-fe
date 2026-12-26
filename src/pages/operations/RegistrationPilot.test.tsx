import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import { RegistrationsPage } from './RegistrationsPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })
const uuid = () => crypto.randomUUID()
const event = { eventId: uuid(), eventVersion: uuid(), endsAt: '2090-06-01T00:00:00Z',
  archiveAt: '2090-07-01T00:00:00Z', purgeAt: '2090-08-01T00:00:00Z', published: false, open: false, archived: false }
const person = { canReview: true, personId: uuid(), label: '甲', revision: uuid(), pending: 'group' }
const program = { eventVersion: event.eventVersion, reviewed: false }
const moreTabs = new Set(['申請審核', '取消待審', '活動設定', '分房與分組', '交通審核', '同行與室友', '報表與統計', '表單與年度複製', '公開資訊'])
const click = async (name: string) => {
  if (moreTabs.has(name) && !screen.queryByRole('button', { name })) {
    const triggers = await screen.findAllByRole('button', { name: '更多' })
    await userEvent.click(triggers[0])
    await userEvent.click(await screen.findByRole('menuitem', { name }))
    return
  }
  await userEvent.click(await screen.findByRole('button', { name }))
}
function setup(permissions: string[], days = 180, rows = [event]) {
  vi.stubEnv('MODE', 'registration-pilot')
  vi.stubEnv('DEV', true)
  const profile = { id: uuid(), permissions: ['*', ...['manage', ...permissions].map(p => 'operations:registrations:' + p)] }
  const api = {
    refreshProfile: vi.fn().mockResolvedValue(profile),
    queryRegistrationEvents: vi.fn().mockResolvedValue({ rows, total: rows.length, maxRetentionDays: days, intakeEnabled: false }),
    listRegistrationGroups: vi.fn().mockResolvedValue({ scopes: [], categories: {} }),
    manageRegistrationCompanions: vi.fn(),
    manageRegistrationTravel: vi.fn().mockResolvedValue({ enabled: true, rows: [person] }),
    manageRegistrationSurface: vi.fn(), changeRegistrationEvent: vi.fn(), manageRegistrationProgram: vi.fn().mockResolvedValue(program),
    registrationReportSummary: vi.fn().mockResolvedValue({ people: 1, asOf: new Date().toISOString() }),
    registrationReportPreview: vi.fn(), registrationReportDownload: vi.fn(), registrationHandoff: vi.fn(), registrationHandoffDownload: vi.fn(),
    approveRegistration: vi.fn(), rejectRegistration: vi.fn(), queryRegistrationRoster: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
  }
  vi.mocked(useAuth).mockReturnValue({ profile, status: 'authenticated', authorizationStatus: 'available',
    operationsApi: { registrations: api }, refreshProfile: api.refreshProfile } as unknown as ReturnType<typeof useAuth>)
  function SessionRoute() {
    useLocation()
    return <RegistrationsPage />
  }
  const router = createMemoryRouter([{ path: '/', element: <SessionRoute /> }])
  render(<RouterProvider router={router} />)
  return Object.assign(api, { router, profile })
}
it('keeps pilot desks hidden outside the approved retention policy', async () => {
  setup(['logistics', 'finance', 'export'], 90)
  await screen.findByText('報名名冊')
  expect(screen.queryByText(/申請審核|同行與室友|交通審核|報表與統計|表單與年度複製|公開資訊/)).toBeNull()
})
it('requires direct logistic and export grants even with wildcard access', async () => {
  const api = setup([])
  await screen.findByText('報名名冊')
  expect(screen.queryByText('同行與室友')).toBeNull()
  expect(api.manageRegistrationCompanions).not.toHaveBeenCalled()
  await click('報表與統計')
  expect(screen.queryByText('交通審核')).toBeNull()
  expect(screen.queryByText('預覽報表')).toBeNull()
  await click('查詢統計')
  expect(api.registrationReportSummary.mock.calls[0][1]).toMatchObject({ includeFinance: false, includeLogistics: false })
})
it('reviews a pending ticket using its exact revision only after confirmation', async () => {
  const api = setup(['logistics'])
  await click('交通審核')
  await click('核准')
  expect(api.manageRegistrationTravel).toHaveBeenCalledTimes(1)
  api.manageRegistrationTravel.mockResolvedValue({ enabled: true, rows: [{ ...person, pending: undefined, ticket: 'group', revision: uuid() }] })
  await click('確認核准')
  expect(api.manageRegistrationTravel.mock.calls[1][1]).toEqual({
    action: 'approve', eventVersion: event.eventVersion, revision: person.revision, personId: person.personId,
  })
  await screen.findByText('已核准。')
})
it('only lists group ticket holders without pending changes for flights', async () => {
  const api = setup(['logistics'])
  api.manageRegistrationTravel.mockResolvedValue({ enabled: true, rows: [
    { ...person, ticket: 'group', pending: 'self' },
    { personId: uuid(), revision: uuid(), label: '乙', ticket: 'group' },
    { personId: uuid(), revision: uuid(), label: '丙', ticket: 'self' },
  ] })
  await click('分房與分組')
  await click('新增安排')
  await userEvent.selectOptions(screen.getByLabelText('類型'), 'flight_out')
  await screen.findByLabelText('乙')
  expect(screen.queryByLabelText('甲')).toBeNull()
  expect(screen.queryByLabelText('丙')).toBeNull()
})
it('binds a single XLSX attempt to a reviewed preview and clears uncertain downloads', async () => {
  const api = setup(['export', 'finance'])
  const reportVersion = uuid()
  api.registrationReportPreview.mockResolvedValue({ reportVersion, total: 1, rows: [{ id: uuid(), label: '甲' }],
    expiresAt: new Date(Date.now()+60000).toISOString(), asOf: new Date().toISOString() })
  api.registrationReportDownload.mockRejectedValue(new Error())
  await click('報表與統計')
  await userEvent.selectOptions(screen.getByLabelText('報表種類'), 'payments')
  await click('預覽報表')
  await screen.findByText('甲')
  expect(api.registrationReportDownload).not.toHaveBeenCalled()
  await click('下載一次 XLSX')
  expect(api.registrationReportDownload.mock.calls[0][1]).toEqual({ ...api.registrationReportPreview.mock.calls[0][1], reportVersion })
  await screen.findByRole('alert')
  expect(screen.queryByText('下載一次 XLSX')).toBeNull()
  expect(screen.queryByText('甲')).toBeNull()
})
it('keeps annual form review separate from saving the draft', async () => {
  const api = setup([])
  await click('表單與年度複製')
  await click('建立年會表單')
  await userEvent.type(screen.getByLabelText('頁面標題'), '餐點')
  await userEvent.type(screen.getByLabelText('題目'), '需要素食嗎')
  api.manageRegistrationProgram.mockImplementation(async (_, input) => ({ ...program, revision: uuid(), draft: input.draft }))
  await click('儲存草稿')
  const saved = api.manageRegistrationProgram.mock.calls[1][1]
  expect(saved.draft).toMatchObject({ annual: true, settings: { Rules: { Audience: 1 } }, form: { Pages: [{ Title: '餐點' }] } })
  await screen.findByText('核對設定')
  expect(api.manageRegistrationProgram).toHaveBeenCalledTimes(2)
})
it('points to the first form problem with current page and question positions', async () => {
  setup([])
  await click('表單與年度複製')
  await click('建立年會表單')
  await click('前往修正')
  expect(screen.getByLabelText('頁面標題')).toHaveFocus()
  expect(screen.getByLabelText('頁面標題')).toHaveAccessibleDescription('請填寫每頁標題並加入題目。')
  await userEvent.type(screen.getByLabelText('頁面標題'), '餐點')
  await userEvent.type(screen.getByLabelText('題目'), '飲食需求')
  await click('新增頁面')
  await userEvent.type(screen.getAllByLabelText('頁面標題')[1], '交通')
  expect(screen.getByText(/第 2 頁第 1 題 請填寫題目/)).toBeVisible()
  await userEvent.click(screen.getAllByText('移除此頁')[0])
  expect(screen.getByText(/第 1 頁第 1 題 請填寫題目/)).toBeVisible()
  await click('前往修正')
  expect(screen.getByLabelText('題目').closest('fieldset')).toHaveFocus()
  expect(screen.getByRole('button',{name:'儲存草稿'})).toBeDisabled()
})

it('describes duplicate options and repositions the error when a previous question is removed', async () => {
  setup([])
  await click('表單與年度複製')
  await click('建立年會表單')
  await userEvent.type(screen.getByLabelText('頁面標題'), '交通')
  await userEvent.type(screen.getByLabelText('題目'), '姓名')
  await click('新增題目')
  await userEvent.type(screen.getAllByLabelText('題目')[1], '路線')
  await userEvent.selectOptions(screen.getAllByLabelText('題型')[1], 'single')
  await click('新增選項')
  await userEvent.type(screen.getByLabelText('選項 1'), '東')
  await click('新增選項')
  await userEvent.type(screen.getByLabelText('選項 2'), '東')
  const question = screen.getByLabelText('選項 2').closest('fieldset')!
  expect(question).toHaveAccessibleDescription('選項不可空白或重複。')
  expect(screen.getByText(/第 1 頁第 2 題 選項不可空白或重複/)).toBeVisible()
  await userEvent.click(screen.getAllByText('移除本題')[0])
  expect(screen.getByText(/第 1 頁第 1 題 選項不可空白或重複/)).toBeVisible()
  await click('前往修正')
  expect(question).toHaveFocus()
  expect(question).toHaveAccessibleDescription('選項不可空白或重複。')
  await userEvent.type(screen.getByLabelText('選項 2'), '南')
  expect(question).not.toHaveAttribute('aria-describedby')
  expect(screen.queryByText(/選項不可空白或重複/)).toBeNull()
})

it('offers no self-review even for logistics staff', async () => {
  const api = setup(['logistics'])
  api.manageRegistrationTravel.mockResolvedValue({ enabled: true, rows: [{ ...person, canReview: false }] })
  await click('交通審核')
  await screen.findByText('請由其他同工審核。')
  expect(screen.queryByText('核准')).toBeNull()
  expect(screen.queryByText('駁回')).toBeNull()
})
it('copies only selected pages from the exact reviewed source into an empty draft', async () => {
  const source = { ...event, eventId: uuid(), eventVersion: uuid() }
  const api = setup([], 180, [event, source])
  const revision = uuid()
  const first = { ID: uuid(), Title: '接駁', Questions: [{ ID: uuid(), Label: '上車點', Kind: 'short' }] }
  const draft = { annual: true, modules: ['form', 'rules'], settings: { Rules: { Audience: 1 } },
    form: { ID: uuid(), Pages: [first, { ...first, ID: uuid(), Title: '住宿' }] } }
  api.manageRegistrationProgram.mockImplementation(async id => id === event.eventId ? program :
    { eventVersion: source.eventVersion, revision, reviewed: true, draft })
  await click('表單與年度複製')
  await click('從其他活動複製')
  await click('選取來源')
  await userEvent.click(await screen.findByLabelText('表單及條件邏輯'))
  await userEvent.click(screen.getByLabelText('接駁'))
  await click('核對複製範圍')
  expect(api.manageRegistrationProgram).toHaveBeenCalledTimes(2)
  await click('確認複製')
  expect(api.manageRegistrationProgram.mock.calls[2][1]).toEqual({ action: 'copy', eventVersion: event.eventVersion,
    sourceEventId: source.eventId, sourceEventVersion: source.eventVersion, sourceRevision: revision,
    modules: ['form'], pages: [first.ID] })
  await screen.findByRole('alert')
})
it('explicitly enables ticket preferences without opening intake', async () => {
  const api = setup(['logistics'])
  api.manageRegistrationTravel.mockResolvedValueOnce({ enabled: false, rows: [] })
  await click('交通審核')
  await click('啟用試辦交通')
  expect(api.manageRegistrationTravel).toHaveBeenCalledTimes(1)
  await click('確認啟用試辦交通')
  await screen.findByText('已啟用試辦交通。')
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
})
it('accepts rejection when the last pending choice is removed', async () => {
  const api = setup(['logistics'])
  await click('交通審核')
  await click('駁回')
  api.manageRegistrationTravel.mockResolvedValue({ enabled: true, rows: [] })
  await click('確認駁回')
  await screen.findByText('已駁回。')
  expect(api.manageRegistrationTravel.mock.calls[1][1].action).toBe('reject')
})
it('restricts transport reports to shuttles and clears preview on search', async () => {
  const api = setup(['export', 'logistics'])
  api.listRegistrationGroups.mockResolvedValue({ scopes: ['flight_out', 'shuttle_back'], categories: {} })
  api.registrationReportPreview.mockResolvedValue({ reportVersion: uuid(), total: 1, rows: [{ id: uuid(), label: '甲' }],
    expiresAt: new Date(Date.now()+60000).toISOString(), asOf: new Date().toISOString() })
  await click('報表與統計')
  const type = screen.getByLabelText('報表種類')
  expect(screen.queryByRole('option', { name: '繳費' })).toBeNull()
  await userEvent.selectOptions(type, 'transport')
  expect(screen.queryByRole('option', { name: '去程' })).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('安排項目'), 'shuttle_back')
  await click('預覽報表')
  await screen.findByText('甲')
  expect(api.registrationReportPreview.mock.calls[0][1]).toMatchObject({ scope: 'shuttle_back', columns: ['label', 'assignment'] })
  await userEvent.type(screen.getByLabelText('搜尋報名識別碼'), '乙')
  expect(screen.queryByText('下載一次 XLSX')).toBeNull()
  expect(screen.queryByText('甲')).toBeNull()
})
it('saves the branch by option ID and reviews the returned revision only', async () => {
  const api = setup([])
  const revision = uuid()
  await click('表單與年度複製')
  await click('建立年會表單')
  await userEvent.type(screen.getByLabelText('頁面標題'), '餐點')
  await userEvent.type(screen.getByLabelText('題目'), '是否用餐')
  await userEvent.selectOptions(screen.getByLabelText('題型'), 'single')
  await click('新增選項')
  await userEvent.type(screen.getByLabelText('選項 1'), '是')
  await click('新增題目')
  await userEvent.type(screen.getAllByLabelText('題目')[1], '份數')
  await click('新增顯示條件')
  api.manageRegistrationProgram.mockImplementation(async (_, input) => ({ ...program, revision, draft: input.draft }))
  await click('儲存草稿')
  const saved = api.manageRegistrationProgram.mock.calls[1][1]
  const [parent, child] = saved.draft.form.Pages[0].Questions
  expect(child.When).toEqual([{ Parent: parent.ID, Option: parent.Options[0].ID }])
  await click('核對設定')
  api.manageRegistrationProgram.mockResolvedValue({ ...program, reviewed: true, revision: uuid(), draft: saved.draft })
  await click('確認核對此版本')
  expect(api.manageRegistrationProgram.mock.calls[2][1]).toEqual({ action: 'review', revision, eventVersion: event.eventVersion })
  await screen.findByText('此版本已核對。')
})
it('saves selected templates without activating live operations', async () => {
  const api = setup([])
  await click('表單與年度複製')
  await click('建立年會表單')
  await userEvent.type(screen.getByLabelText('頁面標題'), '日期')
  await userEvent.type(screen.getByLabelText('題目'), '參加日期')
  await click('新增費項')
  await userEvent.type(screen.getByLabelText('費項名稱'), '住宿')
  await userEvent.type(screen.getByLabelText('應收金額'), '250')
  await click('新增通知')
  await userEvent.type(screen.getByLabelText('通知內容'), '請核對')
  api.manageRegistrationProgram.mockImplementation(async (_, input) => ({ ...program, revision: uuid(), draft: input.draft }))
  await click('儲存草稿')
  expect(api.manageRegistrationProgram.mock.calls[1][1].draft).toMatchObject({
    modules: ['form', 'rules', 'fees', 'notices'], settings: { Fees: [{ Label: '住宿', Currency: 'TWD', Amount: 250 }], Notices: [{ Body: '請核對' }] },
  })
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
})
it('does not offer flight plans or pilot tools in a production build', async () => {
  const api = setup(['logistics', 'export'])
  vi.stubEnv('DEV', false)
  api.listRegistrationGroups.mockResolvedValue({ scopes: ['flight_out'], categories: {} })
  await click('分房與分組')
  await screen.findByText('尚未建立安排。')
  await click('新增安排')
  expect(screen.queryByRole('option', { name: '去程航班' })).toBeNull()
  expect(api.manageRegistrationTravel).not.toHaveBeenCalled()
})
it('blocks exports for empty results', async () => {
  const api = setup(['export'])
  api.registrationReportPreview.mockResolvedValue({ reportVersion: '00000000-0000-0000-0000-000000000000',
    total: 0, rows: [], expiresAt: new Date().toISOString(), asOf: new Date().toISOString() })
  await click('報表與統計')
  await click('預覽報表')
  await screen.findByText('沒有符合條件的人員。')
  expect(screen.queryByText('下載一次 XLSX')).toBeNull()
  expect(api.registrationReportDownload).not.toHaveBeenCalled()
})
it('blocks copy when the selected notice depends on an omitted group', async () => {
  const source = { ...event, eventId: uuid(), eventVersion: uuid() }
  const api = setup([], 180, [event, source])
  const id = uuid()
  api.manageRegistrationProgram.mockImplementation(async current => current === event.eventId ? program :
    { eventVersion: source.eventVersion, revision: uuid(), reviewed: true, draft: {
      annual: true, modules: ['groups', 'notices'], settings: { Groups: [{ ID: id, Kind: 'group', Label: '分組' }],
        Notices: [{ ID: uuid(), Group: id, Body: '上車' }] },
    } })
  await click('表單與年度複製')
  await click('從其他活動複製')
  await click('選取來源')
  await userEvent.click(await screen.findByLabelText('通知範本'))
  expect(screen.getByRole('button', { name: '核對複製範圍' })).toBeDisabled()
  await userEvent.click(screen.getByLabelText('分組設定'))
  expect(screen.getByRole('button', { name: '核對複製範圍' })).toBeEnabled()
})

function surface(published = true) {
  const api = setup([], 180, [{ ...event, published }])
  const programRevision = uuid()
  const layout = [{ ID: uuid(), Kind: 'heading', Text: '試辦合成活動' }]
  api.manageRegistrationProgram.mockResolvedValue({ ...program, reviewed: true, revision: programRevision,
    draft: { modules: ['page'], settings: { Layout: layout }, form: { Label: '禁止外流' } } })
  const state = { eventVersion: event.eventVersion, enabled: false, programRevision: published ? programRevision : undefined }
  api.manageRegistrationSurface.mockResolvedValue(state)
  return { api, state, programRevision }
}
it('schedules only reviewed public text, then rotates and withdraws a local link', async () => {
  const { api, state } = surface()
  const link = uuid(), next = uuid()
  await click('公開資訊')
  await screen.findByText('試辦合成活動')
  expect(screen.queryByText(/禁止外流/)).toBeNull()
  const review = screen.getByRole('button', { name: '核對刊登排程' })
  expect(review).toBeDisabled()
  await userEvent.selectOptions(screen.getByLabelText('顯示位置'), 'home')
  await userEvent.click(screen.getByRole('checkbox'))
  await userEvent.click(review)
  expect(api.manageRegistrationSurface).toHaveBeenCalledTimes(1)
  const revision = uuid()
  api.manageRegistrationSurface.mockImplementationOnce((_, input) => Promise.resolve({
    ...state, ...input, enabled: true, revision, link,
  }))
  await click('確認刊登排程')
  await screen.findByText('http://127.0.0.1:56543/registrations/zh-Hant#' + link)
  expect(screen.getByRole('img', { name: '試辦活動網址 QR Code' })).toBeInTheDocument()
  const command = api.manageRegistrationSurface.mock.calls[1][1]
  expect(command).toMatchObject({ action: 'schedule', listed: true, featured: true, eventVersion: event.eventVersion, programRevision: state.programRevision })
  expect(command.until).toBe('2090-06-01T00:00:00.000Z')
  expect(JSON.stringify(command)).not.toContain('試辦合成活動')
  await click('更新網址')
  const rotated = { ...command, revision: uuid(), link: next, enabled: true }
  api.manageRegistrationSurface.mockResolvedValueOnce(rotated)
  await click('確認更新網址')
  await screen.findByText(new RegExp(next))
  expect(screen.queryByText(new RegExp(link))).toBeNull()
  await click('撤回刊登')
  api.manageRegistrationSurface.mockResolvedValueOnce({ ...state, revision: uuid() })
  await click('確認撤回刊登')
  await screen.findByText(/已撤回刊登/)
  expect(screen.queryByRole('img')).toBeNull()
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
})
it('blocks mixed revisions and hides expired or unverified links', async () => {
  const { api, state } = surface()
  const link = uuid()
  api.manageRegistrationSurface.mockResolvedValue({ ...state, enabled: true, programRevision: uuid(),
    revision: uuid(), link, from: '2020-01-01T00:00:00Z', until: event.endsAt, featured: false, listed: false })
  await click('公開資訊')
  await screen.findByRole('alert')
  expect(screen.queryByText(new RegExp(link))).toBeNull()
  expect(screen.queryByText('核對刊登排程')).toBeNull()
})
it('publishes reviewed settings only and requires a new read before scheduling', async () => {
  const { api, programRevision } = surface(false)
  api.changeRegistrationEvent.mockResolvedValue({ eventVersion: uuid(), published: true, open: false, archived: false })
  await click('公開資訊')
  await screen.findByText('試辦合成活動')
  await userEvent.click(screen.getByRole('checkbox'))
  await click('發布活動設定')
  await click('確認發布活動設定')
  await screen.findByText(/只發布設定，尚未刊登/)
  expect(api.changeRegistrationEvent).toHaveBeenCalledWith(event.eventId,
    { action: 'publish', programRevision, eventVersion: event.eventVersion, operationId: expect.any(String) }, expect.any(AbortSignal))
  expect(api.manageRegistrationSurface).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('核對刊登排程')).toBeNull()
  await click('返回活動總覽')
  await screen.findByText('報名名冊')
  expect(api.queryRegistrationEvents).toHaveBeenCalledTimes(3)
})
it('hides expired QR and URL and stops unverified schedule receipts', async () => {
  const { api, state } = surface()
  const link = uuid(), revision = uuid()
  api.manageRegistrationSurface.mockResolvedValueOnce({ ...state, enabled: true, link, revision,
    from: '2001-01-01T00:00:00Z', until: '2002-01-01T00:00:00Z', featured: false, listed: false })
  await click('公開資訊')
  await screen.findByText('已下架')
  expect(screen.queryByText(new RegExp(link))).toBeNull()
  expect(screen.queryByRole('img')).toBeNull()
  const field = screen.getByLabelText('自動下架')
  await userEvent.clear(field)
  await userEvent.type(field, '2090-06-01T08:00')
  await userEvent.click(screen.getByRole('checkbox'))
  await click('核對刊登排程')
  api.manageRegistrationSurface.mockImplementationOnce((_, input) => Promise.resolve({
    ...state, ...input, enabled: true, revision, link,
  }))
  await click('確認刊登排程')
  await screen.findByRole('alert')
  expect(screen.queryByText(new RegExp(link))).toBeNull()
  expect(screen.queryByText('核對刊登排程')).toBeNull()
})
it('rechecks the reviewed program after the operator confirms publication', async () => {
  const { api } = surface(false)
  await click('公開資訊')
  await screen.findByText('試辦合成活動')
  await userEvent.click(screen.getByRole('checkbox'))
  await click('發布活動設定')
  api.manageRegistrationProgram.mockResolvedValueOnce({ ...program, reviewed: true, revision: uuid() })
  await click('確認發布活動設定')
  await screen.findByRole('alert')
  expect(api.changeRegistrationEvent).not.toHaveBeenCalled()
})

function switchTabs() {
  act(() => { window.dispatchEvent(new Event('pagehide')) })
  expect(screen.queryByLabelText('頁面標題')).toBeNull()
  expect(screen.queryByLabelText('顯示位置')).toBeNull()
  act(() => { window.dispatchEvent(new Event('pageshow')) })
}

it('recovers unsaved questions only after rechecking membership and the same draft', async () => {
  const api = setup([])
  await click('表單與年度複製')
  await click('建立一般活動表單')
  await userEvent.type(screen.getByLabelText('頁面標題'), '合成餐點')
  switchTabs()
  expect(await screen.findByLabelText('頁面標題')).toHaveValue('合成餐點')
  expect(api.manageRegistrationProgram).toHaveBeenCalledTimes(2)
  expect(screen.getByText(/僅暫存於此分頁/)).toBeVisible()
  api.manageRegistrationProgram.mockResolvedValue({ ...program, revision: uuid(),
    draft: { modules: ['rules'], settings: { Rules: { Audience: 1 } } } })
  switchTabs()
  await screen.findByText(/版本已變更/)
  expect(screen.queryByDisplayValue('合成餐點')).toBeNull()
})

it('restores only unsent scheduling fields, never a prior confirmation', async () => {
  const { api, state } = surface()
  await click('公開資訊')
  await userEvent.selectOptions(await screen.findByLabelText('顯示位置'), 'home')
  await userEvent.click(screen.getByRole('checkbox'))
  switchTabs()
  expect(await screen.findByLabelText('顯示位置')).toHaveValue('home')
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  expect(screen.getByText(/僅暫存於此分頁/)).toBeVisible()
  api.manageRegistrationSurface.mockResolvedValue({ ...state, revision: uuid() })
  switchTabs()
  await screen.findByText(/版本已變更/)
  expect(screen.getByLabelText('顯示位置')).toHaveValue('hidden')
  expect(api.manageRegistrationSurface).toHaveBeenCalledTimes(3)
})

it('drops unsaved form data when a different staff account returns', async () => {
  const api = setup([])
  await click('表單與年度複製')
  await click('建立一般活動表單')
  await userEvent.type(screen.getByLabelText('頁面標題'), '合成')
  api.refreshProfile.mockResolvedValueOnce({ id: uuid(), permissions: ['operations:registrations:manage'] })
  switchTabs()
  await screen.findByText(/身分或權限已變更/)
  expect(screen.queryByDisplayValue('合成')).toBeNull()
  expect(api.manageRegistrationProgram).toHaveBeenCalledTimes(1)
  switchTabs()
  await screen.findByText('報名名冊')
  expect(screen.queryByDisplayValue('合成')).toBeNull()
})

function exception(canApprove = true) {
  const api = setup([])
  const entryId = uuid()
  const admission = { entryId, entryVersion: uuid(), people: 3, extra: 1, late: true, full: true, canApprove }
  api.queryRegistrationRoster.mockResolvedValue({ total: 1, rows: [
    { id: entryId, label: '申請 ' + entryId.slice(0, 8).toUpperCase(), admission },
  ] })
  return { api, admission }
}

it('reviews a three-person exception with one extra seat and an explicit reason', async () => {
  const { api, admission } = exception()
  await click('申請審核')
  await screen.findByText(/一般 2 席.*額外 1 席/)
  expect(screen.getByText(/申請時已逾期、一般名額不足/)).toBeTruthy()
  expect(api.queryRegistrationRoster.mock.calls[0][1]).toMatchObject({ status: 'pending', search: '' })
  await click('核准整筆')
  await click('確認核准整筆')
  expect(api.approveRegistration).not.toHaveBeenCalled()
  await userEvent.selectOptions(screen.getByLabelText('審核理由'), 'verified_exception')
  api.approveRegistration.mockResolvedValue({ entryId: admission.entryId, entryVersion: uuid(), state: 'confirmed', late: true, full: true })
  await click('確認核准整筆')
  await screen.findByText('已核准整筆，共 3 人。')
  expect(api.approveRegistration.mock.calls[0][1]).toBe(admission.entryId)
  expect(api.approveRegistration.mock.calls[0][2]).toMatchObject({ entryVersion: admission.entryVersion,
    eventVersion: event.eventVersion, reason: 'verified_exception', expectedExtra: 1 })
})

it('allows rejection only when the exception exceeds the additional seat limit', async () => {
  const { api, admission } = exception(false)
  await click('申請審核')
  await screen.findByText(/超過可核准名額/)
  expect(screen.queryByText('核准整筆')).toBeNull()
  await click('駁回整筆')
  await userEvent.selectOptions(screen.getByLabelText('審核理由'), 'capacity')
  api.rejectRegistration.mockResolvedValue({ entryId: admission.entryId, entryVersion: uuid(), state: 'rejected', late: true, full: true })
  await click('確認駁回整筆')
  await screen.findByText('已駁回整筆，共 3 人。')
  expect(api.rejectRegistration.mock.calls[0][2]).toMatchObject({ reason: 'capacity', expectedExtra: 1 })
})

it('never carries an admission reason into another decision or trusts a mismatched receipt', async () => {
  const { api, admission } = exception()
  await click('申請審核')
  await click('核准整筆')
  await userEvent.selectOptions(screen.getByLabelText('審核理由'), 'organizer_exception')
  await click('返回待審清單')
  await click('駁回整筆')
  expect(screen.getByLabelText('審核理由')).toHaveValue('')
  expect(screen.queryByText('主辦已同意例外')).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('審核理由'), 'deadline')
  api.rejectRegistration.mockResolvedValue({ entryId: admission.entryId, entryVersion: uuid(), state: 'rejected', late: false, full: true })
  await click('確認駁回整筆')
  expect(await screen.findByRole('alert')).toHaveTextContent('尚未確認審核結果')
  expect(screen.queryByText('確認駁回整筆')).toBeNull()
  expect(api.rejectRegistration).toHaveBeenCalledTimes(1)
})

it('refuses to decide a response whose extra seats exceed the whole party', async () => {
  const { api, admission } = exception()
  admission.extra = 4
  await click('申請審核')
  expect(await screen.findByRole('alert')).toHaveTextContent('資料不完整')
  expect(screen.queryByText('核准整筆')).toBeNull()
  expect(api.approveRegistration).not.toHaveBeenCalled()
})


it('lists companion groups with only reciprocal roommate choices and no raw IDs', async () => {
  const api = setup(['logistics'])
  const [a, b, c, d, e, f, g] = Array.from({ length: 7 }, uuid)
  const groupId = uuid()
  api.manageRegistrationCompanions.mockResolvedValue({ enabled: true, policyRevision: uuid(), rows: [
    { personId: a, groupId, label: '甲', roommateId: b },
    { personId: b, groupId, label: '乙', roommateId: a },
    { personId: c, groupId, label: '丙', roommateId: a },
    { personId: d, groupId, label: '丁', roommateId: d },
    { personId: e, groupId, label: '戊', roommateId: f },
    { personId: f, groupId: uuid(), label: '己', roommateId: e },
    { personId: g, groupId, label: '庚', roommateId: uuid() },
  ] })
  await click('同行與室友')
  await screen.findByText('甲、乙已互選室友')
  expect(api.manageRegistrationCompanions).toHaveBeenCalledWith(event.eventId, { action: 'list', eventVersion: event.eventVersion }, expect.any(AbortSignal))
  expect(screen.getAllByText(/已互選室友$/)).toHaveLength(1)
  expect(screen.getByText('同行第 1 組 · 6 人')).toBeVisible()
  expect(screen.getByText('同行第 2 組 · 1 人')).toBeVisible()
  for (const id of [a, b, c, d, e, f, g, groupId]) expect(document.body).not.toHaveTextContent(id)
})

it('confirms each companion setting and refuses uncertain writes', async () => {
  const api = setup(['logistics'])
  const first = uuid(), next = uuid()
  api.manageRegistrationCompanions.mockResolvedValueOnce({ enabled: false, policyRevision: first, rows: [] })
    .mockResolvedValueOnce({ enabled: true, policyRevision: next, rows: [] })
    .mockResolvedValueOnce({ enabled: true, policyRevision: uuid(), rows: [] })
  await click('同行與室友')
  await click('啟用室友互選')
  await click('取消')
  await click('啟用室友互選')
  expect(api.manageRegistrationCompanions).toHaveBeenCalledTimes(1)
  await click('確認啟用')
  await screen.findByText('目前沒有同行組別。')
  await click('停用室友互選')
  expect(screen.getByText(/清除所有人的室友選擇/)).toBeVisible()
  await click('確認停用')
  expect(await screen.findByRole('alert')).toHaveTextContent('請返回活動總覽重新查詢')
  expect(screen.queryByText('確認停用')).toBeNull()
  expect(api.manageRegistrationCompanions.mock.calls.map(call => call[1])).toEqual([
    { action: 'list', eventVersion: event.eventVersion },
    { action: 'enable', eventVersion: event.eventVersion, policyRevision: first },
    { action: 'disable', eventVersion: event.eventVersion, policyRevision: next },
  ])
})

it('requires a manual companion refresh and a new confirmation after a policy conflict', async () => {
  const api = setup(['logistics'])
  const previous = uuid(), latest = uuid()
  api.manageRegistrationCompanions.mockResolvedValueOnce({ enabled: true, policyRevision: previous, rows: [] })
    .mockRejectedValueOnce(new OperationsApiError(409))
    .mockResolvedValueOnce({ enabled: true, policyRevision: latest, rows: [{ personId: uuid(), groupId: uuid(), label: '新同行者' }] })
    .mockResolvedValueOnce({ enabled: false, policyRevision: uuid(), rows: [] })
  await click('同行與室友')
  await click('停用室友互選')
  await click('確認停用')
  expect(await screen.findByRole('alert')).toHaveTextContent('活動或室友互選設定已變更')
  expect(screen.queryByText('確認停用')).toBeNull()
  expect(api.manageRegistrationCompanions).toHaveBeenCalledTimes(2)
  await click('重新查詢同行清單')
  await screen.findByText('新同行者')
  expect(screen.queryByText('確認停用')).toBeNull()
  await click('停用室友互選')
  expect(api.manageRegistrationCompanions).toHaveBeenCalledTimes(3)
  await click('確認停用')
  await screen.findByText('尚未啟用室友互選')
  expect(api.manageRegistrationCompanions.mock.calls.map(call => call[1])).toEqual([
    { eventVersion: event.eventVersion, action: 'list' },
    { eventVersion: event.eventVersion, action: 'disable', policyRevision: previous },
    { eventVersion: event.eventVersion, action: 'list' },
    { eventVersion: event.eventVersion, action: 'disable', policyRevision: latest },
  ])
})

it('keeps the companion switch unavailable if a manual read repeats a rejected version', async () => {
  const api = setup(['logistics'])
  const stale = { enabled: true, policyRevision: uuid(), rows: [] }
  api.manageRegistrationCompanions.mockResolvedValueOnce(stale)
    .mockRejectedValueOnce(new OperationsApiError(409)).mockResolvedValueOnce(stale)
  await click('同行與室友')
  await click('停用室友互選')
  await click('確認停用')
  await click('重新查詢同行清單')
  expect(await screen.findByRole('alert')).toHaveTextContent('請返回活動總覽重新查詢')
  expect(screen.queryByText('停用室友互選')).toBeNull()
  expect(screen.queryByText('確認停用')).toBeNull()
  expect(api.manageRegistrationCompanions).toHaveBeenCalledTimes(3)
})

it('refuses an unversioned companion list', async () => {
  const api = setup(['logistics'])
  api.manageRegistrationCompanions.mockResolvedValueOnce({ enabled: true, rows: [] })
  await click('同行與室友')
  await screen.findByRole('alert')
  expect(screen.queryByText('停用室友互選')).toBeNull()
})

it('rejects a companion receipt that reuses the submitted policy revision', async () => {
  const api = setup(['logistics'])
  const policyRevision = uuid()
  api.manageRegistrationCompanions.mockResolvedValueOnce({ enabled: false, policyRevision, rows: [] })
    .mockResolvedValueOnce({ enabled: true, policyRevision, rows: [] })
  await click('同行與室友')
  await click('啟用室友互選')
  await click('確認啟用')
  await screen.findByRole('alert')
  expect(screen.queryByText('停用室友互選')).toBeNull()
})

it('retains the companion roster but suppresses all roommate choices after disabling', async () => {
  const api = setup(['logistics'])
  const [a, b, groupId] = [uuid(), uuid(), uuid()]
  const rows = [{ personId: a, groupId, label: '甲', roommateId: b }, { personId: b, groupId, label: '乙', roommateId: a }]
  api.manageRegistrationCompanions.mockResolvedValueOnce({ enabled: true, policyRevision: uuid(), rows })
    .mockResolvedValueOnce({ enabled: false, policyRevision: uuid(), rows })
  await click('同行與室友')
  await screen.findByText('甲、乙已互選室友')
  await click('停用室友互選')
  await click('確認停用')
  await screen.findByText('尚未啟用室友互選')
  expect(screen.getByText('甲、乙')).toBeVisible()
  expect(screen.queryByText(/已互選室友$/)).toBeNull()
  expect(screen.getByRole('button', { name: '啟用室友互選' })).toBeEnabled()
})

it('discards ambiguous companion rows instead of displaying an incorrect pairing', async () => {
  const api = setup(['logistics'])
  const row = { personId: uuid(), groupId: uuid(), label: '不應顯示' }
  api.manageRegistrationCompanions.mockResolvedValue({ enabled: true, policyRevision: uuid(), rows: [row, row] })
  await click('同行與室友')
  await screen.findByRole('alert')
  expect(screen.queryByText('不應顯示')).toBeNull()
  expect(screen.queryByText('停用室友互選')).toBeNull()
})

it('keeps protected reports unavailable without document grants', async () => {
  const api = setup(['export', 'logistics', 'finance'])
  await click('報表與統計')
  expect(screen.getByLabelText('報表種類').querySelectorAll('option')).toHaveLength(6)
  expect(screen.getByText(/特殊需求尚未開放/)).toBeVisible()
  expect(screen.queryByText('團體訂票交接')).toBeNull()
  expect(screen.queryByRole('option', { name: /特殊需求|緊急聯絡人|團體訂票/ })).toBeNull()
  expect(api.registrationReportPreview).not.toHaveBeenCalled()
  expect(api.registrationReportDownload).not.toHaveBeenCalled()
})

it('binds a private proof to the emergency report and invalidates it on change', async () => {
  const api = setup(['export', 'documents'])
  const proofId = uuid()
  api.registrationReportPreview.mockResolvedValue({ reportVersion: uuid(), total: 1, rows: [{ id: uuid(), label: '測試甲' }],
    expiresAt: new Date(Date.now()+60000).toISOString(), asOf: new Date().toISOString() })
  await click('報表與統計')
  await userEvent.selectOptions(screen.getByLabelText('報表種類'), 'emergency')
  await click('預覽報表')
  expect(api.registrationReportPreview).not.toHaveBeenCalled()
  const field = screen.getByLabelText('報表驗證碼')
  fireEvent.change(field, {target: {value: proofId}})
  await click('預覽報表')
  await screen.findByText('測試甲')
  expect(api.registrationReportPreview.mock.calls[0][1]).toMatchObject({proofId,purpose:'emergency',columns:['label','emergencyName','emergencyPhone']})
  await userEvent.clear(field)
  expect(screen.queryByText('下載一次 XLSX')).toBeNull()
})
it('requires venue, purpose and explicit review for a single group export', async () => {
  const api = setup(['export', 'documents', 'logistics'])
  const batchId = uuid(), destinationId = uuid(), proofId = uuid()
  api.registrationHandoff.mockResolvedValue({batchId, state:'ready', expiresAt:new Date(Date.now()+60000).toISOString(), rows:[{personId:uuid()}]})
  await click('報表與統計')
  await click('團體訂票交接')
  fireEvent.change(screen.getByLabelText('核准的旅行社代碼'), {target: {value: destinationId}})
  fireEvent.change(screen.getByLabelText('交接驗證碼'), {target: {value: proofId}})
  await click('建立核對單')
  await screen.findByText(/已核對 1 人/)
  expect(api.registrationHandoff.mock.calls[0][1]).toMatchObject({destinationId,proofId,purpose:'group_booking',action:'prepare'})
  expect(api.registrationHandoffDownload).not.toHaveBeenCalled()
  await userEvent.clear(screen.getByLabelText('交接驗證碼'))
  expect(screen.queryByText('下載一次訂票檔')).toBeNull()
})

it('binds email reminders to a fresh authorized selection and never auto-confirms', async () => {
  const api = setup(['finance', 'notify'])
  const selectionVersion = uuid()
  const receipt = {previewId: uuid(), count: 1, queued:false, expiresAt: new Date(Date.now()+60000).toISOString()}
  const previewRegistrationNotice = vi.fn().mockResolvedValue(receipt)
  const reviewRegistrationNoticeRecipients = vi.fn().mockResolvedValue({...receipt,labels:['測試甲']})
  const confirmRegistrationNotice = vi.fn()
  Object.assign(api,{previewRegistrationNotice, reviewRegistrationNoticeRecipients, confirmRegistrationNotice})
  api.queryRegistrationRoster.mockResolvedValue({ total:1, asOf:new Date().toISOString(), selectionVersion,
    rows:[{id:uuid(),label:'測試甲',balance:70}] })
  await click('報名名冊')
  await userEvent.selectOptions(await screen.findByLabelText('繳費狀態'), 'outstanding')
  await screen.findByText('測試甲')
  await userEvent.selectOptions(screen.getByLabelText('通知方式'), 'email')
  await click('核對通知對象（1 人）')
  await screen.findByText('請登入官方網站，開啟「我的報名」查看最新資訊。')
  expect(previewRegistrationNotice.mock.calls[0][1]).toMatchObject({
    selectionVersion,contentVersion:'00000000-0000-4000-8000-000000000003',channel:'email',
  })
  expect(confirmRegistrationNotice).not.toHaveBeenCalled()
})

it('keeps the mandatory identifier for protected reports and drops proof when hidden', async () => {
  setup(['export','documents'])
  await click('報表與統計')
  await userEvent.selectOptions(screen.getByLabelText('報表種類'), 'emergency')
  expect(screen.getByRole('checkbox', {name: '報名識別碼'})).toBeDisabled()
  const field = screen.getByLabelText('報表驗證碼')
  fireEvent.change(field, {target: {value: uuid()}})
  act(() => { window.dispatchEvent(new Event('pagehide')) })
  expect(field).not.toBeInTheDocument()
  act(() => { window.dispatchEvent(new Event('pageshow')) })
  await click('報表與統計')
  await userEvent.selectOptions(screen.getByLabelText('報表種類'), 'emergency')
  expect(screen.getByLabelText('報表驗證碼')).toHaveValue('')
  expect(screen.getByRole('button',{name:'預覽報表'})).toBeDisabled()
})

it('uses a separate receipt for each traveler after explicit handoff confirmation', async () => {
  const api = setup(['export','documents','logistics'])
  const batchId = uuid(), personId = uuid(), evidenceId = uuid()
  const snapshot = {batchId,expiresAt:new Date(Date.now()+60000).toISOString(),rows:[{personId}]}
  api.registrationHandoff.mockResolvedValueOnce({...snapshot,state:'downloaded'})
    .mockResolvedValueOnce({...snapshot,state:'awaiting_individual_receipts'})
    .mockResolvedValueOnce({...snapshot,state:'reconciled',rows:[{personId,outcome:'accepted'}]})
  await click('報表與統計')
  await click('團體訂票交接')
  fireEvent.change(screen.getByLabelText('核准的旅行社代碼'), {target: {value: uuid()}})
  fireEvent.change(screen.getByLabelText('交接驗證碼'), {target: {value: uuid()}})
  fireEvent.change(screen.getByLabelText('既有核對單編號（新建時留白）'), {target: {value: batchId}})
  await click('查詢交接狀態')
  await click('已核對檔案與接收單位')
  expect(api.registrationHandoff).toHaveBeenCalledTimes(1)
  await click('確認開始交付並逐人追蹤')
  fireEvent.change(await screen.findByLabelText('個人回執編號'), {target: {value: evidenceId}})
  await click('核對受理回執')
  expect(api.registrationHandoff.mock.calls[2][1]).toMatchObject({batchId,action:'receipt',personId,evidenceId,outcome:'accepted'})
  await screen.findByText(/已完成逐人核對/)
  expect(api.registrationHandoffDownload).not.toHaveBeenCalled()
})

it('recovers a lost correction response with the original key even after checking parent status', async () => {
  const api = setup(['export','documents','logistics'])
  const batchId = uuid(), personId = uuid(), child = uuid()
  const snapshot = {batchId,expiresAt:new Date(Date.now()+60000).toISOString(),state:'reconciled',rows:[{personId,outcome:'rejected'}]}
  api.registrationHandoff.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(snapshot).mockResolvedValueOnce({...snapshot,batchId:child,state:'ready',rows:[{personId}]})
  await click('報表與統計')
  await click('團體訂票交接')
  fireEvent.change(screen.getByLabelText('核准的旅行社代碼'), {target:{value:uuid()}})
  fireEvent.change(screen.getByLabelText('交接驗證碼'), {target:{value:uuid()}})
  fireEvent.change(screen.getByLabelText('既有核對單編號（新建時留白）'), {target:{value:batchId}})
  await click('查詢交接狀態')
  await click('建立更正核對單')
  await screen.findByText(/未能確認結果/)
  await click('查詢交接狀態')
  await click('重查原更正結果')
  expect(api.registrationHandoff.mock.calls[3][1]).toEqual(api.registrationHandoff.mock.calls[1][1])
  expect(screen.getByLabelText('既有核對單編號（新建時留白）')).toHaveValue(child)
})

it('rechecks a lost handoff after hiding the workspace without retaining proof or returning data automatically', async () => {
  const api = setup(['export','documents','logistics'])
  const destinationId = uuid(), batchId = uuid(), newProof = uuid()
  api.registrationHandoff.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({
    batchId, state: 'ready', expiresAt: new Date(Date.now()+60000).toISOString(), rows:[{personId:uuid()}],
  })
  const enter = async (proofId: string) => {
    await click('報表與統計')
    await click('團體訂票交接')
    expect(screen.getByLabelText('交接驗證碼')).toHaveValue('')
    expect(screen.getByLabelText('核准的旅行社代碼')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('核准的旅行社代碼'), {target:{value:destinationId}})
    fireEvent.change(screen.getByLabelText('交接驗證碼'), {target:{value:proofId}})
  }
  await enter(uuid())
  await click('建立核對單')
  await screen.findByText(/未能確認結果/)
  act(() => { window.dispatchEvent(new Event('pagehide')) })
  act(() => { window.dispatchEvent(new Event('pageshow')) })
  await enter(newProof)
  expect(api.registrationHandoff).toHaveBeenCalledTimes(1)
  await click('重試原核對單')
  await screen.findByText(/已核對 1 人/)
  expect(api.registrationHandoff.mock.calls[1][1]).toEqual({...api.registrationHandoff.mock.calls[0][1], proofId:newProof})
  expect(api.registrationHandoffDownload).not.toHaveBeenCalled()
})

it('keeps the original operation on an in-flight hide and clears it when the staff account changes', async () => {
  const api = setup(['export','documents','logistics'])
  const destination = uuid()
  api.registrationHandoff.mockImplementation(() => new Promise(() => {}))
  async function enter() {
    await click('報表與統計')
    await click('團體訂票交接')
    fireEvent.change(screen.getByLabelText('核准的旅行社代碼'), {target:{value:destination}})
    fireEvent.change(screen.getByLabelText('交接驗證碼'), {target:{value:uuid()}})
  }
  await enter()
  await click('建立核對單')
  const signal = api.registrationHandoff.mock.calls[0][2]
  act(() => { window.dispatchEvent(new Event('pagehide')) })
  expect(signal.aborted).toBe(true)
  act(() => { window.dispatchEvent(new Event('pageshow')) })
  await enter()
  expect(screen.getByRole('button',{name:'重試原核對單'})).toBeEnabled()
  const next = {...api.profile, id:uuid()}
  api.refreshProfile.mockResolvedValue(next)
  vi.mocked(useAuth).mockReturnValue({ profile:next, status:'authenticated', authorizationStatus:'available',
    operationsApi:{registrations:api}, refreshProfile:api.refreshProfile } as unknown as ReturnType<typeof useAuth>)
  await act(async () => { await api.router.navigate('/?refresh') })
  await enter()
  expect(screen.getByRole('button',{name:'建立核對單'})).toBeEnabled()
  expect(api.registrationHandoff).toHaveBeenCalledTimes(1)
})

it.each(['emergency', 'handoff'])('downloads a single workbook for all 120 authorized people (%s)', async kind => {
  const api = setup(['export', 'documents', 'logistics'])
  const blob = new Blob(['synthetic'])
  let filename = ''
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filename = this.download })
  const create = vi.fn(() => 'blob:synthetic')
  vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = vi.fn() })
  const expiresAt = new Date(Date.now()+60000).toISOString()
  await click('報表與統計')
  if (kind === 'emergency') {
    const rows = Array.from({ length: 20 }, (_,i) => ({ id:uuid(),label:'測試'+i }))
    const reportVersion = uuid()
    api.registrationReportPreview.mockResolvedValue({reportVersion, total:120, rows, expiresAt, asOf:new Date().toISOString()})
    api.registrationReportDownload.mockResolvedValue(blob)
    await userEvent.selectOptions(screen.getByLabelText('報表種類'), 'emergency')
    fireEvent.change(screen.getByLabelText('報表驗證碼'), {target:{value:uuid()}})
    await click('預覽報表')
    await screen.findByText(/一份 Excel 檔案包含全部 120 人/)
    await click('下載一次 XLSX')
    expect(api.registrationReportDownload).toHaveBeenCalledTimes(1)
    expect(api.registrationReportDownload.mock.calls[0][1].reportVersion).toBe(reportVersion)
  } else {
    const rows = Array.from({ length: 120 }, () => ({personId:uuid()}))
    const batchId = uuid()
    api.registrationHandoff.mockResolvedValue({batchId, state:'ready', expiresAt, rows})
    api.registrationHandoffDownload.mockResolvedValue(blob)
    await click('團體訂票交接')
    fireEvent.change(screen.getByLabelText('核准的旅行社代碼'), {target:{value:uuid()}})
    fireEvent.change(screen.getByLabelText('交接驗證碼'), {target:{value:uuid()}})
    await click('建立核對單')
    await screen.findByText(/一份 Excel 檔案包含全部 120 人/)
    await click('下載一次訂票檔')
    expect(api.registrationHandoffDownload).toHaveBeenCalledTimes(1)
    expect(api.registrationHandoffDownload.mock.calls[0][1].batchId).toBe(batchId)
  }
  expect(create).toHaveBeenCalledExactlyOnceWith(blob)
  expect(save).toHaveBeenCalledTimes(1)
  expect(filename).toMatch(/\.xlsx$/)
})
