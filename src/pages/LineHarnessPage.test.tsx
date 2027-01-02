import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, vi, afterEach } from 'vitest'
import { Link, MemoryRouter } from 'react-router-dom'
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
  sessionStorage.clear()
  vi.unstubAllGlobals()
  actor = 'admin-a'
})
const id = '11111111-1111-4111-8111-111111111111'
function fixture(state = 'draft', bookingOnly = false) {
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
        bookingOnly,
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
  await screen.findByText('等待群組確認')
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  expect(await screen.findAllByText(/回原群組 @小哈 設定/)).not.toHaveLength(0)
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
  await screen.findByText(/私聊小哈/)
  expect(
    screen.queryByRole('button', { name: '儲存設定草稿' }),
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
  fireEvent.click(await screen.findByRole('button', { name: '暫停群組' }))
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
  await screen.findByRole('button', { name: '暫停群組' })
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
  await screen.findByText('等待群組確認')
  vi.mocked(fetch).mockImplementation(
    async () => new Response('', { status: 403 }),
  )
  fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
  await screen.findByRole('alert')
  expect(
    screen.queryByRole('button', { name: '儲存設定草稿' }),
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
  await screen.findByText('等待群組確認')
  fireEvent.click(screen.getByRole('switch', { name: '分享媒體到 Presenter' }))
  const name = () => screen.getByRole('textbox', { name: '資料夾名稱' })
  const create = () => screen.getByRole('button', { name: '建立資料夾' })
  expect(name().closest('details')).toHaveAttribute('open')
  expect(screen.queryByText('同步資料夾')).not.toBeInTheDocument()
  fireEvent.change(name(), { target: { value: '中'.repeat(41) } })
  fireEvent.click(create())
  expect(await screen.findByRole('alert')).toHaveTextContent('120 bytes')
  expect(creations).toHaveLength(0)
  expect(name()).toBeEnabled()
  fireEvent.change(name(), { target: { value: '第一個名稱' } })
  fireEvent.click(create())
  expect(await screen.findByRole('alert')).toHaveTextContent('120 bytes')
  expect(name()).toBeEnabled()
  fireEvent.change(name(), { target: { value: '修正名稱' } })
  fireEvent.click(create())
  expect(await screen.findByRole('alert')).toHaveTextContent('無法確認結果')
  expect(name()).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '確認建立結果' }))
  await screen.findAllByText('修正名稱')
  expect(screen.getByText('同步資料夾')).toBeInTheDocument()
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
        audienceLabels: ['角色：影音同工'],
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
  await screen.findByText('資料夾授權對象：角色：影音同工')
  fireEvent.change(screen.getByRole('textbox', { name: '資料夾名稱' }), {
    target: { value: '資料集 B' },
  })
  fireEvent.click(screen.getByRole('button', { name: '建立資料夾' }))
  await screen.findByText(/尚未指定讀者/)
  expect(
    screen.queryByText('資料夾授權對象：角色：影音同工'),
  ).not.toBeInTheDocument()
})

for (const failure of ['collections', 'setup', 'pending-collections']) {
  it(`group pause remains available when ${failure} is unavailable`, async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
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
        if (url.endsWith('/collections/search')) {
          if (failure === 'pending-collections')
            return new Promise<Response>(() => {})
          if (failure === 'collections')
            return new Response('', { status: 503 })
          return Response.json({ collections: [], hasMore: false })
        }
        if (url.includes('/setups/'))
          return failure === 'setup'
            ? new Response('', { status: 409 })
            : Response.json({ id, state: 'draft', revision: 1, sharing: false })
        if (url.endsWith('/preview'))
          return Response.json({
            id,
            token: 'same',
            action: 'pause',
            text: '暫停確認',
            expiresAt: '2099-01-01T00:00:00Z',
          })
        return Response.json({ state: 'completed' })
      }),
    )
    render(
      <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
        <LineHarnessPage />
      </MemoryRouter>,
    )
    if (failure !== 'setup')
      fireEvent.click(await screen.findByRole('button', { name: '所有群組' }))
    const pause = await screen.findByRole('button', { name: '暫停群組' })
    expect(pause).toBeEnabled()
    fireEvent.click(pause)
    expect(await screen.findByText('暫停確認')).toBeInTheDocument()
  })
}

it('an uncertain ACL confirmation survives status refresh and retries beyond preview expiry', async () => {
  const start = Date.now(),
    requests: string[] = []
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/groups'))
        return Response.json({
          groups: [
            {
              id,
              state: 'active',
              revision: '1',
              collection_id: 'a'.repeat(32),
              source_count: 1,
              failed_count: 0,
            },
          ],
        })
      if (url.endsWith('/readers'))
        return Response.json({
          collectionId: 'a'.repeat(32),
          readers: [{ id: 'b'.repeat(32), type: 'role', subjectId: 'reader' }],
        })
      if (url.endsWith('/revoke-preview'))
        return Response.json({
          id,
          token: 'same-token',
          action: 'acl_revoke',
          text: '撤銷確認',
          expiresAt: new Date(start + 300000).toISOString(),
        })
      if (url.endsWith('/confirm')) {
        requests.push(String(init?.body))
        return requests.length === 1
          ? new Response('', { status: 503 })
          : Response.json({ state: 'completed' })
      }
      return Response.json({ collections: [], hasMore: false })
    }),
  )
  try {
    render(
      <MemoryRouter>
        <LineHarnessPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '資料夾權限' }))
    fireEvent.click(await screen.findByRole('button', { name: '預覽撤銷讀者' }))
    fireEvent.click(await screen.findByRole('button', { name: '確認執行' }))
    await screen.findByRole('alert')
    clock.mockReturnValue(start + 360000)
    fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
    const retry = await screen.findByRole('button', { name: '重試確認結果' })
    expect(retry).toBeEnabled()
    fireEvent.click(retry)
    await screen.findByText('操作已完成，狀態已重新確認。')
    expect(requests).toEqual([
      JSON.stringify({ token: 'same-token' }),
      JSON.stringify({ token: 'same-token' }),
    ])
  } finally {
    clock.mockRestore()
  }
})

