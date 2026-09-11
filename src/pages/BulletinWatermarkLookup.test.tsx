import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {BulletinWatermarkLookup} from './BulletinWatermarkLookup'

vi.mock('../auth/auth-context', () => ({useAuth: vi.fn()}))
const versions = vi.fn(), create = vi.fn(), read = vi.fn()
const version = {issueId: 'issue-1', locale: 'zh-Hant', revision: 3, sourceAssetId: 'asset-1', sourceSha256: 'a'.repeat(64), rendererVersion: 'pdf-runtime', modelSha256: 'b'.repeat(64), pageCount: 16}
const receipt = {receiptId: 'receipt-1', userId: 'account-1', issueId: 'issue-1', locale: 'zh-Hant', revision: 3, issuedAt: '2026-09-11T00:00:00Z', rendererVersion: 'pdf-runtime'}
function auth(id = 'actor-1', permissions = ['cms:read', 'bulletin:trace']) {
  vi.mocked(useAuth).mockReturnValue({cmsApi: {listBulletinWatermarkVersions: versions, createBulletinWatermarkInvestigation: create, getBulletinWatermarkInvestigation: read}, profile: {id, permissions}} as never)
}
function view() {return <LocaleProvider><BulletinWatermarkLookup issueId="issue-1"/></LocaleProvider>}
beforeEach(() => {
  versions.mockReset().mockResolvedValue([version]); create.mockReset().mockResolvedValue({id: 'job-1'}); read.mockReset()
  document.cookie = 'hhc_admin_locale=zh-Hant; path=/'
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({width: 600, height: 600, close: vi.fn()}))
  auth()
})
afterEach(() => vi.unstubAllGlobals())
async function submit() {
  await waitFor(() => expect(versions).toHaveBeenCalled())
  fireEvent.change(await screen.findByLabelText('查核理由'), {target: {value: '調查測試文件來源與核發紀錄'}})
  fireEvent.change(screen.getByLabelText('PDF 頁碼'), {target: {value: '3'}})
  fireEvent.change(screen.getByLabelText('截圖'), {target: {files: [new File(['png'], 'screenshot.png', {type: 'image/png'})]}})
  await waitFor(() => expect(screen.getByRole('button', {name: '開始查核'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button', {name: '開始查核'}))
}
it('uploads the selected exact scope, polls and only links accounts with separate permission', async () => {
  read.mockResolvedValue({id: 'job-1', status: 'completed', result: 'matched', receipt})
  render(view()); await submit()
  await waitFor(() => expect(create).toHaveBeenCalledWith({scope: expect.objectContaining({issueId: 'issue-1', revision: 3, sourceSha256: 'a'.repeat(64)}), page: 3, reason: '調查測試文件來源與核發紀錄'}, expect.any(File), expect.any(String), expect.any(AbortSignal)))
  expect(await screen.findByText('account-1')).toBeVisible()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('完整識別碼')).not.toBeInTheDocument()
})
it('does not load versions without trace permission', () => {
  auth('actor-1', ['cms:read']); render(view())
  expect(versions).not.toHaveBeenCalled(); expect(screen.queryByLabelText('截圖')).not.toBeInTheDocument()
})
it('aborts and clears pending work when the account changes', async () => {
  let complete!: (value: unknown) => void
  read.mockReturnValue(new Promise(resolve => {complete = resolve}))
  const page = render(view()); await submit()
  await waitFor(() => expect(read).toHaveBeenCalled())
  const signal = read.mock.calls[0]![1] as AbortSignal
  auth('actor-2'); page.rerender(view())
  expect(signal.aborted).toBe(true)
  await act(async () => complete({id: 'job-1', status: 'completed', result: 'matched', receipt}))
  expect(screen.queryByText('account-1')).not.toBeInTheDocument()
  expect(screen.getByLabelText('查核理由')).toHaveValue('')
})
it.each([['completed', 'inconclusive', '無法辨識核發來源，請勿猜測帳號。'], ['failed', 'matched', '查核失敗，未釋出核發來源。'], ['expired', 'matched', '查核與截圖已到期，請重新上傳。']])('never displays a receipt for %s / %s', async (status, result, message) => {
  read.mockResolvedValue({id: 'job-1', status, result, receipt})
  render(view()); await submit()
  expect(await screen.findByText(message)).toBeVisible()
  expect(screen.queryByText('account-1')).not.toBeInTheDocument()
})
it('rejects oversized decoded screenshots before creating a job', async () => {
  vi.mocked(createImageBitmap).mockResolvedValue({width: 5000, height: 5000, close: vi.fn()} as never)
  render(view()); await waitFor(() => expect(versions).toHaveBeenCalled())
  fireEvent.change(screen.getByLabelText('截圖'), {target: {files: [new File(['png'], 'large.png', {type: 'image/png'})]}})
  expect(await screen.findByRole('alert')).toHaveTextContent('PNG/JPEG')
  expect(create).not.toHaveBeenCalled()
})

it('clears a completed identity immediately when trace permission is revoked', async () => {
  read.mockResolvedValue({id: 'job-1', status: 'completed', result: 'matched', receipt})
  const page = render(view()); await submit()
  expect(await screen.findByText('account-1')).toBeVisible()
  auth('actor-1', ['cms:read']); page.rerender(view())
  expect(screen.queryByText('account-1')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('截圖')).not.toBeInTheDocument()
})
it('retries an uncertain creation with the same idempotency key', async () => {
  create.mockRejectedValueOnce(new Error('network lost'))
  read.mockResolvedValue({id: 'job-1', status: 'completed', result: 'inconclusive'})
  render(view()); await submit()
  expect(await screen.findByRole('alert')).toBeVisible()
  fireEvent.click(screen.getByRole('button', {name: '開始查核'}))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(create.mock.calls[0]![2]).toBe(create.mock.calls[1]![2])
  expect(await screen.findByText('無法辨識核發來源，請勿猜測帳號。')).toBeVisible()
})
