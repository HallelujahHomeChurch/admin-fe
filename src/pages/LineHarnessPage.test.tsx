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

it('collection name validation and definite rejection allow correction; unknown outcomes retain the operation', async () => {
  fixture()
  const original = vi.mocked(fetch).getMockImplementation()!
  const creations: { id: string; name: string }[] = []
  vi.mocked(fetch).mockImplementation(async (...args) => {
    const [url, init] = args
    if (String(url).endsWith('/collections')) {
      const body = JSON.parse(String(init?.body))
      creations.push(body)
      if (creations.length === 1) return new Response('', { status: 400 })
      if (creations.length === 2) throw new TypeError('unknown network result')
      return Response.json({ id: 'asset-collection', name: body.name })
    }
    return original(...args)
  })
  render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  await screen.findByText('帳號已綁定；群組等待確認')
  fireEvent.click(screen.getByRole('switch', { name: '分享媒體到 Presenter' }))
  const name = screen.getByRole('textbox', { name: '新資料集名稱' })
  const create = screen.getByRole('button', { name: '建立空資料集' })
  fireEvent.change(name, { target: { value: '中'.repeat(41) } })
  fireEvent.click(create)
  expect(await screen.findByRole('alert')).toHaveTextContent('120 bytes')
  expect(creations).toHaveLength(0)
  expect(name).toBeEnabled()
  fireEvent.change(name, { target: { value: '第一個名稱' } })
  fireEvent.click(create)
  expect(await screen.findByRole('alert')).toHaveTextContent('120 bytes')
  expect(name).toBeEnabled()
  fireEvent.change(name, { target: { value: '修正名稱' } })
  fireEvent.click(create)
  expect(await screen.findByRole('alert')).toHaveTextContent('無法確認結果')
  expect(name).toBeDisabled()
  fireEvent.click(create)
  await screen.findAllByText('修正名稱')
  expect(creations[1]).toEqual(creations[2])
  expect(creations[0].id).not.toBe(creations[1].id)
})

it('changing destination never presents the old collection audience as the new audience', async () => {
  fixture()
  const original = vi.mocked(fetch).getMockImplementation()!
  vi.mocked(fetch).mockImplementation(async (...args) => {
    const [url] = args
    if (String(url).includes('/setups/'))
      return Response.json({
        id,
        state: 'draft',
        revision: 1,
        sharing: true,
        collectionId: 'collection-a',
        audience: ['role:old-reader'],
        expiresAt: '2099-01-01T00:00:00Z',
      })
    if (String(url).endsWith('/collections/search'))
      return Response.json({
        collections: [{ id: 'collection-a', name: '資料集 A' }],
        hasMore: false,
      })
    if (String(url).endsWith('/collections'))
      return Response.json({ id: 'collection-b', name: '資料集 B' })
    return original(...args)
  })
  render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  await screen.findByText(/role:old-reader/)
  fireEvent.change(screen.getByRole('textbox', { name: '新資料集名稱' }), {
    target: { value: '資料集 B' },
  })
  fireEvent.click(screen.getByRole('button', { name: '建立空資料集' }))
  await screen.findByText(/儲存後確認所選資料集的分享對象/)
  expect(screen.queryByText(/role:old-reader/)).not.toBeInTheDocument()
})
