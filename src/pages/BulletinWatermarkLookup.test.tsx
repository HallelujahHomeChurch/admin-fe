import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'

import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {BulletinWatermarkLookup} from './BulletinWatermarkLookup'

vi.mock('../auth/auth-context', () => ({useAuth: vi.fn()}))

const create = vi.fn()
const get = vi.fn()
const list = vi.fn()
const listBulletins = vi.fn()
const issue = {id: 'issue-1738', issueNumber: 1738, issueDate: '2026-08-24', status: 'published', version: 1, versions: [{series: 'general', locale: 'zh-Hant', title: '第 1738 期'}]}
const row = {
  id: 'job-1',
  requestedIssue: {issueId: 'issue-1738', issueNumber: 1738, issueDate: '2026-08-24'},
  actualIssue: {issueId: 'issue-1737', issueNumber: 1737, issueDate: '2026-08-17'},
  resolvedLocale: 'zh-Hant',
  resolvedRevision: 3,
  status: 'completed',
  result: 'matched',
  matchMethod: 'payload',
  createdAt: '2026-08-24T03:00:00Z',
  issuedAt: '2026-08-17T01:00:00Z',
  submittedBy: {id: 'actor-1', available: true, displayName: 'Admin User', email: 'admin@example.test'},
  matchedAccount: {id: 'account-1', available: true, displayName: 'Member User', email: 'member@example.test', canNavigate: true},
} as const

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise })
  return {promise, resolve}
}

function auth(permissions = ['cms:bulletins:investigate']) {
  vi.mocked(useAuth).mockReturnValue({
    cmsApi: {createBulletinWatermarkInvestigation: create, getBulletinWatermarkInvestigation: get, listBulletinWatermarkInvestigations: list, listBulletins},
    profile: {id: 'actor-1', email: 'admin@example.test', permissions},
  } as never)
}

function view() {
  return <MemoryRouter><LocaleProvider><BulletinWatermarkLookup/></LocaleProvider></MemoryRouter>
}

beforeEach(() => {
  document.cookie = 'hhc_admin_locale=zh-Hant; path=/'
  create.mockReset().mockResolvedValue({id: 'job-1'})
  get.mockReset().mockResolvedValue({
    id: 'job-1',
    scope: {issueId: 'issue-1738', locale: 'zh-Hant', revision: 3, sourceAssetId: 'asset-1', sourceSha256: 'source-sha', rendererVersion: 'renderer-1', modelSha256: 'model-sha'},
    status: 'completed',
    createdAt: '2026-08-24T03:00:00Z',
    expiresAt: '2026-08-25T03:00:00Z',
  })
  list.mockReset().mockResolvedValue({items: []})
  listBulletins.mockReset().mockResolvedValue({data: [issue], meta: {page: 1, pageSize: 20, total: 1}})
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({width: 600, height: 600, close: vi.fn()}))
  vi.stubGlobal('crypto', {randomUUID: vi.fn(() => 'retry-key')})
  auth()
})

afterEach(() => vi.unstubAllGlobals())