it('restores only a submitted same-account confirmation after a browser reload', async () => {
  fixture()
  const operation = {
    id,
    token: 'recover-token',
    action: 'acl_revoke',
    groupId: id,
    revision: 1,
    text: '先前已送出的撤銷',
    expiresAt: '2020-01-01T00:00:00Z',
    attempted: true,
  }
  sessionStorage.setItem(
    'hhc-line-harness-confirm:admin-a',
    JSON.stringify(operation),
  )
  const calls: unknown[] = []
  const original = vi.mocked(fetch).getMockImplementation()!
  vi.mocked(fetch).mockImplementation(async (...args) => {
    if (String(args[0]).endsWith('/confirm')) {
      calls.push(JSON.parse(String(args[1]?.body)))
      return Response.json({ state: 'completed' })
    }
    return original(...args)
  })
  render(
    <MemoryRouter>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: '重試確認結果' }))
  await screen.findByText('操作已完成，狀態已重新確認。')
  expect(calls).toEqual([{ token: 'recover-token' }])
  expect(sessionStorage.getItem('hhc-line-harness-confirm:admin-a')).toBeNull()
})

it('submitted confirmation cannot be cancelled or overwritten and survives in-app navigation', async () => {
  fixture()
  const original = vi.mocked(fetch).getMockImplementation()!
  vi.mocked(fetch).mockImplementation(async (...args) => {
    const url = String(args[0])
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
      return Response.json({
        id,
        token: 'same',
        action: 'pause',
        text: '未知操作',
        expiresAt: '2099-01-01T00:00:00Z',
      })
    if (url.endsWith('/confirm')) return new Response('', { status: 503 })
    return original(...args)
  })
  const view = render(
    <MemoryRouter>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: '暫停群組' }))
  fireEvent.click(await screen.findByRole('button', { name: '確認執行' }))
  await screen.findByRole('alert')
  expect(screen.getByRole('button', { name: '取消' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '刪除群組' })).toBeDisabled()
  view.unmount()
  render(
    <MemoryRouter>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  expect(await screen.findByText('未知操作')).toBeInTheDocument()
  expect(
    await screen.findByRole('button', { name: '重試確認結果' }),
  ).toBeEnabled()
})

it('collection recovery retains the same operation and name across navigation', async () => {
  fixture()
  const original = vi.mocked(fetch).getMockImplementation()!
  const creations: unknown[] = []
  vi.mocked(fetch).mockImplementation(async (...args) => {
    const url = String(args[0])
    if (url.includes('/setups/'))
      return Response.json({ id, state: 'draft', revision: 1, sharing: true })
    if (url.endsWith('/collections')) {
      creations.push(JSON.parse(String(args[1]?.body)))
      return creations.length === 1
        ? new Response('', { status: 503 })
        : Response.json({ id: 'a'.repeat(32), name: '新資料集' })
    }
    return original(...args)
  })
  const view = render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  fireEvent.change(await screen.findByRole('textbox', { name: '資料夾名稱' }), {
    target: { value: '新資料集' },
  })
  fireEvent.click(screen.getByRole('button', { name: '建立資料夾' }))
  await screen.findByRole('alert')
  view.unmount()
  render(
    <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('textbox', { name: '資料夾名稱' }),
  ).toHaveValue('新資料集')
  fireEvent.click(screen.getByRole('button', { name: '確認建立結果' }))
  await screen.findByRole('button', { name: '建立資料夾' })
  expect(creations).toHaveLength(2)
  expect(creations[0]).toEqual(creations[1])
})

it.each(['no-intent', 'expired-setup'])(
  'collection receipt can recover from %s',
  async (destination) => {
    fixture()
    const original = vi.mocked(fetch).getMockImplementation()!
    const creations: unknown[] = []
    let expired = false
    vi.mocked(fetch).mockImplementation(async (...args) => {
      const url = String(args[0])
      if (url.includes('/setups/'))
        return expired
          ? new Response('', { status: 409 })
          : Response.json({ id, state: 'draft', revision: 1, sharing: true })
      if (url.endsWith('/collections')) {
        creations.push(JSON.parse(String(args[1]?.body)))
        return creations.length === 1
          ? new Response('', { status: 503 })
          : Response.json({ id: 'a'.repeat(32), name: '新資料集' })
      }
      return original(...args)
    })
    const view = render(
      <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
        <LineHarnessPage />
      </MemoryRouter>,
    )
    fireEvent.change(
      await screen.findByRole('textbox', { name: '資料夾名稱' }),
      { target: { value: '新資料集' } },
    )
    fireEvent.click(screen.getByRole('button', { name: '建立資料夾' }))
    await screen.findByRole('alert')
    view.unmount()
    expired = true
    render(
      <MemoryRouter
        initialEntries={[
          destination === 'no-intent'
            ? '/line-harness'
            : `/line-harness/setup#intent=${id}`,
        ]}
      >
        <LineHarnessPage />
      </MemoryRouter>,
    )
    const retry = await screen.findByRole('button', { name: '確認建立結果' })
    await waitFor(() => expect(retry).toBeEnabled())
    fireEvent.click(retry)
    await screen.findByText('操作已完成，狀態已重新確認。')
    expect(creations).toHaveLength(2)
    expect(creations[0]).toEqual(creations[1])
  },
)

