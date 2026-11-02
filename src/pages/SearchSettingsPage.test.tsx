import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, it, vi, afterEach } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { SearchSettingsPage } from './SearchSettingsPage'
import { expect } from 'vitest'

const getAccessToken = () => 'synthetic-token'
const refreshAccessToken = vi.fn(async () => null)
vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ getAccessToken, refreshAccessToken, profile: { id: 'admin', email: 'admin@example.test' } }) }))
vi.mock('../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'zh-Hant', messages: { unsavedChanges: '未儲存', discardChanges: '捨棄', cancel: '取消' } }) }))
const initial = { enabled: true, directDailyLimit: 60, groupDailyLimit: 300, revision: 1, updatedAt: '2026-11-03T00:00:00Z', updatedBy: null }
function show() { render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <SearchSettingsPage /> }])} />) }
afterEach(() => vi.unstubAllGlobals())

describe('helper search settings', () => {
  it('loads actual values, validates limits and saves only the reviewed revision', async () => {
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => init?.method === 'PATCH'
      ? Response.json({ settings: { ...initial, directDailyLimit: 80, revision: 2, updatedBy: 'admin' } })
      : Response.json({ settings: initial, history: [] }))
    vi.stubGlobal('fetch', fetcher)
    show()
    const direct = await screen.findByRole('spinbutton', { name: '每人私聊每日上限' })
    expect(direct).toHaveValue(60)
    expect(screen.getByRole('spinbutton', { name: '每群組每日共享上限' })).toHaveValue(300)
    fireEvent.change(direct, { target: { value: '-1' } })
    expect(screen.getByRole('button', { name: '儲存設定' })).toBeDisabled()
    fireEvent.change(direct, { target: { value: '80' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存設定' }))
    await screen.findByText('設定已儲存。')
    const write = fetcher.mock.calls.find(([,init]) => init?.method === 'PATCH')![1]!
    expect(JSON.parse(write.body as string)).toEqual({ enabled: true, directDailyLimit: 80, groupDailyLimit: 300, revision: 1 })
    expect(write.credentials).toBe('omit')
    expect(screen.getByText('admin@example.test')).toBeInTheDocument()
    expect(screen.getByText('60 / 300 → 80 / 300')).toBeInTheDocument()
  })
  it.each([409,503,403])('does not retry a rejected or uncertain write (%s)', async status => {
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => init?.method === 'PATCH'
      ? Response.json({ error: 'unavailable' }, { status }) : Response.json({ settings: initial, history: [] }))
    vi.stubGlobal('fetch', fetcher)
    show()
    fireEvent.change(await screen.findByRole('spinbutton', { name: '每人私聊每日上限' }), { target: { value: '70' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存設定' }))
    await screen.findByRole('alert')
    await waitFor(() => expect(fetcher.mock.calls.filter(([,init]) => init?.method === 'PATCH')).toHaveLength(1))
    if (status === 403) expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    else expect(screen.getByRole('button', { name: '儲存設定' })).toBeDisabled()
  })
})
