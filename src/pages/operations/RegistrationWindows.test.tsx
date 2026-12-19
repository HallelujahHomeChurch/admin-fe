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
  phase: 'scheduled', paused: false, liveCount: 1, trialCount: 1,
}
const users = ['one', 'two'].map(id => ({ id: crypto.randomUUID(), nickname: '同名', email: id + '@example.org' }))
const row = { entryId: crypto.randomUUID(), entryVersion: crypto.randomUUID(), submittedAt: event.opensAt,
  state: 'pending', name: '合成資料', answers: [{ label: '問題', value: '回答' }] }
async function setup() {
  const profile = { id: 'a', permissions: ['operations:registrations:manage', 'memberships:read'] }
  const windows = {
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
    api: { listMembershipDirectoryUsers: vi.fn().mockResolvedValue({ users, total: 2 }) },
    operationsApi: { registrations, windows }, refreshProfile: vi.fn().mockResolvedValue(profile),
  } as unknown as ReturnType<typeof useAuth>)
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <RegistrationsPage /> }])} />)
  await click('報名排程與名單')
  return windows
}
async function click(name: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

it('requires explicit selection and uses the same Taipei schedule and four annual questions for preview and save', async () => {
  const api = await setup()
  await click('建立排程')
  expect(screen.getByLabelText('開放時間')).toHaveValue('2026-12-21T12:00')
  expect(screen.getByLabelText('截止時間')).toHaveValue('2027-01-01T00:00')
  for (const title of ['試報會員', '單場管理員']) {
    fireEvent.change(screen.getByLabelText('搜尋' + title), { target: { value: '同名' } })
    await screen.findByText('同名 · one@example.org')
    await click('加入' + title + ' two@example.org')
  }
  await click('預覽排程')
  expect(api.save).not.toHaveBeenCalled()
  await click('確認套用排程')
  expect(api.save.mock.calls[0][0]).toEqual(api.preview.mock.calls[0][0])
  const saved = api.save.mock.calls[0][0]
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
  await waitFor(() => expect(api.reset).toHaveBeenCalledWith({ eventId: event.eventId, eventVersion: event.eventVersion }, expect.any(AbortSignal)))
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
