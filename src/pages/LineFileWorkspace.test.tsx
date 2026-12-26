import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { LineHarnessPage } from './LineHarnessPage'
import type { HarnessFile } from '../lib/line-harness-api'

const source = '12345678-1234-4134-8123-123456789abc'
const group = '11111111-1111-4111-8111-111111111111'
const folder = 'a'.repeat(32)
const token = () => 'synthetic'
const refresh = async () => 'refreshed-synthetic'
let actor = 'operator-A'
vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({
    profile: { id: actor },
    getAccessToken: token,
    refreshAccessToken: refresh,
  }),
}))
vi.mock('../preferences/locale-context', () => ({
  useLocale: () => ({ locale: 'zh-Hant' }),
}))
const file: HarnessFile = {
  id: source,
  groupId: group,
  groupName: '測試群組',
  collectionId: folder,
  itemId: 'b'.repeat(32),
  name: '流程.pdf',
  receivedAt: '2026-11-23T02:00:00Z',
  expiresAt: '2099-01-01T00:00:00Z',
  status: 'available',
  reason: null,
  revision: 'opaque:2',
  canRetry: false,
  canRemove: true,
}
function page(url = '/line-harness') {
  return (
    <MemoryRouter initialEntries={[url]}>
      <LineHarnessPage />
    </MemoryRouter>
  )
}
function server(
  handle: (
    path: string,
    body: Record<string, unknown>,
  ) => Response | Promise<Response>,
) {
  const calls: { path: string; body: Record<string, unknown> }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('/api/line/harness/admin', '')
    const body = JSON.parse(String(init.body ?? '{}'))
    calls.push({ path, body })
    if (path === '/collections/search')
      return Response.json({
        collections: [{ id: folder, name: '主日投影' }],
        hasMore: false,
      })
    if (path === '/groups/search')
      return Response.json({ groups: [], hasMore: false })
    return handle(path, body)
  })
  return calls
}
afterEach(() => {
  sessionStorage.clear()
  vi.unstubAllGlobals()
  actor = 'operator-A'
})
it('opens the selected folder, previews a single removal, and recovers an uncertain result using the original revision and operation', async () => {
  let attempts = 0
  const calls = server((path) => {
    if (path === '/files/search')
      return Response.json({
        files: attempts === 2 ? [] : [file],
        hasMore: false,
      })
    if (path === `/files/${source}/remove`) {
      attempts++
      return attempts === 1
        ? new Response('', { status: 503 })
        : Response.json({ state: 'completed' })
    }
    throw Error('Unexpected endpoint')
  })
  const view = render(page("/line-harness?folder=" + folder))
  fireEvent.click(await screen.findByText('流程.pdf', {}, { timeout: 10000 }))
  fireEvent.click(screen.getByRole('button', { name: '移出分享' }))
  expect(screen.getByText(/其他檔案與 LINE 原訊息/)).toBeVisible()
  expect(attempts).toBe(0)
  fireEvent.click(screen.getByRole('button', { name: '確認移出分享' }))
  await screen.findByText(/上次操作的結果尚未確認/)
  view.unmount()
  render(page())
  fireEvent.click(await screen.findByRole('button', { name: '核對上次操作' }))
  await screen.findByText(/尚無分享附件/)
  const writes = calls.filter((c) => c.path.endsWith('/remove'))
  expect(writes).toHaveLength(2)
  expect(writes[0].body).toEqual({
    expectedRevision: file.revision,
    operationId: expect.any(String),
  })
  expect(writes[1]).toEqual(writes[0])
  expect(calls.find((c) => c.path === '/files/search')?.body).toEqual({
    collectionId: folder,
  })
})
it('finds failed and expired sources across folders and retries only an eligible failed file without an Asset item', async () => {
  const bad: HarnessFile = {
    ...file,
    status: 'failed',
    itemId: null,
    reason: 'download_failed',
    canRetry: true,
    canRemove: false,
  }
  const expired = {
    ...bad,
    id: group,
    name: '附件已到期',
    reason: 'source_expired',
    status: 'expired',
    canRetry: false,
  }
  const calls = server((path) =>
    path === '/files/search'
      ? Response.json({ files: [bad, expired], hasMore: false })
      : Response.json({ state: 'completed' }),
  )
  render(page(`/line-harness?inbox=1&group=${group}`))
  fireEvent.click(await screen.findByRole('button', { name: '附件已到期' }))
  expect(screen.getByText(/已到期，請群組成員重新上傳/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '重新處理' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: file.name }))
  expect(screen.queryByRole('button', { name: '下載原檔' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '重新處理' }))
  await waitFor(() =>
    expect(calls.some((c) => c.path.endsWith('/retry'))).toBe(true),
  )
  expect(calls.find((c) => c.path === '/files/search')?.body).toEqual({
    attentionOnly: true,
    groupId: group,
  })
})
it('discards late file responses after an account change and never presents previous-account filenames to the new actor', async () => {
  let finish!: (response: Response) => void
  server(() =>
    actor === 'operator-A'
      ? new Promise((resolve) => {
          finish = resolve
        })
      : new Response('', { status: 403 }),
  )
  const view = render(page('/line-harness?inbox=1'))
  await waitFor(() => expect(finish).toBeTypeOf('function'))
  actor = 'operator-B'
  view.rerender(page('/line-harness?inbox=1'))
  await screen.findByRole('alert')
  finish(Response.json({ files: [file], hasMore: false }))
  expect(screen.queryByText(file.name)).not.toBeInTheDocument()
})

