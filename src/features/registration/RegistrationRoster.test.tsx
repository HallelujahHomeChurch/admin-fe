import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { RegistrationRoster, type RosterSource } from './RegistrationRoster'

function fixture() {
  const row = { id: '1', label: '合成甲', balance: 3000 }
  const query = vi.fn<RosterSource['query']>(
    async ({ search, status, page }) => {
      const empty = search === '空' || status === 'settled'
      return {
        selection: 'selection-v2',
        total: empty ? 0 : search ? 1 : 24,
        rows: empty ? [] : [{ ...row, id: String(page) }],
      }
    },
  )
  const preview = vi.fn<RosterSource['preview']>(async () => ({
    id: 'preview-1',
    expiresAt: Date.now() + 300000,
    recipients: ['合成甲'],
    count: 1,
  }))
  const confirm = vi.fn<RosterSource['confirm']>(async () => 'queued')
  const props = {
    event: 'annual',
    title: '年會',
    version: 'v1',
    read: true,
    finance: true,
    notify: true,
    template: {
      id: 't1',
      message: '請核對您的報名餘額。',
      scheduledAt: Date.now() + 3600000,
      channel: 'email' as const,
    },
    source: { query, preview, confirm },
  }
  return { props, query, preview, confirm }
}

it('uses the full selection, never confirms on preview, retries the original operation after response loss', async () => {
  const { props, query, preview, confirm } = fixture()
  const user = userEvent.setup()
  render(<RegistrationRoster {...props} />)
  await screen.findByRole('button', { name: '核對通知對象（24 人）' })
  await user.type(screen.getByLabelText('搜尋姓名'), '甲')
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（1 人）' }),
  )
  expect(query.mock.lastCall?.[0]).toMatchObject({
    search: '甲',
    status: 'outstanding',
    page: 1,
  })
  expect(preview.mock.lastCall?.[0]).toMatchObject({
    selection: 'selection-v2',
    event: 'annual',
    version: 'v1',
  })
  expect(confirm).not.toHaveBeenCalled()
  confirm.mockRejectedValueOnce(new Error('unknown'))
  await user.click(
    await screen.findByRole('button', { name: '確認排程（1 人）' }),
  )
  await user.click(await screen.findByRole('button', { name: '重試原排程' }))
  expect(confirm.mock.calls[0][0]).toEqual(confirm.mock.calls[1][0])
  expect(confirm.mock.calls[0][0].operation).not.toBe(
    preview.mock.calls[0][0].operation,
  )
  expect(await screen.findByText(/已建立排程/)).toBeInTheDocument()
})
it('blocks old and empty selections, discards the old view when authority changes', async () => {
  const { props, preview, confirm } = fixture()
  const user = userEvent.setup()
  const view = render(<RegistrationRoster {...props} />)
  await user.selectOptions(screen.getByLabelText('繳費狀態'), 'settled')
  expect(await screen.findByText(/沒有符合/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /確認排程/ })).toBeNull()
  await user.selectOptions(screen.getByLabelText('繳費狀態'), 'outstanding')
  preview.mockResolvedValueOnce({
    id: 'stale',
    expiresAt: Date.now() - 1,
    count: 1,
    recipients: ['合成甲'],
  })
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（24 人）' }),
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(/重新查詢/)
  expect(confirm).not.toHaveBeenCalled()
  view.rerender(<RegistrationRoster {...props} read={false} />)
  expect(screen.getByRole('alert')).toHaveTextContent(/權限/)
  expect(screen.queryByText('合成甲')).toBeNull()
})
it('aborts a prior request, rejects late results, requires a fresh review on conflict', async () => {
  const { props, query, confirm } = fixture()
  const user = userEvent.setup()
  query.mockImplementationOnce(() => new Promise(() => {}))
  const view = render(<RegistrationRoster {...props} />)
  await waitFor(() => expect(query).toHaveBeenCalled())
  view.rerender(<RegistrationRoster {...props} version="v2" />)
  expect(query.mock.calls[0][1].aborted).toBe(true)
  await user.type(screen.getByLabelText('搜尋姓名'), '甲')
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（1 人）' }),
  )
  confirm.mockResolvedValueOnce('stale')
  await user.click(
    await screen.findByRole('button', { name: '確認排程（1 人）' }),
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(/重新查詢/)
  expect(screen.queryByRole('button', { name: /確認排程/ })).toBeNull()
})