it.each(['create', 'confirm'])(
  'does not send %s when the recovery receipt cannot be persisted',
  async (action) => {
    fixture()
    const original = vi.mocked(fetch).getMockImplementation()!
    let mutations = 0
    vi.mocked(fetch).mockImplementation(async (...args) => {
      const url = String(args[0])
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
        return Response.json({
          id,
          token: 'same',
          action: 'pause',
          text: '待確認',
          expiresAt: '2099-01-01T00:00:00Z',
        })
      if (url.endsWith('/collections') || url.endsWith('/confirm')) {
        mutations++
        return new Response('', { status: 503 })
      }
      return original(...args)
    })
    render(
      <MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}>
        <LineHarnessPage />
      </MemoryRouter>,
    )
    await screen.findByText('等待群組確認')
    if (action === 'create') {
      fireEvent.click(
        screen.getByRole('switch', { name: '分享媒體到 Presenter' }),
      )
      fireEvent.change(screen.getByRole('textbox', { name: '資料夾名稱' }), {
        target: { value: '新資料集' },
      })
    } else {
      fireEvent.click(screen.getByRole('button', { name: '所有群組' }))
      fireEvent.click(await screen.findByRole('button', { name: '暫停群組' }))
      await screen.findByRole('button', { name: '確認執行' })
    }
    const storage = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('unavailable', 'QuotaExceededError')
      })
    try {
      fireEvent.click(
        screen.getByRole('button', {
          name: action === 'create' ? '建立資料夾' : '確認執行',
        }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent('尚未送出')
      expect(mutations).toBe(0)
      storage.mockRestore()
      fireEvent.click(
        screen.getByRole('button', {
          name: action === 'create' ? '建立資料夾' : '確認執行',
        }),
      )
      await waitFor(() => expect(mutations).toBe(1))
    } finally {
      storage.mockRestore()
    }
  },
)

it.each([403, 409])(
  'unrelated reader status %s preserves a submitted confirmation receipt',
  async (status) => {
    fixture()
    const original = vi.mocked(fetch).getMockImplementation()!
    const confirmations: unknown[] = []
    vi.mocked(fetch).mockImplementation(async (...args) => {
      const url = String(args[0])
      if (url.endsWith('/groups'))
        return Response.json({
          groups: [
            {
              id,
              collection_id: 'a'.repeat(32),
              state: 'active',
              revision: '1',
              source_count: 1,
              failed_count: 0,
            },
          ],
        })
      if (url.endsWith('/preview'))
        return Response.json({
          id,
          token: 'same',
          action: 'pause',
          text: '待恢復',
          expiresAt: '2099-01-01T00:00:00Z',
        })
      if (url.endsWith('/confirm')) {
        confirmations.push(JSON.parse(String(args[1]?.body)))
        return confirmations.length === 1
          ? new Response('', { status: 503 })
          : Response.json({ ok: true })
      }
      if (url.endsWith('/readers')) return new Response('', { status })
      return original(...args)
    })
    const view = render(
      <MemoryRouter>
        <LineHarnessPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '暫停群組' }))
    fireEvent.click(await screen.findByRole('button', { name: '確認執行' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: '資料夾權限' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '重試確認結果' }),
      ).toBeEnabled(),
    )
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(status === 403 ? '目前帳號' : '資格、設定或期限'))
    expect(JSON.parse(sessionStorage.getItem('hhc-line-harness-confirm:admin-a') ?? 'null')).toMatchObject({ attempted: true })
    view.unmount()
    render(
      <MemoryRouter>
        <LineHarnessPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '重試確認結果' }))
    await screen.findByText('操作已完成，狀態已重新確認。')
    expect(confirmations).toHaveLength(2)
    expect(confirmations[0]).toEqual(confirmations[1])
  },
)

it('continues a pending group from its single settings entry without activating it', async () => {
  const calls: { url: string; method?: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method })
      if (url.endsWith('/groups/search'))
        return Response.json({
          groups: [
            {
              id,
              display_name: '影音團隊',
              state: 'active',
              pendingSetup: true,
              revision: '1',
              source_count: 0,
              failed_count: 0,
            },
          ],
        })
      if (url.endsWith('/collections/search'))
        return Response.json({ collections: [], hasMore: false })
      if (url.endsWith('/groups')) return Response.json({groups:[]})
      return Response.json({
        id,
        groupId: id,
        state: 'bootstrap',
        revision: 1,
        sharing: false,
      })
    }),
  )
  render(
    <MemoryRouter initialEntries={['/line-harness?view=pending']}>
      <LineHarnessPage />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: '繼續設定' }))
  expect(
    await screen.findByRole('switch', { name: '分享媒體到 Presenter' }),
  ).not.toBeChecked()
  expect(await screen.findByRole('heading', { name: '影音團隊' })).toBeInTheDocument()
  expect(
    calls.filter((c) => c.method === 'PUT' || c.url.endsWith('/confirm')),
  ).toEqual([])
  expect(
    calls.some(
      (c) =>
        c.method === 'POST' &&
        c.url === `/api/line/harness/admin/groups/${id}/setup`,
    ),
  ).toBe(true)
})