async function chooseIssue(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', {name: /週報期數/}))
  await user.click(await screen.findByRole('option', {name: /#1738/}))
}

async function addFiles(files = [
  new File(['png'], 'screenshot.png', {type: 'image/png'}),
  new File(['pdf'], 'bulletin.pdf', {type: 'application/pdf'}),
]) {
  fireEvent.change(screen.getByLabelText('查核檔案', {selector: 'input'}), {target: {files}})
  await waitFor(() => expect(screen.getByText(files[0]!.name)).toBeVisible())
}

it('renders the independent history page with requested and identified issues', async () => {
  list.mockResolvedValue({items: [row]})
  render(view())

  expect(await screen.findByRole('heading', {name: '週報查核'})).toBeVisible()
  expect(screen.getByRole('button', {name: '返回教會網站'})).toBeVisible()
  expect(screen.getByRole('button', {name: '上傳'})).toBeVisible()
  expect(await screen.findByText('#1738 · 2026-08-24')).toBeVisible()
  expect(screen.getByText('#1737 · 2026-08-17')).toBeVisible()
  expect(screen.getByText('辨識結果與送查期數不同')).toBeVisible()
  expect(screen.getByText('Member User')).toBeVisible()
  expect(screen.queryByRole('link', {name: '帳號詳情'})).not.toBeInTheDocument()
})

it('explains an inconclusive watermark without linking an account even with user access', async () => {
  auth(['cms:bulletins:investigate', 'users:read'])
  list.mockResolvedValue({items: [{
    id: 'inconclusive', requestedIssue: row.requestedIssue, createdAt: row.createdAt,
    submittedBy: row.submittedBy, status: 'completed', result: 'inconclusive',
    reasonCode: 'watermark_inconclusive',
  }]})
  render(view())

  expect(await screen.findByText('查核完成 · 無法辨識')).toBeVisible()
  expect(screen.getByText('浮水印資料不足，無法精確辨識')).toBeVisible()
  expect(screen.queryByRole('link', {name: '帳號詳情'})).not.toBeInTheDocument()
})

it('shows only the requested identity fields', async () => {
  list.mockResolvedValue({items: [row]})
  render(view())

  expect(await screen.findByText('Admin User')).toBeVisible()
  expect(screen.getByText('Member User')).toBeVisible()
  expect(screen.getByText('member@example.test')).toBeVisible()
  expect(screen.queryByText('admin@example.test')).not.toBeInTheDocument()
  expect(screen.queryByText('actor-1')).not.toBeInTheDocument()
  expect(screen.queryByText('account-1')).not.toBeInTheDocument()
})

it('links the matched account only with both account permissions', async () => {
  auth(['cms:bulletins:investigate', 'users:read'])
  list.mockResolvedValue({items: [row]})
  render(view())

  expect(await screen.findByRole('link', {name: '帳號詳情'})).toHaveAttribute('href', '/users/account-1')
})

it('requires an issue and valid files, then submits all files with the preferred source series', async () => {
  const user = userEvent.setup()
  list.mockResolvedValueOnce({items: []}).mockResolvedValue({items: [row]})
  render(view())
  await user.click(await screen.findByRole('button', {name: '上傳'}))

  const confirm = screen.getByRole('button', {name: '確定'})
  expect(confirm).toBeDisabled()
  await chooseIssue(user)
  expect(confirm).toBeDisabled()
  await addFiles()
  expect(confirm).toBeEnabled()
  await user.click(confirm)

  await waitFor(() => expect(create).toHaveBeenCalledWith(
    {issueId: 'issue-1738', series: 'general'},
    expect.arrayContaining([expect.any(File), expect.any(File)]),
    'retry-key',
    expect.any(AbortSignal),
  ))
  await waitFor(() => expect(get).toHaveBeenCalledWith('job-1', expect.any(AbortSignal)))
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
  expect(await screen.findByText('Member User')).toBeVisible()
})

it('enforces the five-file and decoded-image limits before submission', async () => {
  const user = userEvent.setup()
  render(view())
  await user.click(await screen.findByRole('button', {name: '上傳'}))
  await chooseIssue(user)

  fireEvent.change(screen.getByLabelText('查核檔案', {selector: 'input'}), {target: {files: Array.from({length: 6}, (_, index) => new File(['pdf'], `${index}.pdf`, {type: 'application/pdf'}))}})
  expect(await screen.findByRole('alert')).toHaveTextContent('最多只能選擇 5 個檔案')

  vi.mocked(createImageBitmap).mockResolvedValueOnce({width: 5000, height: 5000, close: vi.fn()} as never)
  await addFiles([new File(['png'], 'large.png', {type: 'image/png'})])
  expect(screen.getByText('圖片必須有效且不可超過 2,000 萬像素')).toBeVisible()
  expect(screen.getByRole('button', {name: '確定'})).toBeDisabled()
  expect(create).not.toHaveBeenCalled()
})

it('reuses the idempotency key when an uncertain create is retried', async () => {
  const user = userEvent.setup()
  create.mockRejectedValueOnce(new Error('network lost')).mockResolvedValueOnce({id: 'job-1'})
  list.mockResolvedValueOnce({items: []}).mockResolvedValue({items: [row]})
  render(view())
  await user.click(await screen.findByRole('button', {name: '上傳'}))
  await chooseIssue(user)
  await addFiles([new File(['pdf'], 'bulletin.pdf', {type: 'application/pdf'})])

  await user.click(screen.getByRole('button', {name: '確定'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('無法建立查核')
  await user.click(screen.getByRole('button', {name: '確定'}))

  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(create.mock.calls[0]![2]).toBe(create.mock.calls[1]![2])
})

it('does not restore files whose validation finishes after the dialog closes', async () => {
  const user = userEvent.setup()
  const bitmap = deferred<{width: number; height: number; close: ReturnType<typeof vi.fn>}>()
  vi.mocked(createImageBitmap).mockReturnValueOnce(bitmap.promise as never)
  render(view())
  await user.click(await screen.findByRole('button', {name: '上傳'}))

  fireEvent.change(screen.getByLabelText('查核檔案', {selector: 'input'}), {target: {files: [new File(['png'], 'late.png', {type: 'image/png'})]}})
  await waitFor(() => expect(createImageBitmap).toHaveBeenCalledTimes(1))
  await user.click(screen.getByRole('button', {name: '取消'}))
  bitmap.resolve({width: 600, height: 600, close: vi.fn()})
  await user.click(screen.getByRole('button', {name: '上傳'}))

  await waitFor(() => expect(screen.queryByText('late.png')).not.toBeInTheDocument())
})

it('never accepts more than five files across concurrent validation batches', async () => {
  const user = userEvent.setup()
  const bitmaps = Array.from({length: 6}, () => deferred<{width: number; height: number; close: ReturnType<typeof vi.fn>}>())
  let bitmapIndex = 0
  vi.mocked(createImageBitmap).mockImplementation(() => bitmaps[bitmapIndex++]!.promise as never)
  render(view())
  await user.click(await screen.findByRole('button', {name: '上傳'}))
  const input = screen.getByLabelText('查核檔案', {selector: 'input'})

  fireEvent.change(input, {target: {files: Array.from({length: 3}, (_, index) => new File(['png'], `first-${index}.png`, {type: 'image/png'}))}})
  await waitFor(() => expect(createImageBitmap).toHaveBeenCalledTimes(3))
  fireEvent.change(input, {target: {files: Array.from({length: 3}, (_, index) => new File(['png'], `second-${index}.png`, {type: 'image/png'}))}})
  await waitFor(() => expect(vi.mocked(createImageBitmap).mock.calls.length).toBeGreaterThanOrEqual(5))
  for (const bitmap of bitmaps.slice(0, bitmapIndex)) bitmap.resolve({width: 600, height: 600, close: vi.fn()})

  await screen.findByText('first-0.png')
  await waitFor(() => expect(screen.queryAllByRole('button', {name: /^移除 /})).toHaveLength(5))
})

it('aborts an in-flight create and never starts polling after unmount', async () => {
  const user = userEvent.setup()
  const pendingCreate = deferred<{id: string}>()
  create.mockReturnValueOnce(pendingCreate.promise)
  const rendered = render(view())
  await user.click(await screen.findByRole('button', {name: '上傳'}))
  await chooseIssue(user)
  await addFiles([new File(['pdf'], 'bulletin.pdf', {type: 'application/pdf'})])
  await user.click(screen.getByRole('button', {name: '確定'}))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1))

  const signal = create.mock.calls[0]![3] as AbortSignal
  rendered.unmount()
  pendingCreate.resolve({id: 'job-1'})
  await Promise.resolve()

  expect(signal.aborted).toBe(true)
  expect(list).toHaveBeenCalledTimes(1)
})

it('does not load or render the workspace without investigate access', () => {
  auth([])
  render(view())
  expect(list).not.toHaveBeenCalled()
  expect(screen.queryByRole('heading', {name: '週報查核'})).not.toBeInTheDocument()
})

it('offers a retry for issue lookup failures instead of silently showing no results', async () => {
  listBulletins.mockRejectedValueOnce({status:403})
  render(view())
  await userEvent.click(screen.getByRole('button', {name:'上傳'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('無法讀取週報期數。')
  await userEvent.click(screen.getByRole('button', {name:'重試'}))
  await waitFor(() => expect(listBulletins).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