it('preserves confirmation recovery across an equivalent source rerender and names the actual filter', async () => {
  const { props, query, confirm } = fixture()
  const user = userEvent.setup()
  const view = render(<RegistrationRoster {...props} />)
  await user.type(screen.getByLabelText('搜尋姓名'), '甲')
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（1 人）' }),
  )
  confirm.mockRejectedValueOnce(new Error('unknown'))
  await user.click(
    await screen.findByRole('button', { name: '確認排程（1 人）' }),
  )
  await screen.findByRole('button', { name: '重試原排程' })
  const count = query.mock.calls.length
  view.rerender(<RegistrationRoster {...props} source={{ ...props.source }} />)
  await new Promise((resolve) => setTimeout(resolve, 260))
  expect(query).toHaveBeenCalledTimes(count)
  expect(screen.getByText(/姓名包含「甲」/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '重試原排程' }))
  expect(await screen.findByText(/已建立排程/)).toBeInTheDocument()
})

it('retains the original preview operation after a lost reply, then clears names on expiry', async () => {
  const { props, preview, confirm } = fixture()
  const user = userEvent.setup()
  preview
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(async () => ({
      id: 'preview-1',
      expiresAt: Date.now() + 650,
      recipients: ['合成甲'],
      count: 1,
    }))
  render(<RegistrationRoster {...props} />)
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（24 人）' }),
  )
  await user.click(await screen.findByRole('button', { name: '重試原預覽' }))
  expect(preview.mock.calls[0][0].operation).toBe(
    preview.mock.calls[1][0].operation,
  )
  confirm.mockRejectedValueOnce(new Error('unknown'))
  await user.click(
    await screen.findByRole('button', { name: '確認排程（1 人）' }),
  )
  await screen.findByText(/預覽已到期/)
  expect(screen.queryByText('合成甲')).toBeNull()
  expect(screen.getByRole('button', { name: '重試原排程' })).toBeEnabled()
})
it('releases an aborted preview even when the adapter never resolves', async () => {
  const { props, preview } = fixture()
  const user = userEvent.setup()
  preview.mockImplementationOnce(() => new Promise(() => {}))
  render(<RegistrationRoster {...props} />)
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（24 人）' }),
  )
  await user.type(screen.getByLabelText('搜尋姓名'), '甲')
  await user.click(
    await screen.findByRole('button', { name: '核對通知對象（1 人）' }),
  )
  expect(preview.mock.calls[0][1].aborted).toBe(true)
  expect(
    await screen.findByRole('button', { name: '確認排程（1 人）' }),
  ).toBeEnabled()
})
it('requeries a valid page after shrinkage and restores keyboard focus', async () => {
  const { props, query } = fixture()
  const user = userEvent.setup()
  render(<RegistrationRoster {...props} />)
  const next = await screen.findByRole('button', { name: '下一頁' })
  query.mockResolvedValueOnce({ selection: 'old', total: 3, rows: [] })
  next.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(query).toHaveBeenCalledTimes(3))
  expect(query.mock.calls[2][0].page).toBe(1)
  await waitFor(() => expect(screen.getByRole('table')).toHaveFocus())
})

it('keeps a readable roster when a reminder selection is unavailable', async () => {
  const { props, query, preview } = fixture()
  query.mockResolvedValueOnce({
    total: 1,
    rows: [{ id: 'a', label: '合成甲', balance: 3000 }],
  })
  render(<RegistrationRoster {...props} />)
  expect(await screen.findByText('合成甲')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /核對通知對象/ })).toBeDisabled()
  expect(screen.getByText(/無法核對完整收件範圍/)).toBeInTheDocument()
  expect(preview).not.toHaveBeenCalled()
})

it('hides payment filters and amounts on losing finance permission', async () => {
  const { props, query } = fixture()
  const { rerender } = render(<RegistrationRoster {...props} />)
  expect(await screen.findByText('NT$ 3,000')).toBeInTheDocument()
  rerender(<RegistrationRoster {...props} finance={false} />)
  expect(screen.queryByText('NT$ 3,000')).not.toBeInTheDocument()
  expect(await screen.findByText('合成甲')).toBeInTheDocument()
  expect(query.mock.lastCall?.[0].status).toBe('all')
  expect(screen.queryByText('未收餘額')).not.toBeInTheDocument()
  expect(screen.queryByText('NT$ 3,000')).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: /核對通知對象/ }),
  ).not.toBeInTheDocument()
})