it('never retries an old account mutation on a late 401 after an account switch', async () => {
  let finish!: (r: Response) => void
  const calls = server((path) => {
    if (path.endsWith('/retry'))
      return new Promise((resolve) => {
        finish = resolve
      })
    return Response.json({
      files: [{ ...file, status: 'failed', canRetry: true, canRemove: false }],
      hasMore: false,
    })
  })
  const view = render(page('/line-harness?inbox=1'))
  fireEvent.click(await screen.findByText(file.name, {}, { timeout: 10000 }))
  fireEvent.click(screen.getByRole('button', { name: '重新處理' }))
  await waitFor(() => expect(finish).toBeTypeOf('function'))
  actor = 'operator-B'
  view.rerender(page('/line-harness?inbox=1'))
  finish(new Response(null, { status: 401 }))
  await screen.findByText(file.name, {}, { timeout: 10000 })
  expect(calls.filter((c) => c.path.endsWith('/retry'))).toHaveLength(1)
  expect(screen.queryByRole('button', { name: '核對上次操作' })).toBeNull()
})

it('looks up the selected collection directly and ignores stale folder reader responses', async () => {
  const nextFolder = 'c'.repeat(32)
  const nextGroup = '22222222-2222-4222-8222-222222222222'
  const lookups: unknown[] = []
  let firstReaders!: (res: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body ?? '{}'))
      if (url.endsWith('/collections/search'))
        return Response.json({
          hasMore: false,
          collections: [
            { id: folder, name: '第一資料夾' },
            { id: nextFolder, name: '第二資料夾' },
          ],
        })
      if (url.endsWith('/groups/search')) {
        lookups.push(body)
        return Response.json({
          hasMore: false,
          groups: [
            {
              id: body.collectionId === folder ? group : nextGroup,
              collection_id: body.collectionId,
              state: 'active',
              display_name:
                body.collectionId === folder ? '第一來源' : '第二來源',
            },
          ],
        })
      }
      if (url.endsWith('/files/search'))
        return Response.json({ hasMore: false, files: [] })
      if (url.endsWith(`/${group}/readers`))
        return new Promise((resolve) => {
          firstReaders = resolve
        })
      if (url.endsWith(`/${nextGroup}/readers`))
        return Response.json({ collectionId: nextFolder, readers: [{ label: '第二群讀者' }] })
      throw Error('Unexpected request')
    }),
  )
  render(page('/line-harness?folder=' + folder))
  fireEvent.click(await screen.findByRole('button', { name: '查看資料夾讀者' }))
  await waitFor(() => expect(firstReaders).toBeTypeOf('function'))
  const select = screen.getByRole('option', { name: '第二資料夾', hidden: true }).closest('select')!
  fireEvent.change(select, { target: { value: nextFolder } })
  await screen.findByText(/來源群組 · 第二來源/)
  firstReaders(Response.json({ collectionId: folder, readers: [{ label: '第一群讀者' }] }))
  fireEvent.click(screen.getByRole('button', { name: '查看資料夾讀者' }))
  await screen.findByText('第二群讀者')
  expect(screen.queryByText('第一群讀者')).toBeNull()
  expect(lookups).toEqual([
    { collectionId: folder },
    { collectionId: nextFolder },
  ])
})

it('resolves an off-page historical destination before offering removal and names that folder in the impact preview', async () => {
  let resolveLookup!: (r: Response) => void
  const destination = 'old-destination'
  const scopeBodies: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body ?? '{}'))
    if (url.endsWith('/collections/search')) {
      if (body.collectionId) {
        scopeBodies.push(body)
        return new Promise((resolve) => {
          resolveLookup = resolve
        })
      }
      return Response.json({
        collections: [{ id: folder, name: '目前的資料夾' }],
        hasMore: true,
        cursor: 'next',
      })
    }
    if (url.endsWith('/files/search'))
      return Response.json({
        files: [{ ...file, collectionId: destination }],
        hasMore: false,
      })
    throw Error('No mutations or pagination expected')
  })
  render(page('/line-harness?inbox=1'))
  fireEvent.click(await screen.findByText(file.name))
  await waitFor(() => expect(resolveLookup).toBeTypeOf('function'))
  expect(screen.getByRole('button', { name: '移出分享' })).toBeDisabled()
  resolveLookup(
    Response.json({
      collections: [{ id: destination, name: '先前主日投影' }],
      hasMore: false,
    }),
  )
  await screen.findByText('先前主日投影')
  fireEvent.click(screen.getByRole('button', { name: '移出分享' }))
  expect(
    screen.getByRole('region', { name: '確認移出分享' }),
  ).toHaveTextContent('先前主日投影')
  expect(scopeBodies).toEqual([{ collectionId: destination }])
})

