import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import App from './App'
import {MockAdminApi} from './lib/mock-api'
import {MockCmsApi, resetMockCmsApi} from './lib/mock-cms-api'

vi.mock('./auth/runtime-config', async importOriginal => ({
  ...await importOriginal<typeof import('./auth/runtime-config')>(),
  recordingTraceEnabled: true,
}))

const recordingId = '00000000-0000-4000-8000-000000000001'
const receipt = {receiptId: 'synthetic-receipt', recordingId, packageId: 'a'.repeat(32), userId: 'synthetic-member', issuedAt: '2026-11-01T00:00:00Z', expiresAt: '2026-12-01T00:00:00Z'}
const investigator = {id: 'investigator-A', email: 'investigator@example.test', permissions: ['cms:recordings:investigate']}

beforeEach(() => {
  document.cookie = 'hhc_admin_locale=en; path=/'
  window.history.pushState({}, '', `/content/recordings/investigations?recordingId=${recordingId}`)
})
afterEach(() => {
  vi.restoreAllMocks()
  resetMockCmsApi()
  sessionStorage.clear()
  document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
})

it('admits the investigation route without granting independent account-read access', async () => {
  vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue(investigator)
  const lookup = vi.spyOn(MockCmsApi.prototype, 'lookupRecordingWatermark').mockResolvedValue(receipt)
  const account = vi.spyOn(MockAdminApi.prototype, 'getUser')
  render(<App config={{mockApi: true}}/>)
  expect(await screen.findByLabelText('Recording ID')).toHaveValue(recordingId)
  fireEvent.change(screen.getByLabelText('Watermark code'), {target: {value: '01234ABCDE'}})
  fireEvent.click(screen.getByRole('button', {name: 'Look up'}))
  expect(await screen.findByText(receipt.userId)).toBeVisible()
  expect(lookup).toHaveBeenCalledOnce()
  expect(account).not.toHaveBeenCalled()
  expect(screen.queryByRole('link', {name: 'Account details'})).toBeNull()
})

it.each(['cms:recordings:read', 'cms:recordings:write', 'cms:bulletins:investigate'])('rejects the route with unrelated permission %s', async permission => {
  vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({...investigator, permissions: [permission]})
  const lookup = vi.spyOn(MockCmsApi.prototype, 'lookupRecordingWatermark')
  const navigateExternal = vi.fn()
  render(<App config={{mockApi: true}} navigateExternal={navigateExternal}/>)
  if (permission === 'cms:recordings:write') {
    await waitFor(() => expect(navigateExternal).toHaveBeenCalledWith('https://www-test.alive.org.tw', true))
  } else {
    expect(await screen.findByRole('heading', {name: 'Access denied'})).toBeVisible()
    expect(navigateExternal).not.toHaveBeenCalled()
  }
  expect(screen.queryByRole('button', {name: 'Look up'})).toBeNull()
  expect(lookup).not.toHaveBeenCalled()
})

it.each(['actor', 'permission'])('aborts an in-flight route lookup after a real auth %s refresh and ignores its late receipt', async change => {
  const profile = vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue(investigator)
  let finish!: (value: typeof receipt) => void
  const lookup = vi.spyOn(MockCmsApi.prototype, 'lookupRecordingWatermark').mockImplementationOnce(() => new Promise(resolve => {finish = resolve}))
  render(<App config={{mockApi: true}}/>)
  await screen.findByLabelText('Watermark code')
  fireEvent.change(screen.getByLabelText('Watermark code'), {target: {value: '01234ABCDE'}})
  fireEvent.click(screen.getByRole('button', {name: 'Look up'}))
  await waitFor(() => expect(lookup).toHaveBeenCalledOnce())
  const signal = lookup.mock.calls[0][1]!
  profile.mockResolvedValue(change === 'actor' ? {...investigator, id: 'investigator-B'} : {...investigator, permissions: ['cms:recordings:read']})
  fireEvent(window, new Event('focus'))
  await waitFor(() => expect(signal.aborted).toBe(true))
  await act(async () => finish(receipt))
  expect(screen.queryByText(receipt.userId)).toBeNull()
  if (change === 'actor') expect(screen.getByLabelText('Watermark code')).toHaveValue('')
  else expect(screen.getByRole('heading', {name: 'Access denied'})).toBeVisible()
})