it('configures booking groups without loading or offering Presenter access', async () => {
  const calls = fixture('draft', true)
  render(<MemoryRouter initialEntries={[`/line-harness/setup#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findByText('等待群組確認')
  expect(screen.queryByText('分享媒體到 Presenter')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name:'儲存設定草稿'}))
  await screen.findByText('已儲存，請回原群組向預約官方帳號確認啟用。')
  expect(calls.every(call => !call.url.includes('collections') && !call.url.includes('readers'))).toBe(true)
  expect(calls.at(-1)?.body).toEqual({sharing:false, expectedRevision:1})
})

it('queries only the selected group and paginates the server-filtered pending drafts, including active groups', async () => {
  const next = '22222222-2222-4222-8222-222222222222'
  const records = [id,next].map((value,index) => ({
    id:value, display_name:`群組${index+1}`, state:'active', pendingSetup:true,
    sharing_enabled:index === 1, collection_id:'sunday',
    revision:'1', source_count:4, failed_count:index,
  }))
  const inputs: Record<string,unknown>[]=[]
  vi.stubGlobal('fetch',vi.fn(async (url:string, init: RequestInit) => {
    if (!url.endsWith('/groups/search')) throw Error('Unfiltered lookup is not expected')
    const filters=JSON.parse(String(init.body)); inputs.push(filters)
    return Response.json(filters.groupId || filters.cursor
      ? {groups:[records[1]],hasMore:false}
      : {groups:[records[0]],hasMore:true,cursor:id})
  }))
  const view=render(<MemoryRouter initialEntries={[`/line-harness?view=groups&group=${next}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findByText('群組2')
  expect(inputs).toEqual([{groupId:next}])
  expect(screen.getByRole('link',{name:'查看分享資料夾'})).toHaveAttribute('href','/line-harness?folder=sunday')
  expect(screen.getByRole('link',{name:'查看本群待處理的分享附件'})).toHaveAttribute('href',`/line-harness?inbox=1&group=${next}`)
  expect(screen.queryByRole('link',{name:/來源保存失敗/})).toBeNull()
  view.unmount()
  render(<MemoryRouter initialEntries={['/line-harness?view=pending']}><LineHarnessPage /></MemoryRouter>)
  await screen.findByText('群組1')
  expect(screen.queryByRole('link',{name:'查看分享資料夾'})).toBeNull()
  expect(screen.getByText('只收錄，未分享至 Presenter')).toBeVisible()
  expect(screen.getByRole('link',{name:'查看本群待處理的分享附件'})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'載入更多群組'}))
  await screen.findByText('群組2')
  expect(screen.getAllByRole('button',{name:'繼續設定'})).toHaveLength(2)
  expect(inputs.slice(1)).toEqual([{pendingOnly:true},{pendingOnly:true,cursor:id}])
})

it('resolves the saved destination even outside the first page and retains setup scoping on every page', async () => {
  const calls: Record<string,unknown>[]=[]
  vi.stubGlobal('fetch', async (url:string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({groups:[]})
    if (url.endsWith('/collections/search')) {
      const body=JSON.parse(String(init.body)); calls.push(body)
      return Response.json(body.cursor
        ? {collections:[{id:'next',name:'第二頁資料夾'}],hasMore:false}
        : {collections:[], selectedCollection:{id:'saved',name:'既有目的資料夾'}, cursor:'next-page',hasMore:true})
    }
    return Response.json({id,state:'draft',revision:1,sharing:true,collectionId:'saved',audience:[]})
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findAllByText('既有目的資料夾')
  fireEvent.click(screen.getByRole('button',{name:'更多資料夾'}))
  await waitFor(()=>expect(calls).toEqual([{cursor:'',setupId:id},{cursor:'next-page',setupId:id}]))
  expect(screen.getAllByText('既有目的資料夾').length).toBeGreaterThan(0)
})
it('drops a staged reader when creating a new destination; a competing reservation refreshes choices without replaying the save', async () => {
  const sends: Record<string,unknown>[]=[]
  let conflict=false
  vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
    if(url.endsWith('/groups'))return Response.json({groups:[]})
    if(url.endsWith('/collections/search'))return Response.json({collections:[{id:'first',name:'原資料夾'}],hasMore:false})
    if(url.endsWith('/collections'))return Response.json({id:'second',name:'替代資料夾'})
    if(init.method==='PUT'){
      sends.push(JSON.parse(String(init.body)))
      conflict=true
      return Response.json({error:'setup_expired_or_changed'},{status:409})
    }
    return Response.json({id,state:'draft',revision:conflict?2:1,sharing:true,collectionId:'first',audience:[],
      addReader:{id,type:'user',label:'原提議讀者'}})
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findAllByText('原提議讀者')
  fireEvent.change(screen.getByRole('textbox',{name:'資料夾名稱'}),{target:{value:'替代資料夾'}})
  fireEvent.click(screen.getByRole('button',{name:'建立資料夾'}))
  await screen.findAllByText('替代資料夾')
  expect(screen.queryByText('原提議讀者')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'儲存設定草稿'}))
  await screen.findByText(/請重新選擇資料夾/)
  expect(await screen.findByRole('button',{name:'儲存設定草稿'})).toBeEnabled()
  expect(screen.getAllByText('原資料夾').length).toBeGreaterThan(0)
  expect(sends).toEqual([{sharing:true,expectedRevision:1,collectionId:'second'}])
})

it('allows creating another destination when selected collection metadata is missing, without saving an unverified folder', async () => {
  vi.stubGlobal('fetch',async(url:string)=>{
    if(url.endsWith('/groups'))return Response.json({groups:[]})
    if(url.endsWith('/collections/search'))return Response.json({collections:[],hasMore:false})
    return Response.json({id,state:'draft',revision:1,sharing:true,collectionId:'unavailable',audience:[]})
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findByText(/目前無法核對已選資料夾/)
  expect(screen.getByRole('button',{name:'儲存設定草稿'})).toBeDisabled()
  expect(screen.getByRole('textbox',{name:'資料夾名稱'})).toBeEnabled()
})

it.each(['active', 'announcing', 'unknown', 'binding_required'])(
  'keeps the group visible and avoids editable folder discovery for %s',
  async state => {
    const requests: unknown[] = []
    const group = { id, display_name: '既有群組', state: 'active', revision: '1', source_count: 1, failed_count: 0 }
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.endsWith('/groups') || url.endsWith('/groups/search'))
        return Response.json({ groups: [group] })
      if (url.endsWith('/collections/search')) {
        const body = JSON.parse(String(init.body))
        requests.push(body)
        return body.collectionId === 'saved'
          ? Response.json({ collections: [{ id: 'saved', name: '已啟用資料夾' }], hasMore: false })
          : new Response('', { status: 403 })
      }
      return Response.json({ id, groupId: id, state, sharing: true, collectionId: 'saved', revision: 1 })
    })
    render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
    if (state === 'binding_required') await screen.findByText(/私聊本群官方帳號/)
    else await screen.findByText('已啟用資料夾')
    expect(requests).toEqual(state === 'binding_required' ? [] : [{ collectionId: 'saved' }])
    expect(screen.getAllByText('既有群組').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: '儲存設定草稿' })).toBeNull()
  },
)

it.each([
  [false, '先私聊小哈傳送「綁定」，連結你的網站帳號後重新整理。'],
  [true, '先私聊本群的預約官方帳號，傳送「綁定」後重新整理。'],
] as const)('uses the correct bot from the minimal unbound response (bookingOnly=%s)', async (bookingOnly, instruction) => {
  const requests: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url)
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    return Response.json({ id, state: 'binding_required', bookingOnly, expiresAt: '2099-01-01T00:00:00Z' })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  expect(await screen.findByText(instruction)).toBeVisible()
  expect(screen.queryByText('設定摘要')).toBeNull()
  expect(requests.some(url => !url.endsWith('/groups') && !url.endsWith('/setups/' + id))).toBe(false)
})

