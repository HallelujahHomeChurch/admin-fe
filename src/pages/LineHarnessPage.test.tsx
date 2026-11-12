import { render, screen, fireEvent } from '@testing-library/react'
import { it, expect, vi, afterEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { LineHarnessPage } from './LineHarnessPage'
const getAccessToken = () => 'synthetic',
  refreshAccessToken = async () => null
let actor = 'admin-a'
vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({
    profile: { id: actor },
    getAccessToken,
    refreshAccessToken,
  }),
}))
vi.mock('../preferences/locale-context', () => ({
  useLocale: () => ({ locale: 'zh-Hant' }),
}))
afterEach(() => {
  vi.unstubAllGlobals()
  actor = 'admin-a'
})
const id = '11111111-1111-4111-8111-111111111111'
function fixture(state = 'draft') {
  const calls: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: init.body ? JSON.parse(String(init.body)) : null,
      })
      if (url.endsWith('/groups')) return Response.json({ groups: [] })
      if (url.endsWith('/collections/search'))
        return Response.json({ collections: [], hasMore: false })
      return Response.json({
        id,
        state,
        revision: 1,
        sharing: false,
        audience: [],
        expiresAt: '2099-01-01T00:00:00Z',
      })
    }),
  )
  return calls
}
it('saving setup clearly remains pending the original group announcement', async () => {
  const calls = fixture()
  render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  await screen.findByText('帳號已綁定；群組等待確認')
  fireEvent.click(screen.getByRole('button', { name: '儲存並回群組預覽' }))
  expect(
    await screen.findAllByText(/設定儲存不代表原件已保存/),
  ).not.toHaveLength(0)
  expect(
    calls.filter((c) => c.body && 'sharing' in (c.body as object)),
  ).toEqual([
    {
      url: `/api/line/harness/admin/setups/${id}`,
      body: { sharing: false, expectedRevision: 1 },
    },
  ])
  expect(screen.queryByText('群組已啟用')).not.toBeInTheDocument()
})
it('an unbound continuation cannot submit setup or claim successful activation', async () => {
  fixture('binding_required')
  render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  await screen.findByText(/私聊 Bot/)
  expect(
    screen.queryByRole('button', { name: '儲存並回群組預覽' }),
  ).not.toBeInTheDocument()
})
it('account switch discards the old confirmation while its response is still pending', async () => {
  let resolve!: (r: Response) => void
  const fetcher = vi.fn(async (url: string) => {
    if (url.endsWith('/groups'))
      return Response.json({
        groups: [
          {
            id,
            state: 'active',
            revision: '1',
            source_count: 1,
            failed_count: 0,
          },
        ],
      })
    if (url.endsWith('/preview'))
      return new Promise<Response>((r) => {
        resolve = r
      })
    return Response.json({ collections: [], hasMore: false })
  })
  vi.stubGlobal('fetch', fetcher)
  const view = render(
    <MemoryRouter>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: '預覽暫停' }))
  actor = 'admin-b'
  view.rerender(
    <MemoryRouter>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  resolve(
    Response.json({
      id,
      token: 'old',
      action: 'pause',
      text: '舊帳號確認',
      expiresAt: '2099-01-01T00:00:00Z',
    }),
  )
  await screen.findByRole('button', { name: '預覽暫停' })
  expect(screen.queryByText('舊帳號確認')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '確認執行' }),
  ).not.toBeInTheDocument()
})

it('failed authority refresh clears old management controls', async () => {
  const calls = fixture()
  render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  await screen.findByText('帳號已綁定；群組等待確認')
  vi.mocked(fetch).mockImplementation(
    async () => new Response('', { status: 403 }),
  )
  fireEvent.click(screen.getByRole('button', { name: '重新確認狀態' }))
  await screen.findByRole('alert')
  expect(
    screen.queryByRole('button', { name: '儲存並回群組預覽' }),
  ).not.toBeInTheDocument()
  expect(calls.length).toBeGreaterThan(0)
})