it.each(['second', 'inbox'])('keeps deep-linked folder %s distinct from the mobile attention queue', async target => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/collections/search')) {
      const body = JSON.parse(String(init.body))
      return body.collectionId === target
        ? Response.json({ collections: [{ id: target, name: '第二頁資料夾' }], hasMore: false })
        : Response.json({ collections: [{ id: folder, name: '首頁資料夾' }], hasMore: true, cursor: 'next' })
    }
    return Response.json({ files: [], groups: [], hasMore: false })
  })
  render(page('/line-harness?folder=' + target))
  await screen.findByRole('heading', { name: '第二頁資料夾' })
  const option = screen.getByRole('option', { name: '第二頁資料夾', hidden: true }) as HTMLOptionElement
  expect(option.selected).toBe(true)
  expect(screen.queryByRole('option', { name: '待處理檔案', hidden: true })).toBeNull()
  expect(screen.getByRole('link', { name: '待處理檔案' })).toHaveAttribute('href', '/line-harness?inbox=1')
})

it.each(['available', 'processing', 'failed'] as const)(
  'shows group indexing failure separately from %s attachment availability',
  async status => {
    const calls = server(() => Response.json({ files: [{
      ...file, status, indexStatus: 'failed', reason: status === 'failed' ? 'publication_failed' : null,
      itemId: status === 'available' ? file.itemId : null, canRetry: status === 'failed',
    }], hasMore: false }))
    render(page('/line-harness?inbox=1'))
    const expected = status === 'available'
      ? '群內搜尋索引失敗，仍可在 Presenter 同步'
      : '群內搜尋索引失敗'
    expect(await screen.findByText(expected)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: file.name }))
    expect(screen.getByRole('region', { name: '檔案詳情' })).toHaveTextContent(expected)
    expect(Boolean(screen.queryByRole('button', { name: '重新處理' }))).toBe(status === 'failed')
    expect(Boolean(screen.queryByRole('button', { name: '下載原檔' }))).toBe(status === 'available')
    if (status !== 'available') expect(screen.queryByText(/仍可在 Presenter 同步/)).toBeNull()
    expect(calls.filter(c => c.path === '/files/search').map(c => c.body)).toEqual([{ attentionOnly: true }])
  },
)

it.each(['retry', 'remove'] as const)('refreshes the mounted list once after an earlier %s completes', async action => {
  let finish!: (response: Response) => void
  let done = false
  let reads = 0
  server((path) => {
    if (path.endsWith('/' + action)) return new Promise<Response>(resolve => { finish = resolve })
    reads++
    return Response.json({ files: done ? [] : [{ ...file, canRetry: action === 'retry', status: action === 'retry' ? 'failed' : 'available' }], hasMore: false })
  })
  render(page())
  fireEvent.click(await screen.findByRole('button', { name: file.name }))
  fireEvent.click(screen.getByRole('button', { name: action === 'retry' ? '重新處理' : '移出分享' }))
  if (action === 'remove') fireEvent.click(screen.getByRole('button', { name: '確認移出分享' }))
  await waitFor(() => expect(finish).toBeTypeOf('function'))
  fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
  await waitFor(() => expect(reads).toBe(2))
  expect(await screen.findByRole('button', { name: file.name })).toBeVisible()
  done = true
  finish(Response.json({ state: 'completed' }))
  expect(await screen.findByText(/尚無分享附件/)).toBeVisible()
  expect(reads).toBe(3)
})

it('leaves the new account list alone when the previous account finishes removal', async () => {
  let finish!: (response: Response) => void
  let reads = 0
  server(path => {
    if (path.endsWith('/remove')) return new Promise<Response>(resolve => { finish = resolve })
    reads++
    return Response.json({ files: [file], hasMore: false })
  })
  const view = render(page())
  fireEvent.click(await screen.findByRole('button', { name: file.name }))
  fireEvent.click(screen.getByRole('button', { name: '移出分享' }))
  fireEvent.click(screen.getByRole('button', { name: '確認移出分享' }))
  await waitFor(() => expect(finish).toBeTypeOf('function'))
  actor = 'operator-B'
  view.rerender(page())
  await waitFor(() => expect(reads).toBe(2))
  await act(async () => finish(Response.json({ state: 'completed' })))
  expect(reads).toBe(2)
  expect(screen.getByRole('button', { name: file.name })).toBeVisible()
})