it.each(['active', 'announcing', 'unknown'])('explains a missing original folder in a %s summary', async state => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [], hasMore: false })
    return Response.json({ id, state, sharing: true, collectionId: 'missing', audience: ['role:old'] })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  expect(await screen.findByText('無法核對原資料夾')).toBeVisible()
  expect(screen.getByText('目前無法核對讀者')).toBeVisible()
  expect(screen.queryByText('儲存草稿後核對')).toBeNull()
  expect(screen.queryByText('選擇資料夾')).toBeNull()
})

it.each([false, true])('uses the selected group bot for a rejected continuation (bookingOnly=%s)', async bookingOnly => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/groups/search')) return Response.json({ groups: [{ id, bookingOnly, state: 'pending' }] })
    return Response.json({ error: 'admin_binding_required' }, { status: 403 })
  })
  render(<MemoryRouter initialEntries={['/line-harness?view=pending']}><LineHarnessPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: '繼續設定' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(bookingOnly ? '先私聊本群的預約官方帳號' : '先私聊小哈')
})

it('retains the newly created destination when the first folder page arrives late', async () => {
  let finishSearch!: (result: Response) => void
  const writes: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return new Promise<Response>(resolve => { finishSearch = resolve })
    if (url.endsWith('/collections')) return Response.json({ id: 'new', name: '剛建立的資料夾' })
    if (init.method === 'PUT') writes.push(JSON.parse(String(init.body)))
    return Response.json({ id, state: 'draft', revision: 1, sharing: true })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  fireEvent.change(await screen.findByRole('textbox', { name: '資料夾名稱' }), { target: { value: '剛建立的資料夾' } })
  fireEvent.click(screen.getByRole('button', { name: '建立資料夾' }))
  await screen.findAllByText('剛建立的資料夾')
  finishSearch(Response.json({ collections: [{ id: 'old', name: '原有的資料夾' }], hasMore: true, cursor: 'p2' }))
  await screen.findByRole('button', { name: '更多資料夾' })
  const save = screen.getByRole('button', { name: '儲存設定草稿' })
  expect(save).toBeEnabled()
  fireEvent.click(save)
  await waitFor(() => expect(writes).toEqual([{ sharing: true, expectedRevision: 1, collectionId: 'new' }]))
})

it.each([
  [false, '先私聊小哈'],
  [true, '先私聊本群的預約官方帳號'],
  [undefined, '先私聊本群官方帳號'],
] as const)('routes revoked binding during draft save to its bot (bookingOnly=%s)', async (bookingOnly, expected) => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [], hasMore: false })
    if (init.method === 'PUT') return Response.json({ error: 'admin_binding_required' }, { status: 403 })
    return Response.json({ id, state: 'draft', sharing: false, revision: 1, bookingOnly })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: '儲存設定草稿' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(expected)
})

it('ignores a revoked booking draft response after switching to a regular group setup', async () => {
  const second = '22222222-2222-4222-8222-222222222222'
  let finishSave!: (response: Response) => void
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (init.method === 'PUT') return new Promise<Response>(resolve => { finishSave = resolve })
    if (url.endsWith(second)) return Response.json({ id: second, state: 'binding_required', bookingOnly: false })
    return Response.json({ id, state: 'draft', revision: 1, bookingOnly: true })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}>
    <Link to={`/line-harness#intent=${second}`}>另一個群組</Link><LineHarnessPage />
  </MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: '儲存設定草稿' }))
  await waitFor(() => expect(finishSave).toBeTypeOf('function'))
  fireEvent.click(screen.getByRole('link', { name: '另一個群組' }))
  await screen.findByText(/私聊小哈/)
  await act(async () => finishSave(Response.json({ error: 'admin_binding_required' }, { status: 403 })))
  expect(screen.getByText(/私聊小哈/)).toBeVisible()
  expect(screen.queryByText(/預約官方帳號/)).toBeNull()
})

it.each([
  ['binding_required', true, '先私聊本群的預約官方帳號'],
  ['binding_required', false, '先私聊小哈'],
  ['active', false, '群組已啟用'],
  ['announcing', false, '啟用結果待核對'],
  ['unknown', false, '啟用結果待核對'],
  ['future_state', false, '啟用結果待核對'],
  ['bootstrap', false, '設定草稿尚未儲存'],
  ['preview', false, '已儲存草稿。回原 LINE 群組'],
] as const)('uses the final returned %s state (bookingOnly=%s) after saving', async (state, bookingOnly, expected) => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [], hasMore: false })
    if (init.method === 'PUT') return Response.json({ id, state, bookingOnly })
    return Response.json({ id, state: 'draft', sharing: false, revision: 1, bookingOnly })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: '儲存設定草稿' }))
  expect(await screen.findByText(text => text.startsWith(expected))).toBeVisible()
  if (state !== 'preview') expect(screen.queryByText(text => text.startsWith('已儲存'))).toBeNull()
  if (state === 'future_state') expect(screen.queryByText('等待群組確認')).toBeNull()
})

it.each(['active', 'binding_required', 'forbidden', 'unavailable'])('clears the saved handoff when refreshing to %s', async finalState => {
  let saved = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [], hasMore: false })
    if (init.method === 'PUT') {
      saved = true
      return Response.json({ id, state: 'draft', bookingOnly: false })
    }
    if (saved && finalState === 'forbidden') return Response.json({}, { status: 403 })
    if (saved && finalState === 'unavailable') return Response.json({}, { status: 503 })
    return Response.json({ id, state: saved ? finalState : 'draft', revision: 1, bookingOnly: false })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: '儲存設定草稿' }))
  const handoff = await screen.findByText(/^已儲存草稿。回原 LINE 群組/)
  fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
  if (finalState === 'active') await screen.findByText('群組已啟用')
  else if (finalState === 'binding_required') await screen.findByText(/私聊小哈/)
  else await screen.findByRole('alert')
  expect(handoff).not.toBeInTheDocument()
})

