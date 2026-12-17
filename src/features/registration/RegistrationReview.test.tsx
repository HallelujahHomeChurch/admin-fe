import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, it, expect } from 'vitest'
import { RegistrationReview, type Decide } from './RegistrationReview'
function fixture() {
  const item = {
    event: 'annual',
    version: 'v',
    entry: 'one',
    revision: 'r1',
    capacityVersion: 'c',
    label: '合成家庭',
    people: 3,
    regular: 2,
    extra: 1,
  }
  const decide = vi.fn<Decide>(async (r) => ({
    status: 'recorded',
    entry: r.entry,
    operation: r.operation,
    action: r.action,
  }))
  const props = { item, allowed: true, contextVersion: 'auth', decide }
  return { item, props, decide, user: userEvent.setup() }
}
async function prepare() {
  const f = fixture()
  const view = render(<RegistrationReview {...f.props} />)
  await f.user.click(screen.getByRole('button', { name: /審核理由/ }))
  await f.user.click(
    await screen.findByRole('option', { name: '已與申請人確認' }),
  )
  await f.user.click(screen.getByRole('button', { name: '核對整筆核准' }))
  return { ...f, view }
}
it('explains one request using the last extra seat before confirmation', async () => {
  const { user, decide } = await prepare()
  expect(screen.getByText(/一般 2 席、額外 1 席/)).toBeVisible()
  expect(decide).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '確認核准 3 人' }))
  expect(await screen.findByText('已核准整筆申請，共 3 人。')).toHaveFocus()
  expect(decide.mock.calls[0][0]).toMatchObject({
    entry: 'one',
    revision: 'r1',
    capacityVersion: 'c',
    action: 'approve',
    reason: 'confirmed',
  })
})
it('requires a reason and blocks insufficient capacity', () => {
  const { props, item } = fixture()
  const view = render(<RegistrationReview {...props} />)
  expect(screen.getByRole('button', { name: '核對整筆核准' })).toBeDisabled()
  view.rerender(<RegistrationReview {...props} item={{ ...item, extra: 0 }} />)
  expect(screen.getByText(/還缺 1 席/)).toBeVisible()
  expect(screen.getByRole('button', { name: '核對整筆核准' })).toBeDisabled()
})
it('pins a retry, then stops when the last seat is taken', async () => {
  const { decide, user } = await prepare()
  decide
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ status: 'stale' })
  await user.click(screen.getByRole('button', { name: '確認核准 3 人' }))
  await user.click(await screen.findByRole('button', { name: '重查原操作' }))
  expect(decide.mock.calls[0][0]).toEqual(decide.mock.calls[1][0])
  expect(screen.getByRole('alert')).toHaveTextContent('重新查詢')
})
it('does not display a late decision after revocation', async () => {
  const { decide, user, view, props } = await prepare()
  let done!: () => void
  decide.mockImplementation(
    (r) =>
      new Promise((resolve) => {
        done = () =>
          resolve({
            status: 'recorded',
            entry: r.entry,
            action: r.action,
            operation: r.operation,
          })
      }),
  )
  await user.click(screen.getByRole('button', { name: '確認核准 3 人' }))
  view.rerender(<RegistrationReview {...props} allowed={false} />)
  await act(async () => done())
  expect(decide.mock.calls[0][1].aborted).toBe(true)
  expect(screen.getByRole('alert')).toHaveTextContent('權限')
})
it('allows unlimited regular capacity without extras', () => {
  const { props, item } = fixture()
  render(<RegistrationReview {...props} item={{ ...item, regular: null }} />)
  expect(screen.getByText(/一般 3 席、額外 0 席/)).toBeVisible()
})
it('retains the pending command when capacity or the displayed name changes', async () => {
  const { user, decide, view, props, item } = await prepare()
  decide.mockRejectedValueOnce(new Error())
  await user.click(screen.getByRole('button', { name: '確認核准 3 人' }))
  await screen.findByRole('alert')
  view.rerender(
    <RegistrationReview
      {...props}
      item={{ ...item, label: '更新', capacityVersion: 'c2', extra: 0 }}
    />,
  )
  await user.click(screen.getByRole('button', { name: '重查原操作' }))
  expect(decide.mock.calls[0][0]).toEqual(decide.mock.calls[1][0])
})
it('treats a receipt for another entry as an unknown outcome', async () => {
  const { user, decide } = await prepare()
  decide.mockResolvedValueOnce({
    status: 'recorded',
    entry: 'another',
    action: 'approve',
    operation: 'other',
  })
  await user.click(screen.getByRole('button', { name: '確認核准 3 人' }))
  await user.click(await screen.findByRole('button', { name: '重查原操作' }))
  expect(decide.mock.calls[0][0]).toEqual(decide.mock.calls[1][0])
})
it('invalidates an unsubmitted confirmation when availability changes', async () => {
  const { view, props, item, decide, user } = await prepare()
  const refresh = vi.fn()
  view.rerender(
    <RegistrationReview
      {...props}
      refresh={refresh}
      item={{ ...item, extra: 0 }}
    />,
  )
  await user.click(screen.getByRole('button', { name: '重新查詢' }))
  expect(refresh).toHaveBeenCalledOnce()
  expect(decide).not.toHaveBeenCalled()
})
