import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import {
  RegistrationOverview,
  type OverviewSource,
} from './RegistrationOverview'

const event = 'ddb9c3a6-8428-4f29-8a21-0ae341582716'
const base = '/registrations/' + event
const snapshot = {
  contextVersion: 'r1',
  event,
  asOf: '2026-12-17T12:00:00Z',
  overdue: { requests: 2, people: 3 },
  outstanding: { people: 2, balance: 6000 },
  documents: 0,
  outbound: 3,
  inbound: 5,
  confirmed: 6,
}
function fixture() {
  const read = vi.fn<OverviewSource>(async () => snapshot)
  const props = {
    read,
    event,
    title: '教會年會',
    contextVersion: 'r1',
    allowed: [
      'people',
      'settings',
      'review',
      'finance',
      'documents',
      'shuttle',
      'checkIn',
      'summary',
    ] as const,
  }
  return { props, read }
}

it('puts work before optional statistics and preserves exact conditions in links', async () => {
  const { props } = fixture()
  render(
    <MemoryRouter>
      <RegistrationOverview {...props} />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('link', { name: /逾期審核/ }),
  ).toHaveTextContent('2 件')
  expect(screen.getByRole('link', { name: /逾期審核/ })).toHaveTextContent(
    '3 人',
  )
  const bill = screen.getByRole('link', { name: /未繳清/ })
  expect(bill).toHaveTextContent('NT$ 6,000')
  expect(bill).toHaveTextContent('2 人')
  expect(bill).toHaveAttribute('href', base + '/people?status=outstanding')
  expect(screen.getByRole('link', { name: /待補件/ })).toHaveTextContent('0 人')
  expect(screen.getByRole('link', { name: /去程待分車/ })).toHaveAttribute(
    'href',
    base + '/assign?direction=outbound&status=unassigned',
  )
  expect(screen.getByRole('link', { name: /回程待分車/ })).toHaveTextContent(
    '5 人',
  )
  expect(screen.getByRole('link', { name: /現場報到/ })).toHaveAttribute(
    'href',
    base + '/scan',
  )
  expect(screen.getByText('報名統計').closest('details')).not.toHaveAttribute(
    'open',
  )
  await userEvent.click(screen.getByText('報名統計'))
  expect(screen.getByText('已確認 6 人')).toBeVisible()
})

it('removes amounts and stale responses immediately after a role change', async () => {
  const { props, read } = fixture()
  const view = render(
    <MemoryRouter>
      <RegistrationOverview {...props} />
    </MemoryRouter>,
  )
  await screen.findByText('NT$ 6,000')
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} allowed={['people', 'documents']} />
    </MemoryRouter>,
  )
  expect(screen.queryByText('NT$ 6,000')).toBeNull()
  await screen.findByRole('link', { name: /待補件/ })
  expect(
    screen.queryByRole('link', { name: /未繳清|分車|設定|現場報到/ }),
  ).toBeNull()
  expect(screen.queryByText('報名統計')).toBeNull()
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} contextVersion="r2" />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(/重新/)
  expect(screen.queryByText('NT$ 6,000')).toBeNull()
  expect(read.mock.calls[0][1].aborted).toBe(true)
})

it('never reads with missing authority or invalid event, and retries without inventing counts', async () => {
  const { props, read } = fixture()
  const view = render(
    <MemoryRouter>
      <RegistrationOverview {...props} allowed={[]} />
    </MemoryRouter>,
  )
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} event="../other" />
    </MemoryRouter>,
  )
  expect(read).not.toHaveBeenCalled()
  read.mockRejectedValueOnce(Error('offline'))
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} />
    </MemoryRouter>,
  )
  await waitFor(() => expect(screen.getByRole('alert')).toBeVisible())
  expect(screen.queryByText('0 人')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '重新載入' }))
  await screen.findByRole('link', { name: /未繳清/ })
  expect(read).toHaveBeenCalledTimes(2)
})

it('keeps authorized check-in independent of summary availability', async () => {
  const { props, read } = fixture()
  const view = render(
    <MemoryRouter>
      <RegistrationOverview {...props} allowed={['checkIn']} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: /現場報到/ })).toHaveAttribute(
    'href',
    base + '/scan',
  )
  expect(read).not.toHaveBeenCalled()
  read.mockRejectedValueOnce(Error('offline'))
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} />
    </MemoryRouter>,
  )
  await screen.findByRole('alert')
  expect(screen.getByRole('link', { name: /現場報到/ })).toHaveAttribute(
    'href',
    base + '/scan',
  )
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} allowed={['documents', 'finance']} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('無法查看')
  expect(read).toHaveBeenCalledTimes(1)
})

it('never revives an old balance after a delayed response', async () => {
  const { props, read } = fixture()
  let finish!: (value: typeof snapshot) => void
  read
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce({
      ...snapshot,
      contextVersion: 'r2',
      outstanding: { people: 2, balance: 5000 },
    })
  const view = render(
    <MemoryRouter>
      <RegistrationOverview {...props} />
    </MemoryRouter>,
  )
  view.rerender(
    <MemoryRouter>
      <RegistrationOverview {...props} contextVersion="r2" />
    </MemoryRouter>,
  )
  await screen.findByText('NT$ 5,000')
  finish(snapshot)
  await Promise.resolve()
  expect(read.mock.calls[0][1].aborted).toBe(true)
  expect(screen.getByText('NT$ 5,000')).toBeVisible()
  expect(screen.queryByText('NT$ 6,000')).toBeNull()
})