it.each(['another-folder', undefined])('discards the readers and rechecks the source once for an unverified folder %s', async returnedFolder => {
  let searches = 0
  let requests = 0
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/collections/search'))
      return Response.json({ collections: [{ id: folder, name: '原資料夾' }], hasMore: false })
    if (url.endsWith('/groups/search')) {
      searches++
      return Response.json({ groups: [{ id: group, collection_id: folder, state: 'active' }] })
    }
    if (url.endsWith('/readers')) {
      requests++
      return requests === 1
        ? Response.json({ collectionId: folder, readers: [{ label: '原讀者' }] })
        : Response.json({ collectionId: returnedFolder, readers: [{ label: '未核對的讀者' }] })
    }
    return Response.json({ files: [], hasMore: false })
  })
  render(page('/line-harness?folder=' + folder))
  fireEvent.click(await screen.findByRole('button', { name: '查看資料夾讀者' }))
  await screen.findByText('原讀者')
  fireEvent.click(screen.getByRole('button', { name: '查看資料夾讀者' }))
  await screen.findByText('無法核對讀者所屬的資料夾，已重新查詢來源群組。')
  expect(screen.queryByText('原讀者')).toBeNull()
  expect(screen.queryByText('未核對的讀者')).toBeNull()
  await waitFor(() => expect(searches).toBe(2))
  expect(requests).toBe(2)
})

it('searches across folders on entry and keeps management outside the destination selector', async () => {
  const calls = server(() => Response.json({ files: [file], hasMore: false }))
  render(page())
  await screen.findByText(file.name)
  expect(calls.find(c => c.path === '/files/search')?.body).toEqual({})
  expect(screen.getByRole('link', { name: '來源群組' })).toHaveAttribute('href', '/line-harness?view=groups')
  expect(screen.getByRole('option', { name: '全部資料夾', hidden: true })).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: '搜尋檔名' }), { target: { value: '流程' } })
  fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
  await waitFor(() => expect(calls.at(-1)?.body).toEqual({ query: '流程' }))
})

it('names and clears a group filter even when no attachment matches', async () => {
  const searches: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/groups/search')) return Response.json({ groups: [{ id: group, display_name: '敬拜團' }] })
    if (url.endsWith('/collections/search')) return Response.json({ collections: [], hasMore: false })
    searches.push(JSON.parse(String(init.body)))
    return Response.json({ files: [], hasMore: false })
  })
  render(page('/line-harness?inbox=1&group=' + group))
  await screen.findByText(/敬拜團/)
  expect(screen.getByText(/不含僅收錄到群組的附件/)).toBeVisible()
  expect(await screen.findByText('目前沒有待處理的分享附件')).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: '清除群組篩選' }))
  await waitFor(() => expect(searches).toEqual([{ attentionOnly: true, groupId: group }, { attentionOnly: true }]))
})

it('labels UUID photos with Taiwan receipt time and a searchable suffix while retaining the original name', async () => {
  const original = `${source}.JPG`
  const calls = server(() => Response.json({ files: [
    { ...file, name: original },
    { ...file, id: group, name: '主日.JPG', status: 'failed', reason: 'publication_failed' },
  ], hasMore: false }))
  render(page())
  expect(await screen.findByText('發布失敗')).toBeVisible()
  expect(screen.getByText(/已載入的檔案中有/)).toBeVisible()
  expect(screen.getByRole('button', { name: '主日.JPG' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /圖片 11\/23 10:00.*789ABC/ }))
  expect(screen.getByText(original)).toBeVisible()
  fireEvent.change(screen.getByRole('textbox', { name: '搜尋檔名' }), { target: { value: '#789ABC' } })
  fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
  await waitFor(() => expect(calls.some(c => c.body.query === '789ABC')).toBe(true))
})

it.each(['download_failed', 'download_window_closed'])(
  'explains how to recover unsupported slides instead of suggesting the same upload (%s)',
  async (reason) => {
    const slides = { ...file, name: 'Slides.PPTX', status: 'failed', itemId: null, reason, canRemove: false }
    server(() => Response.json({ files: [slides], hasMore: false }))
    render(page())
    const advice = /請改傳 PDF/
    await screen.findByText(advice)
    fireEvent.click(screen.getByRole('button', { name: slides.name }))
    expect(screen.getByText(advice)).toBeTruthy()
    expect(screen.queryByText(/請群組成員重新上傳/)).toBeNull()
  },
)
