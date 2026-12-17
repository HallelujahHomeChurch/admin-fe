import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect, vi } from 'vitest'
import {
  RegistrationDocuments,
  type DocumentSource,
  type DocumentList,
} from './RegistrationDocuments'
function fixture() {
  const scope = { event: 'annual', version: 'v1' }
  const list: DocumentList = {
    ...scope,
    selection: 'q',
    expiresAt: Date.now() + 300000,
    rows: [
      { id: '1', label: '合成甲', ticket: 'group', status: 'eligible' },
      { id: '2', label: '合成乙', ticket: 'self', status: 'missing' },
      { id: '3', label: '合成丙', ticket: 'self', status: 'complete' },
      { id: '4', label: '合成丁', ticket: 'group', status: 'verify' },
    ],
  }
  const read = vi.fn<DocumentSource['read']>(async () => list)
  const preview = vi.fn<DocumentSource['preview']>(async (input) => ({
    ...input,
    ids: ['1'],
    expiresAt: Date.now() + 60000,
  }))
  const props = {
    ...scope,
    title: '合成年會',
    allowed: true,
    canReview: true,
    source: { read, preview },
  }
  return { props, list, read, preview, user: userEvent.setup() }
}
it('shows missing self-purchase documents but only reviews the exact eligible group intersection', async () => {
  const { props, preview, user } = fixture()
  render(<RegistrationDocuments {...props} />)
  const self = await screen.findByRole('row', { name: /合成乙/ })
  expect(self).toHaveTextContent('待補件')
  expect(self).toHaveTextContent('自購')
  await user.click(screen.getByRole('button', { name: '核對團體名單（1 人）' }))
  const modal = within(await screen.findByRole('dialog'))
  expect(preview.mock.calls[0][0]).toEqual({
    event: 'annual',
    version: 'v1',
    selection: 'q',
  })
  expect(modal.getByText('合成甲')).toBeInTheDocument()
  expect(modal.queryByText(/合成乙|合成丙|合成丁/)).toBeNull()
  expect(modal.queryByRole('link')).toBeNull()
  await user.click(modal.getByRole('button', { name: '完成核對' }))
  await user.click(screen.getByRole('button', { name: '只看待補件' }))
  expect(screen.queryByText('合成甲')).toBeNull()
  expect(screen.queryByRole('button', { name: /核對團體名單/ })).toBeNull()
})
it('does not show a changed or expanded audience', async () => {
  const { props, preview, user } = fixture()
  preview.mockImplementationOnce(async (input) => ({
    ...input,
    ids: ['3'],
    expiresAt: Date.now() + 60000,
  }))
  render(<RegistrationDocuments {...props} />)
  await user.click(await screen.findByRole('button', { name: /核對團體名單/ }))
  await screen.findByText(/資料已變更/)
  expect(screen.queryByText('合成甲')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('blocks revocation, ignores delayed previews and never presents an export action', async () => {
  const { props, read, preview, user } = fixture()
  const view = render(<RegistrationDocuments {...props} allowed={false} />)
  expect(read).not.toHaveBeenCalled()
  view.rerender(<RegistrationDocuments {...props} canReview={false} />)
  await screen.findByText('合成甲')
  expect(
    screen.queryByRole('button', { name: /核對團體名單|匯出|下載/ }),
  ).toBeNull()
  view.rerender(<RegistrationDocuments {...props} />)
  preview.mockImplementationOnce(() => new Promise(() => {}))
  await user.click(await screen.findByRole('button', { name: /核對團體名單/ }))
  view.rerender(<RegistrationDocuments {...props} allowed={false} />)
  expect(preview.mock.calls[0][1].aborted).toBe(true)
  expect(screen.queryByText('合成甲')).toBeNull()
})
it('expires an open review and erases the names', async () => {
  const { props, preview, user } = fixture()
  preview.mockImplementationOnce(async (input) => ({
    ...input,
    ids: ['1'],
    expiresAt: Date.now() + 500,
  }))
  render(<RegistrationDocuments {...props} />)
  await user.click(await screen.findByRole('button', { name: /核對團體名單/ }))
  await screen.findByRole('dialog')
  await screen.findByText(/資料已變更/)
  expect(screen.queryByText('合成甲')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('refuses duplicate rows and inconsistent purchase status', async () => {
  const { props, list, preview } = fixture()
  list.rows.push(list.rows[0])
  render(<RegistrationDocuments {...props} />)
  await screen.findByText(/資料已變更/)
  expect(preview).not.toHaveBeenCalled()
  expect(screen.queryByText('合成甲')).toBeNull()
})