it.each(['sharing', 'folder', 'reader'])('replaces the LINE handoff with unsaved changes when editing the %s', async field => {
  const initial = { id, state: 'draft', revision: 1, sharing: true, collectionId: 'a',
    addReader: { id, type: 'user', label: '原讀者' } }
  const writes: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id: 'a', name: '既有資料夾' }], hasMore: false })
    if (url.endsWith('/collections')) return Response.json({ id: 'b', name: '新資料夾' })
    if (init.method === 'PUT') {
      const input = JSON.parse(String(init.body))
      writes.push(input)
      return Response.json({ id, state: 'draft', revision: writes.length + 1, ...input,
        addReader: input.addReader ? initial.addReader : null })
    }
    return Response.json(initial)
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findAllByText('既有資料夾')
  expect(screen.getByText(/原資料夾會停止分享本群附件/)).toBeVisible()
  const save = screen.getByRole('button', { name: '儲存設定草稿' })
  fireEvent.click(save)
  await screen.findByText(/^已儲存草稿。回原 LINE 群組/)
  if (field === 'sharing') fireEvent.click(screen.getByRole('switch', { name: '分享媒體到 Presenter' }))
  if (field === 'reader') fireEvent.click(screen.getByRole('button', { name: '取消新增讀者' }))
  if (field === 'folder') {
    fireEvent.change(screen.getByRole('textbox', { name: '資料夾名稱' }), { target: { value: '新資料夾' } })
    fireEvent.click(screen.getByRole('button', { name: '建立資料夾' }))
  }
  expect(await screen.findByText('目前變更尚未儲存。')).toBeVisible()
  expect(screen.queryByText(/^已儲存草稿。回原 LINE 群組/)).toBeNull()
  fireEvent.click(save)
  await screen.findByText(/^已儲存草稿。回原 LINE 群組/)
  expect(screen.queryByText('目前變更尚未儲存。')).toBeNull()
  expect(writes).toHaveLength(2)
})

it.each([
  ['sharing', 'collect'], ['sharing', 'booking'], ['collect', 'collect'], ['booking', 'booking'],
  ['collect', 'forbidden'], ['booking', 'expired'],
])('refreshes a stale %s save and uses the recovered %s state', async (before, after) => {
  let attempted = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id: 'a', name: '既有資料夾' }], hasMore: false })
    if (init.method === 'PUT') {
      attempted = true
      return Response.json({}, { status: 409 })
    }
    if (attempted && (after === 'forbidden' || after === 'expired')) return Response.json({}, { status: after === 'forbidden' ? 403 : 409 })
    const mode = attempted ? after : before
    return Response.json({ id, state: 'draft', revision: attempted ? 2 : 1, sharing: mode === 'sharing', collectionId: mode === 'sharing' ? 'a' : null, bookingOnly: mode === 'booking' })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  const save = await screen.findByRole('button', { name: '儲存設定草稿' })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
  if (after === 'forbidden' || after === 'expired') {
    expect(await screen.findByRole('alert')).toHaveTextContent(after === 'forbidden' ? '目前帳號' : '此設定連結目前無法使用')
    expect(screen.queryByRole('button', { name: '儲存設定草稿' })).toBeNull()
  } else expect(await screen.findByText(/請核對最新設定/)).toBeVisible()
  expect(screen.queryByText(/請重新選擇資料夾/)).toBeNull()
})

it('explains how to resume a saved draft without readers and hides the handoff during edits', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id: 'a', name: '主日' }], hasMore: false })
    return Response.json({ id, state: 'draft', revision: 1, sharing: true, collectionId: 'a', audience: [] })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  expect(await screen.findByText(/核對草稿後/)).toBeVisible()
  expect(screen.getByText(/尚未指定讀者/)).toBeVisible()
  expect(screen.queryByText(/^讀者登入 Presenter/)).toBeNull()
  fireEvent.click(screen.getByRole('switch', { name: '分享媒體到 Presenter' }))
  expect(screen.queryByText(/核對草稿後/)).toBeNull()
  expect(screen.getByText(/設定生效後會停止提供本群附件/)).toBeVisible()
})

it('does not treat the retained folder on a collection-only draft as a verified empty audience', async () => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id: 'a', name: '原投影' }], hasMore: false })
    const saved = init.method === 'PUT'
    return Response.json({ id, state: 'draft', revision: saved ? 2 : 1, sharing: saved, collectionId: 'a',
      audience: saved ? ['role:team'] : [], audienceLabels: saved ? ['影音同工'] : [] })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('switch', { name: '分享媒體到 Presenter' }))
  await screen.findAllByText('原投影')
  expect(screen.getByText('儲存草稿後核對')).toBeVisible()
  expect(screen.queryByText(/尚未指定讀者|尚無讀者/)).toBeNull()
  expect(screen.getByText(/未到期且未撤銷/)).toBeVisible()
  expect(screen.getByText(/新增讀者也能讀取仍在分享的舊檔/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  expect(await screen.findByText('影音同工')).toBeVisible()
})

it.each([false, true])('waits for a verified folder before suggesting confirmation (resolved=%s)', async found => {
  let resolve!: (response: Response) => void
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return new Promise<Response>(done => { resolve = done })
    return Response.json({ id, state: 'draft', revision: 1, sharing: true, collectionId: 'old', audience: [] })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findByText('等待群組確認')
  expect(screen.queryByText(/核對草稿後/)).toBeNull()
  await act(async () => resolve(Response.json({ collections: [], hasMore: false,
    selectedCollection: found ? { id: 'old', name: '上次資料夾' } : undefined })))
  expect(Boolean(screen.queryByText(/核對草稿後/))).toBe(found)
  expect(Boolean(screen.queryByText(/無法核對已選資料夾/))).toBe(!found)
})

it.each([409, 503])('checks a collection-only draft before suggesting confirmation (%s)', async status => {
  let resolve!: (response: Response) => void
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return new Promise<Response>(done => { resolve = done })
    return Response.json({ id, state: 'draft', revision: 1, sharing: false })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  await screen.findByText('等待群組確認')
  expect(screen.queryByText(/核對草稿後/)).toBeNull()
  await act(async () => resolve(new Response('', { status })))
  if (status === 409) {
    expect(await screen.findByText(/回原群組重新發起/)).toBeVisible()
    expect(screen.queryByText(/核對草稿後|等待群組確認/)).toBeNull()
  } else {
    expect(await screen.findByText(/資料夾暫時無法載入/)).toBeVisible()
    expect(screen.getByText(/核對草稿後/)).toBeVisible()
  }
})

