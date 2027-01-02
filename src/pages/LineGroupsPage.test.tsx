import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { registry, type Group } from '../lib/line-groups'
import { LineGroupsPage } from './LineGroupsPage'

const auth = vi.hoisted(() => ({
  profile: { id: 'owner', roles: ['admin'], is_active: true, is_email_verified: true },
  getAccessToken: vi.fn(() => 'synthetic'),
  refreshAccessToken: vi.fn(),
}))
vi.mock('../auth/auth-context', () => ({ useAuth: () => auth }))
const api = vi.fn<typeof fetch>()
const group: Group = {
  id: '44000000-0000-4000-8000-000000000001', generation: 3, revision: 2, retentionDays: 90,
  name: 'Group A', status: 'pending', collect: [], announcement: 'none', requested: true,
  lastChange: '2026-10-01T10:00:00Z',canRegister: true, canConfigure: false, canDisable: true,
}
const confirmationId = '44000000-0000-4000-8000-000000000002'
const preview = (item = group) => ({ v: 1, item, disclosure: 'Verified announcement.', confirmationId, expiresAt: new Date(Date.now() + 290000).toISOString() })
const list = (...items: Group[]) => Response.json({ v: 1, items })
const body = (index: number) => JSON.parse(String(api.mock.calls[index][1]?.body))
const button = (name: string) => screen.findByRole('button', { name })
beforeEach(() => {
  auth.profile.roles = ['admin']
  auth.profile.id = 'owner'
  auth.refreshAccessToken.mockReset()
  auth.getAccessToken.mockReturnValue('synthetic')
  api.mockReset()
  vi.stubGlobal('fetch', api)
})
afterEach(() => vi.unstubAllGlobals())

it('registers only after the server preview, without implicit analysis or user grants', async () => {
  const user = userEvent.setup()
  const item = { ...group, canRegister: false, status: 'provisioning' as const, announcement: 'reply_expired' as const }
  api.mockResolvedValueOnce(list(group)).mockResolvedValueOnce(Response.json(preview()))
    .mockResolvedValueOnce(Response.json({ v: 1, item })).mockResolvedValueOnce(list(item))
  render(<LineGroupsPage />)
  await user.click(await button('Register group'))
  await user.click(screen.getByRole('switch', { name: 'Images' }))
  await user.click(await button('Preview'))
  expect(await screen.findByText('Verified announcement.')).toBeVisible()
  expect(api).toHaveBeenCalledTimes(2)
  expect(body(1)).toEqual({ v:1, generation:3, expectedRevision:2, action:'preview', intent:'register', collect:['image'], retentionDays:90 })
  await user.click(await button('Confirm Register group'))
  expect(await screen.findByText(/approving administrator/)).toHaveTextContent('15 seconds')
  expect(body(2)).toEqual({ v:1, action:'confirm', confirmationId })
  const keys = new Set<string>()
  for (const [url, init] of api.mock.calls) {
    expect(url).toBe('/api/ai/v1/registrations' + (init?.method === 'POST' ? '/' + group.id + '/confirm' : ''))
    expect(init).toMatchObject({ redirect:'error', credentials:'omit', cache:'no-store' })
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer synthetic')
    if (init?.method === 'POST') keys.add(new Headers(init.headers).get('Idempotency-Key') ?? '')
  }
  expect(keys.size).toBe(2)
  for (const key of keys) expect(key).toMatch(/^[a-f0-9-]{36}$/)
})

it('allows emergency disable without group membership and cancels without a grant', async () => {
  const item = { ...group, status:'provisioning' as const, canRegister:false, announcement:'unknown' as const }
  api.mockResolvedValueOnce(list(item)).mockResolvedValueOnce(Response.json(preview(item)))
    .mockResolvedValueOnce(Response.json({ v:1,item })).mockResolvedValueOnce(list(item))
  render(<LineGroupsPage />)
  expect(await screen.findByText(/Do not resend/)).toBeVisible()
  expect(screen.queryByText(/approving administrator/)).toBeNull()
  await userEvent.click(await button('Disable and revoke sources'))
  await userEvent.click(await button('Cancel'))
  await waitFor(() => expect(api).toHaveBeenCalledTimes(4))
  expect(body(2)).toEqual({ v:1,action:'cancel',confirmationId })
})

