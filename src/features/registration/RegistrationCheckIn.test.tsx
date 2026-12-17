import { Suspense } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect, vi } from 'vitest'
import { RegistrationCheckIn, type CheckInSource } from './RegistrationCheckIn'
const personId = 'bd1ff1bb-a55d-474d-b96d-78c4e85cbf32'
const code = '85cb4967-8e81-4727-bee2-f29c62a52871'
const arrival = {
  total: 2,
  duplicate: false,
  checkedAt: '2026-12-17T13:30:00Z',
}
function fixture() {
  const find = vi.fn<CheckInSource['find']>(async () => [
    { id: personId, label: '合成甲' },
  ])
  const arrive = vi.fn<CheckInSource['arrive']>(async () => arrival)
  const scan = vi.fn<CheckInSource['scan']>(async () => code)
  const props = {
    title: '年會',
    allowed: true,
    sessionVersion: 'access1',
    event: 'event',
    version: 'v1',
    source: { find, arrive, scan },
  }
  return { props, scan, find, arrive, user: userEvent.setup() }
}
it('requires an explicit manual confirmation and never treats a name as an identifier', async () => {
  const { props, find, arrive, user, scan } = fixture()
  render(<RegistrationCheckIn {...props} />)
  await user.type(screen.getByLabelText('姓名'), ' 合成甲 {Enter}')
  expect(find).toHaveBeenCalledWith(
    { event: 'event', version: 'v1', search: '合成甲' },
    expect.any(AbortSignal),
  )
  await user.click(await screen.findByRole('button', { name: '選擇合成甲' }))
  expect(arrive).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '確認報到' }))
  await screen.findByText(/已完成報到/)
  expect(arrive).toHaveBeenCalledWith(
    { event: 'event', version: 'v1', personId },
    expect.any(AbortSignal),
  )
  expect(scan).not.toHaveBeenCalled()
  expect(screen.queryByText(/合成甲/)).toBeNull()
})
it('keeps manual lookup available without camera access and clears old results', async () => {
  const { props, scan, user, find } = fixture()
  scan.mockRejectedValueOnce(new Error('denied'))
  find.mockResolvedValueOnce([])
  render(<RegistrationCheckIn {...props} />)
  await user.click(screen.getByRole('button', { name: '開啟相機' }))
  await screen.findByText(/無法使用相機/)
  await user.type(screen.getByLabelText('姓名'), '合成乙{Enter}')
  await screen.findByText(/找不到/)
  await user.type(screen.getByLabelText('姓名'), '甲{Enter}')
  await screen.findByRole('button', { name: '選擇合成甲' })
  await user.clear(screen.getByLabelText('姓名'))
  expect(screen.queryByText(/合成甲/)).toBeNull()
})
it('accepts a single opaque code only and reports an existing arrival without showing the code', async () => {
  const { props, scan, user, arrive } = fixture()
  scan.mockResolvedValueOnce('https://example.invalid/' + code)
  arrive.mockResolvedValueOnce({ ...arrival, duplicate: true })
  render(<RegistrationCheckIn {...props} />)
  await user.click(screen.getByRole('button', { name: '開啟相機' }))
  await screen.findByText(/無效/)
  expect(arrive).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '開啟相機' }))
  await screen.findByText(/已報到過/)
  expect(arrive).toHaveBeenCalledTimes(1)
  expect(arrive).toHaveBeenCalledWith(
    { event: 'event', version: 'v1', code },
    expect.any(AbortSignal),
  )
  expect(document.body.textContent).not.toContain(code)
  expect(screen.getByText(/共 2 人/)).toBeTruthy()
})
it('aborts capture on cancel, version changes and loss of permission', async () => {
  const { props, user, scan, arrive } = fixture()
  const { rerender } = render(<RegistrationCheckIn {...props} />)
  for (const step of ['cancel', 'change', 'deny']) {
    let finish!: (s: string) => void
    scan.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    await user.click(screen.getByRole('button', { name: '開啟相機' }))
    await waitFor(() => expect(finish).toBeDefined())
    const signal = scan.mock.lastCall![1]
    if (step === 'cancel')
      await user.click(screen.getByRole('button', { name: '停止掃描' }))
    else
      rerender(
        <RegistrationCheckIn
          {...props}
          version="v2"
          allowed={step !== 'deny'}
        />,
      )
    expect(signal.aborted).toBe(true)
    finish(code)
  }
  expect(arrive).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('姓名')).toBeNull()
})
it('blocks later actions on a stale event and hides previous personal details', async () => {
  const { props, user, arrive } = fixture()
  arrive.mockResolvedValueOnce('stale')
  render(<RegistrationCheckIn {...props} />)
  await user.click(screen.getByRole('button', { name: '開啟相機' }))
  await screen.findByText(/重新開啟活動/)
  expect(screen.queryByRole('button', { name: '開啟相機' })).toBeNull()
})

it('discards a late scan during route suspension and allows a fresh scan after returning', async () => {
  const { props, scan, user, arrive } = fixture()
  const pending = new Promise<never>(() => {})
  function Page({ away }: { away: boolean }) {
    if (away) throw pending
    return <RegistrationCheckIn {...props} />
  }
  function view(away: boolean) {
    return (
      <Suspense fallback={<p>請稍候</p>}>
        <Page away={away} />
      </Suspense>
    )
  }
  const { rerender } = render(view(false))
  let finish!: (s: string) => void
  scan.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  await user.click(screen.getByRole('button', { name: '開啟相機' }))
  rerender(view(true))
  expect(screen.getByText('請稍候')).toBeTruthy()
  finish(code)
  await Promise.resolve()
  expect(scan.mock.lastCall![1].aborted).toBe(true)
  expect(arrive).not.toHaveBeenCalled()
  rerender(view(false))
  await user.click(await screen.findByRole('button', { name: '開啟相機' }))
  await screen.findByText(/已完成報到/)
  expect(arrive).toHaveBeenCalledTimes(1)
})
it('clears candidate names when the operator changes without an event change', async () => {
  const { props, user } = fixture()
  const { rerender } = render(<RegistrationCheckIn {...props} />)
  await user.type(screen.getByLabelText('姓名'), '甲{Enter}')
  await screen.findByRole('button', { name: '選擇合成甲' })
  rerender(<RegistrationCheckIn {...props} sessionVersion="access2" />)
  expect(screen.queryByText(/合成甲/)).toBeNull()
  expect((screen.getByLabelText('姓名') as HTMLInputElement).value).toBe('')
})

it.each(['forbidden', 'stale'] as const)(
  'does not revive %s access on Suspense restoration',
  async (status) => {
    const { props, arrive, user } = fixture()
    arrive.mockResolvedValueOnce(status)
    const pending = new Promise<never>(() => {})
    function Page({ away }: { away: boolean }) {
      if (away) throw pending
      return <RegistrationCheckIn {...props} />
    }
    function view(away: boolean) {
      return (
        <Suspense fallback={<p>請稍候</p>}>
          <Page away={away} />
        </Suspense>
      )
    }
    const { rerender } = render(view(false))
    await user.click(screen.getByRole('button', { name: '開啟相機' }))
    await screen.findByText(/重新開啟活動/)
    rerender(view(true))
    rerender(view(false))
    expect(screen.queryByRole('button', { name: '開啟相機' })).toBeNull()
    expect(screen.queryByLabelText('姓名')).toBeNull()
  },
)