it('rejects a reader list from a changed destination before offering revoke', async () => {
  vi.stubGlobal('fetch', async (url: string) => url.endsWith('/readers')
    ? Response.json({ collectionId: 'other', readers: [{ id, type: 'user', label: '其他讀者' }] })
    : Response.json({ groups: [{ id, state: 'active', collection_id: 'original', revision: '1' }] }))
  render(<MemoryRouter initialEntries={['/line-harness?view=groups']}><LineHarnessPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: '資料夾權限' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('資料夾已變更')
  expect(screen.queryByText(/其他讀者/)).toBeNull()
  expect(screen.queryByRole('button', { name: '預覽撤銷讀者' })).toBeNull()
})

it('starts with a direct user search and explains empty results until the query changes', async () => {
  const searches: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id, name: '影音' }] })
    if (url.endsWith('/subjects/search')) {
      searches.push(JSON.parse(String(init.body)))
      return Response.json({ subjects: [], page: 1, hasMore: false })
    }
    return Response.json({ id, state: 'draft', sharing: true, collectionId: id, audience: [] })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  const query = await screen.findByRole('textbox', { name: '搜尋使用者或角色' })
  fireEvent.change(query, { target: { value: 'media@example.org' } })
  fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
  expect(searches).toEqual([{ type: 'user', query: 'media@example.org', page: 1 }])
  await screen.findByText(/找不到符合的讀者/)
  fireEvent.change(query, { target: { value: 'media' } })
  expect(screen.queryByText(/找不到符合的讀者/)).toBeNull()
})

it('shows the Presenter device path for an activated folder with readers', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id, name: '影音' }] })
    return Response.json({ id, state: 'active', sharing: true, collectionId: id, audience: ['user:demo'] })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  expect(await screen.findByText(/^讀者登入 Presenter/)).toHaveTextContent('多媒體 → 文件 → 首頁')
  expect(screen.getByText(/^讀者登入 Presenter/)).toHaveTextContent('加入並同步')
})

const people = Array.from({ length: 7 }, (_, i) => ({
  type: 'user',
  id: `11111111-1111-4111-8111-11111111111${i}`,
  label: `同工${i}`,
}))
function readerSetup(extra: Record<string, unknown>) {
  const writes: unknown[] = []
  const setup = { id, state: 'draft', revision: 1, sharing: true, collectionId: id, audience: [`user:${people[6].id}`], ...extra }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [{ id, name: '影音' }] })
    if (url.endsWith('/subjects/search')) return Response.json({ subjects: people, page: 1, hasMore: false })
    if (init.method === 'PUT') writes.push(JSON.parse(String(init.body)))
    return Response.json(setup)
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  return writes
}
it('keeps distinct users across searches, caps additions and submits only their identifiers', async () => {
  const writes = readerSetup({ maxUserReaders: 5 })
  fireEvent.click(await screen.findByRole('button', { name: '搜尋' }))
  fireEvent.click(await screen.findByRole('button', { name: /加入 同工0/ }))
  fireEvent.change(screen.getByRole('textbox', { name: '搜尋使用者或角色' }), { target: { value: '同工' } })
  fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
  expect(await screen.findByRole('button', { name: /已選取 同工0/ })).toBeDisabled()
  expect(screen.getByRole('button', { name: /已有權限 同工6/ })).toBeDisabled()
  for (let i = 1; i < 5; i++) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp('加入 同工' + i) }))
  }
  expect(screen.getByRole('button', { name: /加入 同工5/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: /取消新增讀者 同工2/ }))
  expect(screen.getByRole('button', { name: /加入 同工5/ })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  await waitFor(() => expect(writes).toEqual([{
    sharing: true, collectionId: id, expectedRevision: 1, maxUserReaders: 5,
    addReaders: [0, 1, 3, 4].map(i => ({ type: 'user', id: people[i].id })),
  }]))
})
it('loads a multi-reader draft and echoes support when reducing it to one reader', async () => {
  const writes = readerSetup({ maxUserReaders: 5, addReaders: people.slice(0, 2) })
  fireEvent.click(await screen.findByRole('button', { name: /取消新增讀者 同工1/ }))
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  await waitFor(() => expect(writes).toEqual([{
    sharing: true, collectionId: id, expectedRevision: 1, maxUserReaders: 5,
    addReader: { type: 'user', id: people[0].id },
  }]))
})
it('uses the single-reader contract until the backend advertises support', async () => {
  const writes = readerSetup({})
  fireEvent.click(await screen.findByRole('button', { name: '搜尋' }))
  fireEvent.click(await screen.findByRole('button', { name: /加入 同工0/ }))
  expect(screen.getByRole('button', { name: /加入 同工1/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  await waitFor(() => expect(writes).toEqual([{
    sharing: true, collectionId: id, expectedRevision: 1,
    addReader: { type: 'user', id: people[0].id },
  }]))
})
it('rejects a multi-reader draft without the capability rather than dropping readers', async () => {
  readerSetup({ addReaders: people.slice(0, 2) })
  expect(await screen.findByRole('alert')).toHaveTextContent('此設定連結目前無法使用')
  expect(screen.queryByRole('button', { name: '儲存設定草稿' })).toBeNull()
})

it.each([
  { addReader: people.slice(0, 2) },
  { addReader: { ...people[0], type: 'other' } },
  { addReader: { ...people[0], id: ' ' } },
  { addReader: { ...people[0], label: ' ' } },
])('blocks an invalid single reader on a legacy setup response %#', async setup => {
  readerSetup(setup)
  expect(await screen.findByRole('alert')).toHaveTextContent('此設定連結目前無法使用')
  expect(screen.queryByRole('button', { name: '儲存設定草稿' })).toBeNull()
})

it.each(['announcing', 'unknown'])('keeps the requested readers visible and read-only while %s', async state => {
  readerSetup({ state, maxUserReaders: 5, addReaders: people.slice(0, 2) })
  expect(await screen.findByText('申請讀者（結果待核對）')).toBeVisible()
  expect(screen.getByText(/使用者 · 同工0/)).toBeVisible()
  expect(screen.getByText(/使用者 · 同工1/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /取消新增讀者|儲存設定草稿/ })).toBeNull()
})

it('shows active readers once without pending requests', async () => {
  readerSetup({ state: 'active', addReader: { ...people[0], type: 'role' }, audienceLabels: ['角色 · 同工0'] })
  expect(await screen.findByText('角色 · 同工0')).toBeVisible()
  expect(screen.getAllByText(/同工0/)).toHaveLength(1)
  expect(screen.queryByText('申請讀者（結果待核對）')).toBeNull()
})

function destinationSetup(readers: () => Promise<Response>) {
  const writes: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups') || url.endsWith('/groups/search')) return Response.json({ groups: [] })
    if (url.endsWith('/collections/search')) return Response.json({
      collections: [{ id: 'first', name: '原目的地' }, { id: 'next', name: '其他目的地' }],
    })
    if (url.endsWith('/readers')) return readers()
    if (url.endsWith('/subjects/search')) return Response.json({ subjects: people, page: 1, hasMore: false })
    if (url.endsWith('/collections')) return Response.json({ id: 'new', name: '新目的地' })
    const saved = init.method === 'PUT'
    if (saved) writes.push(JSON.parse(String(init.body)))
    return Response.json({
      id, groupId: id, state: 'draft', revision: 1, sharing: true, maxUserReaders: 5,
      collectionId: saved ? 'next' : 'first', audience: [`user:${people[6].id}`],
      audienceLabels: [saved ? '新名單' : '原名單'],
    })
  })
  render(<MemoryRouter initialEntries={[`/line-harness#intent=${id}`]}><LineHarnessPage /></MemoryRouter>)
  return writes
}