it.each(['forbidden', 'stale'] as const)(
  'clears the roster on a definitive preview rejection %s',
  async (outcome) => {
    const { props, preview } = fixture()
    const user = userEvent.setup()
    preview.mockResolvedValueOnce(outcome)
    render(<RegistrationRoster {...props} />)
    await user.click(
      await screen.findByRole('button', { name: '核對通知對象（24 人）' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      outcome === 'forbidden' ? /權限/ : /失效/,
    )
    expect(screen.queryByText('合成甲')).toBeNull()
    expect(screen.queryByText('NT$ 3,000')).toBeNull()
    expect(screen.queryByRole('button', { name: '重試原預覽' })).toBeNull()
  },
)

it('keeps focus in search when a page request is superseded', async () => {
  const { props, query } = fixture()
  const user = userEvent.setup()
  render(<RegistrationRoster {...props} />)
  await user.click(await screen.findByRole('button', { name: '下一頁' }))
  await user.type(screen.getByLabelText('搜尋姓名'), '甲')
  await screen.findByRole('button', { name: '核對通知對象（1 人）' })
  expect(query.mock.lastCall?.[0].page).toBe(1)
  expect(screen.getByLabelText('搜尋姓名')).toHaveFocus()
  await user.click(screen.getByRole('button', { name: '清除搜尋' }))
  await screen.findByRole('button', { name: '下一頁' })
  expect(query.mock.lastCall?.[0]).toMatchObject({ page: 1, search: '' })
  expect(screen.getByLabelText('搜尋姓名')).toHaveFocus()
})

it('refreshes the selected page after collection and never offers settled or read-only rows', async () => {
  const { props, query } = fixture()
  const payments = {
    lookup: vi.fn(
      async (scope: { person: string; event: string; version: string }) => ({
        ...scope,
        currency: 'TWD' as const,
        ledger: 'l1',
        items: [
          {
            person: scope.person,
            label: '合成甲',
            item: 'fee',
            title: '報名費',
            due: 3000,
          },
        ],
      }),
    ),
    post: vi.fn(async () => 'recorded' as const),
  }
  const user = userEvent.setup()
  const v = render(
    <RegistrationRoster {...props} payments={payments} finance={false} />,
  )
  await screen.findByText('合成甲')
  expect(screen.queryByRole('button', { name: /收款/ })).toBeNull()
  expect(payments.lookup).not.toHaveBeenCalled()
  v.rerender(<RegistrationRoster {...props} payments={payments} />)
  await user.click(await screen.findByRole('button', { name: '為合成甲收款' }))
  await user.click(await screen.findByRole('button', { name: '核對款項' }))
  query.mockResolvedValueOnce({
    total: 1,
    selection: 's3',
    rows: [{ id: '1', label: '合成甲', balance: 0 }],
  })
  await user.click(screen.getByRole('button', { name: '確認入帳' }))
  await screen.findByText(/收款已入帳/)
  await screen.findByRole('cell', { name: '已繳清' })
  expect(screen.queryByRole('button', { name: /收款/ })).toBeNull()
  expect(payments.post).toHaveBeenCalledTimes(1)
  expect(query).toHaveBeenCalledTimes(3)
})
it.each(['lookup', 'post'])(
  'blocks the roster on a forbidden collection %s',
  async (at) => {
    const { props, query } = fixture()
    const payments = {
      lookup: async (scope: {
        event: string
        version: string
        person: string
      }) =>
        at === 'lookup'
          ? ('forbidden' as const)
          : {
              ...scope,
              ledger: 'v1',
              currency: 'TWD' as const,
              items: [
                {
                  person: scope.person,
                  item: 'room',
                  title: '住宿',
                  label: '合成甲',
                  due: 3000,
                },
              ],
            },
      post: async () => 'forbidden' as const,
    }
    const user = userEvent.setup()
    render(<RegistrationRoster {...props} payments={payments} />)
    await user.click(
      await screen.findByRole('button', { name: '為合成甲收款' }),
    )
    if (at === 'post') {
      await user.click(await screen.findByRole('button', { name: '核對款項' }))
      await user.click(screen.getByRole('button', { name: '確認入帳' }))
    }
    await screen.findByText(/權限已變更，請重新進入活動/)
    expect(screen.queryByText('合成甲')).toBeNull()
    expect(query).toHaveBeenCalledTimes(1)
  },
)
