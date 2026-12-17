import { Suspense } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { RegistrationPayment, type PaymentSource } from './RegistrationPayment'
function fixture() {
  const statement = {
    event: 'annual',
    version: 'admin1',
    person: 'p1',
    currency: 'TWD' as const,
    ledger: 'r1',
    items: [
      { person: 'p1', label: '合成甲', item: 'room', title: '住宿', due: 3000 },
      { person: 'p2', label: '合成乙', item: 'room', title: '住宿', due: 2000 },
      { person: 'p2', label: '合成乙', item: 'fare', title: '接駁', due: 1000 },
    ],
  }
  const lookup = vi.fn<PaymentSource['lookup']>(async () => statement)
  const post = vi.fn<PaymentSource['post']>(async () => 'recorded')
  const done = vi.fn()
  const user = userEvent.setup()
  const props = {
    source: { lookup, post },
    event: 'annual',
    version: 'admin1',
    person: 'p1',
    name: '合成甲',
    balance: 3000,
    done,
  }
  return { user, props, post, done, lookup, statement }
}
it('prefills only the selected person, announces partial balance and retries the identical posting', async () => {
  const { props, post, user, done } = fixture()
  post.mockRejectedValueOnce(Error())
  render(<RegistrationPayment {...props} />)
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  const input = await screen.findByLabelText('合成甲｜住宿')
  expect((input as HTMLInputElement).value).toBe('3000')
  expect(screen.queryByLabelText('合成乙｜住宿')).toBeNull()
  await user.clear(input)
  await user.type(input, '1000')
  await screen.findByText(/尚欠 NT\$ 2,000/)
  await user.click(screen.getByRole('button', { name: '核對款項' }))
  expect(post).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '確認入帳' }))
  await user.click(await screen.findByRole('button', { name: '重查原收款' }))
  expect(done).toHaveBeenCalledTimes(1)
  expect(post.mock.calls[0][0]).toEqual(post.mock.calls[1][0])
  expect(post.mock.calls[1][0]).toMatchObject({
    amount: 1000,
    method: 'cash',
    ledger: 'r1',
    lines: [{ person: 'p1', item: 'room', amount: 1000 }],
  })
})
it('requires exact allocations and rejects overcollection in a combined transaction', async () => {
  const { props, post, user } = fixture()
  render(<RegistrationPayment {...props} />)
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  await user.click(await screen.findByLabelText('合併收款'))
  const total = screen.getByLabelText('本次實收總額')
  await user.clear(total)
  await user.type(total, '6000')
  const line = screen.getByLabelText('合成乙｜住宿')
  await user.clear(line)
  await user.type(line, '2001')
  expect(screen.getByText(/超過未收金額/)).toBeTruthy()
  expect(
    (screen.getByRole('button', { name: '核對款項' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true)
  await user.clear(line)
  await user.type(line, '1999')
  expect(screen.getByText(/合計與實收不符/)).toBeTruthy()
  await user.clear(line)
  await user.type(line, '2000')
  await user.selectOptions(screen.getByLabelText('收款方式'), 'transfer')
  await user.click(screen.getByRole('button', { name: '核對款項' }))
  expect(screen.getByText('合成乙｜接駁')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '確認入帳' }))
  expect(post.mock.calls[0][0]).toMatchObject({
    amount: 6000,
    method: 'transfer',
  })
  expect(post.mock.calls[0][0].lines.length).toBe(3)
})
it('denies mismatched quotes and excludes prior data on a session change', async () => {
  const { props, statement, post, lookup, user } = fixture()
  lookup.mockResolvedValueOnce({ ...statement, version: 'earlier' })
  const { rerender } = render(<RegistrationPayment {...props} />)
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  await screen.findByText(/請重新查詢名冊/)
  expect(screen.queryByLabelText('合成甲｜住宿')).toBeNull()
  rerender(<RegistrationPayment {...props} version="next" />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(post).not.toHaveBeenCalled()
})
it('requires reconciliation after suspending a pending posting', async () => {
  const { props, post, user, done } = fixture()
  const pause = new Promise<never>(() => {})
  post.mockImplementationOnce(() => pause)
  function Content({ away }: { away: boolean }) {
    if (away) throw pause
    return <RegistrationPayment {...props} />
  }
  const view = (away: boolean) => (
    <Suspense fallback={<p>暫停</p>}>
      <Content away={away} />
    </Suspense>
  )
  const { rerender } = render(view(false))
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  await user.click(await screen.findByRole('button', { name: '核對款項' }))
  await user.click(screen.getByRole('button', { name: '確認入帳' }))
  rerender(view(true))
  expect(post.mock.calls[0][1].aborted).toBe(true)
  rerender(view(false))
  expect(screen.queryByRole('button', { name: '為合成甲收款' })).toBeNull()
  await user.click(await screen.findByRole('button', { name: '重新查帳' }))
  expect(done).toHaveBeenCalledWith('refresh')
  expect(post).toHaveBeenCalledTimes(1)
})
it('times out a hung payment, dismisses its late reply and resolves with the same key', async () => {
  const { props, user, post, done } = fixture()
  let finish!: (result: 'recorded') => void
  post.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  render(<RegistrationPayment {...props} />)
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  await user.click(await screen.findByRole('button', { name: '核對款項' }))
  const submit = screen.getByRole('button', { name: '確認入帳' })
  vi.useFakeTimers()
  try {
    act(() => submit.click())
    await act(() => vi.advanceTimersByTimeAsync(30000))
    expect(post.mock.calls[0][1].aborted).toBe(true)
    await act(async () => finish('recorded'))
    expect(done).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
  await user.click(await screen.findByRole('button', { name: '重查原收款' }))
  expect(post.mock.calls[0][0]).toEqual(post.mock.calls[1][0])
  expect(done).toHaveBeenCalledTimes(1)
})
it('preserves partial amounts across payment scope changes and describes each invalid allocation', async () => {
  const { props, user } = fixture()
  render(<RegistrationPayment {...props} />)
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  const own = await screen.findByLabelText('合成甲｜住宿')
  await user.clear(own)
  await user.type(own, '1000')
  await user.click(screen.getByLabelText('合併收款'))
  expect(own).toHaveValue('1000')
  expect(screen.getByLabelText('本次實收總額')).toHaveValue('')
  expect(screen.getByRole('button', { name: '核對款項' })).toBeDisabled()
  const other = screen.getByLabelText('合成乙｜住宿')
  await user.clear(other)
  await user.type(other, '2001')
  expect(other).toHaveAttribute('aria-invalid', 'true')
  expect(other).toHaveAccessibleDescription(/2,000/)
  await user.click(screen.getByLabelText('合併收款'))
  expect(own).toHaveValue('1000')
})

it('ignores a late statement after a lookup deadline', async () => {
  const { props, user, lookup, statement } = fixture()
  let finish!: (s: typeof statement) => void
  lookup.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  render(<RegistrationPayment {...props} />)
  const trigger = screen.getByRole('button', { name: '為合成甲收款' })
  vi.useFakeTimers()
  try {
    act(() => trigger.click())
    await act(() => vi.advanceTimersByTimeAsync(30000))
    expect(lookup.mock.calls[0][1].aborted).toBe(true)
    await act(async () => finish(statement))
  } finally {
    vi.useRealTimers()
  }
  expect(screen.queryByLabelText('合成甲｜住宿')).toBeNull()
  await user.click(await screen.findByRole('button', { name: '返回名冊' }))
  expect(props.done).toHaveBeenCalledWith('refresh')
})
it('discards a completed posting after the operator changes', async () => {
  const { props, user, post, done } = fixture()
  let finish!: (s: 'recorded') => void
  post.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  const { rerender } = render(<RegistrationPayment {...props} />)
  await user.click(screen.getByRole('button', { name: '為合成甲收款' }))
  await user.click(await screen.findByRole('button', { name: '核對款項' }))
  await user.click(screen.getByRole('button', { name: '確認入帳' }))
  rerender(<RegistrationPayment {...props} version="admin2" />)
  expect(post.mock.calls[0][1].aborted).toBe(true)
  await act(async () => finish('recorded'))
  expect(done).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})