async function chooseOtherFolder() {
  await screen.findByText('原名單')
  const select = screen.getByRole('option', { name: '其他目的地', hidden: true }).closest('select')!
  fireEvent.change(select, { target: { value: 'next' } })
  return select
}

it('checks duplicates and available slots against the verified destination only', async () => {
  destinationSetup(async () => Response.json({
    collectionId: 'next',
    readers: Array.from({ length: 127 }, (_, i) => ({
      type: 'user', subjectId: i ? `reader-${i}` : people[0].id, label: `現有${i}`,
    })),
  }))
  await chooseOtherFolder()
  fireEvent.click(await screen.findByRole('button', { name: '搜尋' }))
  expect(await screen.findByRole('button', { name: /已有權限 同工0/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: /加入 同工6/ }))
  expect(screen.getByRole('button', { name: /加入 同工1/ })).toBeDisabled()
})

it('requires a draft before adding readers to an unverified destination', async () => {
  const writes = destinationSetup(async () => Response.json({ collectionId: 'first', readers: [] }))
  await chooseOtherFolder()
  expect(await screen.findByText(/請先儲存草稿/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '搜尋' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  expect(await screen.findByText('新名單')).toBeVisible()
  expect(screen.getByRole('button', { name: '搜尋' })).toBeEnabled()
  expect(writes).toEqual([{ sharing: true, expectedRevision: 1, collectionId: 'next', maxUserReaders: 5 }])
})

it('ignores late readers after switching back to the original folder', async () => {
  let finish!: (response: Response) => void
  destinationSetup(() => new Promise(resolve => { finish = resolve }))
  const select = await chooseOtherFolder()
  await waitFor(() => expect(finish).toBeTypeOf('function'))
  fireEvent.change(select, { target: { value: 'first' } })
  await act(async () => finish(Response.json({ collectionId: 'next', readers: [] })))
  expect(screen.getByText('原名單')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
  expect(await screen.findByRole('button', { name: /已有權限 同工6/ })).toBeDisabled()
})

it('allows adding readers in the first save of a newly created folder', async () => {
  const writes = destinationSetup(async () => new Response('', { status: 503 }))
  fireEvent.change(await screen.findByRole('textbox', { name: '資料夾名稱' }), { target: { value: '新目的地' } })
  fireEvent.click(screen.getByRole('button', { name: '建立資料夾' }))
  await screen.findByText(/尚未指定讀者/)
  fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
  fireEvent.click(await screen.findByRole('button', { name: /加入 同工6/ }))
  fireEvent.click(screen.getByRole('button', { name: '儲存設定草稿' }))
  await waitFor(() => expect(writes).toEqual([{
    sharing: true, expectedRevision: 1, collectionId: 'new', maxUserReaders: 5,
    addReader: { type: 'user', id: people[6].id },
  }]))
})

it('enables projector control for a group and grants only a listed LINE colleague', async () => {
  const member = 'U' + 'a'.repeat(32)
  const calls: unknown[] = []
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/projectors')) {
      if (init.method === 'PUT') {
        const body = JSON.parse(String(init.body))
        calls.push(body)
        return Response.json({ enabled: true, revision: '3', members: [{ actor: member, label: '影音同工', allowed: true }] })
      }
      return Response.json({ enabled: true, revision: '2', members: [{ actor: member, label: '影音同工', allowed: false }] })
    }
    if (url.endsWith('/groups')) return Response.json({ groups: [{ id, state: 'active', display_name: '影音測試群', revision: '1', source_count: 0, failed_count: 0 }] })
    return Response.json({ collections: [], hasMore: false })
  })
  vi.stubGlobal('fetch', fetcher)
  render(<MemoryRouter><LineHarnessPage /></MemoryRouter>)
  await screen.findByText('影音測試群')
  fireEvent.click(screen.getByRole('button', { name: '投影機操作權限' }))
  fireEvent.click(await screen.findByRole('button', { name: '授予操作權限' }))
  expect(await screen.findByText('影音同工 · 已授權')).toBeInTheDocument()
  expect(calls).toEqual([{ revision: '2', actor: member, allowed: true }])
})
