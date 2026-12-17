import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { RegistrationPreview } from './RegistrationPreview'

const rows = ['甲', '乙', '丙'].map((label, i) => ({
  id: String(i),
  label,
  confirmed: true,
  balance: i === 2 ? 0 : 3000,
  passportPending: false,
  shuttleBack: true,
  shuttleOut: false,
  selected: false,
}))
it('keeps search and status intersected and discards a stale confirmation', async () => {
  const user = userEvent.setup()
  const view = render(
    <MemoryRouter>
      <RegistrationPreview rows={rows} version="v1" allowed />
    </MemoryRouter>,
  )
  await user.click(screen.getByRole('link', { name: /未繳清/ }))
  const input = screen.getByLabelText('搜尋姓名')
  await user.type(input, '甲')
  await user.click(screen.getByRole('button', { name: '預覽通知 1 人' }))
  expect(
    screen.getByRole('heading', { name: '核對收件範圍' }),
  ).toBeInTheDocument()
  view.rerender(
    <MemoryRouter>
      <RegistrationPreview rows={rows} version="v2" allowed />
    </MemoryRouter>,
  )
  expect(screen.queryByRole('heading', { name: '核對收件範圍' })).toBeNull()
  await user.clear(input)
  await user.type(input, '丙')
  expect(screen.getByRole('button', { name: '預覽通知 0 人' })).toBeDisabled()
  await user.selectOptions(screen.getByLabelText('繳費狀態'), 'all')
  expect(screen.getByRole('button', { name: '預覽通知 1 人' })).toBeEnabled()
  await user.selectOptions(screen.getByLabelText('繳費狀態'), 'outstanding')
  expect(screen.getByRole('button', { name: '預覽通知 0 人' })).toBeDisabled()
  view.rerender(
    <MemoryRouter>
      <RegistrationPreview rows={rows} version="v2" allowed={false} />
    </MemoryRouter>,
  )
  expect(screen.queryByLabelText('搜尋姓名')).toBeNull()
})
