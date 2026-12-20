import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../../App'
import { MockAdminApi } from '../../lib/mock-api'

const api = vi.hoisted(() => ({
  inbox: vi.fn(async () => []),
  count: vi.fn(async () => 2),
}))
vi.mock('@hallelujahhomechurch/operations-client/secure-transfer', () => ({ passwordStaffTransfers: () => api }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  sessionStorage.clear()
})

const profile = { id:'receiver', email:'r@example.test', is_active:true, is_email_verified:true }

it('opens the inbox from a receive-only home and shows a single sidebar count', async () => {
  vi.stubEnv('VITE_SECURE_TRANSFER_ENABLED','true')
  vi.spyOn(MockAdminApi.prototype,'me').mockResolvedValue({...profile,permissions:['operations:secure-transfer:receive']})
  window.history.pushState({}, '', '/')
  render(<App config={{mockApi:true}}/>)
  expect(await screen.findByText('You have no unopened messages.',{}, {timeout:5000})).toBeVisible()
  expect(window.location.pathname).toBe('/secure')
  await waitFor(() => expect(api.count).toHaveBeenCalledOnce())
  expect(await screen.findByRole('link',{name:'Secure transfer inbox (2)'})).toBeInTheDocument()
})

it('does not poll for wildcard users even at a direct link',async () => {
  vi.stubEnv('VITE_SECURE_TRANSFER_ENABLED','true')
  vi.spyOn(MockAdminApi.prototype,'me').mockResolvedValue({...profile,permissions:['*']})
  window.history.pushState({}, '', '/secure')
  render(<App config={{mockApi:true}}/>)
  expect(await screen.findByRole('heading',{name:'Access denied'})).toBeInTheDocument()
  expect(api.count).not.toHaveBeenCalled()
  expect(api.inbox).not.toHaveBeenCalled()
})
