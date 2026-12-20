import {render, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter} from 'react-router-dom'
import {expect, it, vi} from 'vitest'
import {useAuth} from '../auth/auth-context'
import {LoginPage} from './LoginPage'

vi.mock('../auth/auth-context', () => ({useAuth:vi.fn()}))

it('recovers a failed login start and keeps a pathname-only return intact', async () => {
  const signIn = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(null)
  vi.mocked(useAuth).mockReturnValue({signIn} as never)
  const pathname = '/data-requests/example'
  render(<MemoryRouter initialEntries={[{pathname:'/login',state:{from:{pathname}}}]}><LoginPage /></MemoryRouter>)
  await screen.findByRole('alert')
  expect(signIn).toHaveBeenCalledTimes(1)
  await userEvent.click(screen.getByRole('button',{name:'Try again'}))
  await waitFor(() => expect(signIn.mock.calls).toEqual([[pathname],[pathname]]))
})
