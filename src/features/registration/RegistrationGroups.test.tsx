import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import {
  RegistrationGroups,
  type AssignmentSource,
  type GroupSnapshot,
} from './RegistrationGroups'

function fixture() {
  const state: GroupSnapshot = {
    event: 'annual',
    version: 'v1',
    scope: 'shuttle_back',
    revision: 'draft1',
    plan: 'plan1',
    mode: 'assign',
    groups: [
      {
        id: 'a',
        name: '甲車',
        capacity: 4,
        details: '週一 09:00 北門',
        published: '週一 08:00 北門',
        publish: { seal: 'p', count: 2 },
        withdraw: { seal: 'w', count: 1 },
      },
      {
        id: 'b',
        name: '乙車',
        capacity: 2,
        details: '週一 10:00 南門',
        published: null,
      },
    ],
    people: Array.from({ length: 5 }, (_, i) => ({
      id: String(i),
      label: '合成' + (i + 1),
      draft: i < 3 ? 'a' : 'b',
      visible: i === 0 ? '乙車・09:30' : null,
    })),
  }
  const read = vi.fn<AssignmentSource['read']>(async (ctx) => ({
    ...state,
    ...ctx,
    people:
      ctx.scope === 'shuttle_out' ? state.people.slice(0, 3) : state.people,
  }))
  const apply = vi.fn<AssignmentSource['apply']>(async () => 'saved')
  const props = {
    event: 'annual',
    title: '合成年會',
    version: 'v1',
    scopes: ['shuttle_out', 'shuttle_back'],
    initial: 'shuttle_back',
    source: { read, apply },
  }
  return { user: userEvent.setup(), state, props, read, apply }
}
it('reviews the return journey separately, refuses a full destination, then saves a versioned move', async () => {
  const { props, user, apply, read } = fixture()
  render(<RegistrationGroups {...props} />)
  await screen.findByText('回程接駁・5 人')
  await user.click(screen.getByLabelText('選取合成1'))
  expect(screen.getByText(/乙車・09:30/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '核對移組' })).toBeDisabled()
  expect(screen.getByText(/乙車已滿/)).toBeInTheDocument()
  await user.click(screen.getByLabelText('選取合成1'))
  await user.click(screen.getByLabelText('選取合成4'))
  await user.click(screen.getByRole('button', { name: '核對移組' }))
  const modal = within(await screen.findByRole('dialog'))
  expect(modal.getByText(/乙車 → 甲車/)).toBeInTheDocument()
  expect(apply).not.toHaveBeenCalled()
  await user.click(modal.getByRole('button', { name: '確認移組' }))
  await screen.findByText(/草稿已更新/)
  expect(apply.mock.calls[0][0]).toMatchObject({
    scope: 'shuttle_back',
    revision: 'draft1',
    plan: 'plan1',
    from: 'b',
    to: 'a',
    people: ['3'],
    action: 'move',
  })
  await user.click(screen.getByRole('tab', { name: '去程接駁' }))
  await screen.findByText('去程接駁・3 人')
  expect(read.mock.lastCall?.[0].scope).toBe('shuttle_out')
  expect(screen.queryByText('合成4')).toBeNull()
})
it('binds a publication to one reviewed audience and never retries on conflict', async () => {
  const { props, user, apply } = fixture()
  apply.mockResolvedValueOnce('stale')
  render(<RegistrationGroups {...props} />)
  await user.click(await screen.findByRole('button', { name: '公布甲車' }))
  const dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByText(/影響 2 位收件人/)).toBeInTheDocument()
  expect(apply).not.toHaveBeenCalled()
  await user.click(dialog.getByRole('button', { name: '確認公布' }))
  await screen.findByText(/安排已變動/)
  expect(apply.mock.calls[0][0]).toMatchObject({
    action: 'publish',
    to: 'a',
    seal: 'p',
    scope: 'shuttle_back',
    revision: 'draft1',
  })
  expect(apply).toHaveBeenCalledTimes(1)
  expect(screen.queryByLabelText('選取合成1')).toBeNull()
})
it('permits withdrawal during a survey, but never changes seats or republishes', async () => {
  const { props, user, state, apply } = fixture()
  state.mode = 'survey'
  render(<RegistrationGroups {...props} />)
  await screen.findByText(/只調查/)
  expect(screen.queryByLabelText('選取合成1')).toBeNull()
  expect(screen.queryByRole('button', { name: '公布甲車' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '撤回甲車' }))
  await user.click(await screen.findByRole('button', { name: '確認撤回' }))
  expect(apply.mock.calls[0][0]).toMatchObject({
    action: 'withdraw',
    seal: 'w',
    to: 'a',
  })
})
it('refuses a wrong direction and does not fetch without access', async () => {
  const { props, read, state } = fixture()
  read.mockResolvedValueOnce({ ...state, scope: 'shuttle_out' })
  const v = render(<RegistrationGroups {...props} scopes={[]} />)
  expect(read).not.toHaveBeenCalled()
  v.rerender(<RegistrationGroups {...props} />)
  await screen.findByText(/安排已變動/)
  expect(screen.queryByLabelText('選取合成1')).toBeNull()
})
it('keeps published details separate from withdrawal permission or an unpublished edit', async () => {
  const { props, state } = fixture()
  state.mode = 'view'
  state.groups[0].published = '週一 08:30 東門'
  delete state.groups[0].withdraw
  render(<RegistrationGroups {...props} />)
  await screen.findByText(/會員可見・週一 08:30 東門/)
  expect(screen.queryByRole('button', { name: '撤回甲車' })).toBeNull()
  expect(screen.queryByLabelText('選取合成1')).toBeNull()
})
it('distinguishes a mutual room preference from an assigned bed and rejects a concurrent change', async () => {
  const { props, state, user, apply } = fixture()
  state.people[4].draft = null
  state.people[4].mutualPreference = '合成4'
  state.groups[0].name = '101 房'
  state.groups[1].name = '102 房'
  apply.mockResolvedValueOnce('full')
  const night = 'room:2027-01-01'
  render(<RegistrationGroups {...props} scopes={[night]} initial={night} />)
  await screen.findByText(/雙方同房意願/)
  await user.click(screen.getByLabelText('選取合成5'))
  await user.click(screen.getByRole('button', { name: /移入房間/ }))
  await user.click(await screen.findByRole('option', { name: /102 房/ }))
  await user.click(screen.getByRole('button', { name: '核對移組' }))
  await user.click(await screen.findByRole('button', { name: '確認移組' }))
  await screen.findByText(/名額已滿/)
  expect(apply.mock.calls[0][0]).toMatchObject({
    scope: night,
    from: null,
    to: 'b',
    people: ['4'],
  })
  expect(screen.queryByText(/雙方同房意願/)).toBeNull()
})
it('rejects a delayed read after scope change and blocks the workspace after grant loss', async () => {
  const { props, read, user, state, apply } = fixture()
  let finish!: (s: GroupSnapshot) => void
  read.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  apply.mockResolvedValueOnce('forbidden')
  render(<RegistrationGroups {...props} />)
  await user.click(screen.getByRole('tab', { name: '去程接駁' }))
  await screen.findByText('去程接駁・3 人')
  expect(read.mock.calls[0][1].aborted).toBe(true)
  finish(state)
  await user.click(screen.getByRole('button', { name: '公布甲車' }))
  await user.click(await screen.findByRole('button', { name: '確認公布' }))
  await screen.findByText(/權限已變更/)
  expect(screen.queryByRole('tab')).toBeNull()
  expect(apply.mock.calls[0][0].scope).toBe('shuttle_out')
})
it('allows named activity groups and removing a draft assignment when every group is full', async () => {
  const { props, state, user, apply } = fixture()
  const category = 'group:62a30d48-42df-48a3-9439-f22393aebe93'
  state.groups[0].capacity = 3
  state.groups[0].published = ''
  render(
    <RegistrationGroups
      {...props}
      scopes={[...props.scopes, category]}
      categories={{ [category]: '服事小組' }}
    />,
  )
  await user.click(screen.getByRole('tab', { name: '活動小組・服事小組' }))
  await screen.findByText('活動小組・服事小組・5 人')
  expect(screen.getByRole('button', { name: '撤回甲車' })).toBeInTheDocument()
  await user.click(screen.getByLabelText('選取合成1'))
  await user.click(screen.getByRole('button', { name: /移入組別/ }))
  await user.click(await screen.findByRole('option', { name: '尚未分配' }))
  await user.click(screen.getByRole('button', { name: '核對移組' }))
  await user.click(await screen.findByRole('button', { name: '確認移組' }))
  expect(apply.mock.calls[0][0]).toMatchObject({
    scope: category,
    action: 'move',
    from: 'a',
    to: null,
  })
})
it('keeps the current direction until a write resolves', async () => {
  const { props, user, apply } = fixture()
  let finish!: (s: 'forbidden') => void
  apply.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  render(<RegistrationGroups {...props} />)
  await user.click(await screen.findByRole('button', { name: '公布甲車' }))
  await user.click(await screen.findByRole('button', { name: '確認公布' }))
  await user.click(screen.getByRole('tab', { name: '去程接駁' }))
  expect(screen.getByRole('tab', { name: '回程接駁' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  finish('forbidden')
  await screen.findByText(/權限已變更/)
})
it('requires checking the current group when a publication is interrupted by backgrounding', async () => {
  const { props, user, apply, read } = fixture()
  let finish!: (s: 'saved') => void
  apply.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  render(<RegistrationGroups {...props} />)
  await user.click(await screen.findByRole('button', { name: '公布甲車' }))
  await user.click(await screen.findByRole('button', { name: '確認公布' }))
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  try {
    document.dispatchEvent(new Event('visibilitychange'))
    await screen.findByText(/尚未收到結果/)
    expect(apply.mock.calls[0][1].aborted).toBe(true)
    finish('saved')
    await user.click(screen.getByRole('tab', { name: '去程接駁' }))
    expect(read).toHaveBeenCalledTimes(1)
  } finally {
    hidden.mockRestore()
  }
  await user.click(screen.getByRole('button', { name: '重新查詢' }))
  await screen.findByText('回程接駁・5 人')
  expect(screen.queryByText(/已公布本組安排/)).toBeNull()
})
it('stays on the disputed direction until a successful recheck', async () => {
  const { props, user, read, apply } = fixture()
  apply.mockRejectedValueOnce(Error())
  render(<RegistrationGroups {...props} />)
  await user.click(await screen.findByRole('button', { name: '公布甲車' }))
  await user.click(await screen.findByRole('button', { name: '確認公布' }))
  await screen.findByText(/尚未收到結果/)
  let reject!: (err: Error) => void
  read.mockImplementationOnce(
    () =>
      new Promise((_, r) => {
        reject = r
      }),
  )
  const next = screen.getByRole('tab', { name: '去程接駁' })
  await user.click(screen.getByRole('button', { name: '重新查詢' }))
  await user.click(next)
  expect(next).toHaveAttribute('aria-selected', 'false')
  reject(Error())
  await screen.findByRole('alert')
  await user.click(next)
  expect(next).toHaveAttribute('aria-selected', 'false')
  await user.click(screen.getByRole('button', { name: '重新查詢' }))
  await screen.findByText('回程接駁・5 人')
  await user.click(next)
  await screen.findByText('去程接駁・3 人')
})
it('keeps built-in directions available when two custom categories share their names', async () => {
  const { props } = fixture()
  const first = 'group:62a30d48-42df-48a3-9439-f22393aebe93'
  const second = 'group:62a30d48-42df-48a3-9439-f22393aebe94'
  render(
    <RegistrationGroups
      {...props}
      scopes={[...props.scopes, first, second]}
      categories={{ [first]: '小隊', [second]: '小隊' }}
    />,
  )
  await screen.findByText('回程接駁・5 人')
  const categories = screen.getAllByRole('tab', { name: /活動小組・小隊/ })
  expect(categories).toHaveLength(2)
  expect(categories[0].textContent).not.toEqual(categories[1].textContent)
})