it('clears stale review and refuses a confirmation after the session changes', async () => {
  api.mockResolvedValueOnce(list(group)).mockResolvedValueOnce(Response.json(preview()))
  render(<LineGroupsPage />)
  await userEvent.click(await button('Disable and revoke sources'))
  await screen.findByText('Verified announcement.')
  auth.getAccessToken.mockReturnValue('other-session')
  await userEvent.click(await button('Confirm Disable and revoke sources'))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByText('Verified announcement.')).toBeNull()
  expect(api).toHaveBeenCalledTimes(2)
})

it('does not replay a mutation on 401 and removes stale controls', async () => {
  api.mockResolvedValueOnce(list(group)).mockResolvedValueOnce(new Response(null,{status:401}))
  render(<LineGroupsPage />)
  await userEvent.click(await button('Disable and revoke sources'))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByText('Group A')).toBeNull()
  expect(api).toHaveBeenCalledTimes(2)
  expect(auth.refreshAccessToken).not.toHaveBeenCalled()
})

it('denies non-admin and discards a pending read after an account switch', async () => {
  auth.profile.roles = ['member']
  const page = render(<LineGroupsPage />)
  expect(api).not.toHaveBeenCalled()
  auth.profile.roles = ['admin']
  let done!: (response:Response) => void
  api.mockReturnValueOnce(new Promise(resolve => { done = resolve })).mockResolvedValueOnce(list())
  page.rerender(<LineGroupsPage />)
  auth.profile.id = 'new-owner'
  page.rerender(<LineGroupsPage />)
  done(list(group))
  await screen.findByText(/No groups yet/)
  expect(api.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(screen.queryByText('Group A')).toBeNull()
})

it('requires explicit analysis consent before enabling preparation and sends only settings', async () => {
  const item:Group = { ...group, status:'active', pendingSettings:false, announcement:'delivered', canRegister:false, canConfigure:true,
    settings: {purposes:[],collect:[],analyze:[],prepare:[],timeZone:'Asia/Taipei',replies:'on_request',reminderConfigured:false} }
  api.mockResolvedValueOnce(list(item)).mockResolvedValueOnce(Response.json(preview(item)))
  render(<LineGroupsPage />)
  await userEvent.click(await button('Change capabilities'))
  expect(screen.getByRole('switch',{name:'Songs'})).toBeDisabled()
  await userEvent.click(screen.getByRole('switch',{name:'Text'}))
  await userEvent.click(screen.getByRole('switch',{name:'Songs'}))
  await userEvent.click(await button('Preview'))
  await screen.findByText('Verified announcement.')
  expect(body(1).settings).toEqual({purposes:[],collect:[],analyze:['text'],prepare:['songs'],timeZone:'Asia/Taipei',replies:'on_request',reminderUserIds:[]})
})

it('rejects malformed, expired, mismatched and replayed previews locally', async () => {
  const client = registry('synthetic',new AbortController().signal)
  for (const patch of [{expiresAt:new Date(0).toISOString()}, {item:{...group,generation:4}}, {item:{...group,id:confirmationId}}, {disclosure:''}]) {
    api.mockResolvedValueOnce(Response.json({...preview(),...patch}))
    await expect(client.preview(group,{intent:'disable'})).rejects.toThrow()
  }
  await expect(client.finish({...preview(), expiresAt:new Date(0).toISOString()},'confirm')).rejects.toThrow()
  await expect(client.preview({...group,id:'../other'},{intent:'disable'})).rejects.toThrow()
  expect(api).toHaveBeenCalledTimes(4)
})

it('refreshes a rejected read once and never converts it to a write', async () => {
  auth.refreshAccessToken.mockImplementationOnce(async () => {
    auth.getAccessToken.mockReturnValue('fresh')
    return 'fresh'
  })
  api.mockResolvedValueOnce(new Response(null, {status:401})).mockResolvedValueOnce(list(group))
  render(<LineGroupsPage />)
  expect(await screen.findByText('Group A')).toBeVisible()
  expect(auth.refreshAccessToken).toHaveBeenCalledWith('synthetic')
  expect(api.mock.calls.map(([,init]) => init?.method)).toEqual(['GET','GET'])
})
