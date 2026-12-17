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
