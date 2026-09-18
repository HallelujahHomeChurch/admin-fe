import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {MemoryRouter} from 'react-router-dom'
import {useAuth} from '../auth/auth-context'
import {LocaleProvider} from '../preferences/locale-context'
import {BulletinWatermarkLookup} from './BulletinWatermarkLookup'

vi.mock('../auth/auth-context', () => ({useAuth: vi.fn()}))
const versions = vi.fn(), create = vi.fn(), list = vi.fn()
const version = {issueId: 'issue-1', locale: 'zh-Hant', revision: 3, sourceAssetId: 'asset-1', sourceSha256: 'a'.repeat(64), rendererVersion: 'pdf-runtime', modelSha256: 'b'.repeat(64), pageCount: 16}
const row = {id: 'job-1', locale: 'zh-Hant', revision: 3, status: 'completed', result: 'matched', createdAt: '2026-09-11T01:00:00Z', issuedAt: '2026-09-11T00:00:00Z', submittedBy: {id: 'actor-1', available: true, displayName: 'Admin User', email: 'admin@example.test'}, matchedAccount: {id: 'account-1', available: true, displayName: 'Member User', email: 'member@example.test', canNavigate: false}}
function auth(id = 'actor-1', permissions = ['cms:bulletins:read', 'cms:bulletins:investigate']) {
  vi.mocked(useAuth).mockReturnValue({cmsApi: {listBulletinWatermarkVersions: versions, listBulletinWatermarkInvestigations: list, createBulletinWatermarkInvestigation: create}, profile: {id, permissions}} as never)
}
function view() {return <MemoryRouter><LocaleProvider><BulletinWatermarkLookup issueId="issue-1"/></LocaleProvider></MemoryRouter>}
beforeEach(() => {
  versions.mockReset().mockResolvedValue([{...version, locale: 'en'}, version]); create.mockReset().mockResolvedValue({id: 'job-1'}); list.mockReset().mockResolvedValue({items: []})
  document.cookie = 'hhc_admin_locale=zh-Hant; path=/'
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({width: 600, height: 600, close: vi.fn()}))
  auth()
})
afterEach(() => vi.unstubAllGlobals())
async function submit() {
  await waitFor(() => expect(versions).toHaveBeenCalled())
  fireEvent.change(screen.getByLabelText('查核檔案'), {target: {files: [new File(['png'], 'screenshot.png', {type: 'image/png'}), new File(['pdf'], 'bulletin.pdf', {type: 'application/pdf'})]}})
  await waitFor(() => expect(screen.getByRole('button', {name: '開始查核'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button', {name: '開始查核'}))
}

it('shows issue history with exact account identities and only authorized account links', async () => {
  list.mockResolvedValue({items: [row]})
  render(view())
  expect(await screen.findByText('Member User')).toBeVisible()
  expect(screen.getByText('member@example.test')).toBeVisible()
  expect(screen.getByText('account-1')).toBeVisible()
  expect(screen.getByText('Admin User')).toBeVisible()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})

it('links a matched account only when the server permits navigation', async () => {
  list.mockResolvedValue({items: [{...row, matchedAccount: {...row.matchedAccount, canNavigate: true}}]})
  render(view())
  expect(await screen.findByRole('link', {name: '帳號詳情'})).toHaveAttribute('href', '/users/account-1')
})

it('keeps the UUID visible when current account details are unavailable', async () => {
  list.mockResolvedValue({items: [{...row, matchedAccount: {id: 'account-1', available: false}}]})
  render(view())
  expect(await screen.findByText('帳號資訊已無法提供')).toBeVisible()
  expect(screen.getByText('account-1')).toBeVisible()
})

it('defaults to Traditional Chinese and uploads all selected files', async () => {
  list.mockResolvedValueOnce({items: []}).mockResolvedValue({items: [row]})
  render(view()); await submit()
  await waitFor(() => expect(create).toHaveBeenCalledWith({issueId: 'issue-1', locale: 'zh-Hant'}, expect.arrayContaining([expect.any(File), expect.any(File)]), expect.any(String), expect.any(AbortSignal)))
  expect(await screen.findByText('Member User')).toBeVisible()
})

it('allows investigators and hides the card without investigate access', async () => {
  auth('actor-1', ['cms:bulletins:investigate']); const admin = render(view())
  await waitFor(() => expect(versions).toHaveBeenCalled())
  admin.unmount(); versions.mockClear(); list.mockClear()
  auth('actor-1', []); render(view())
  expect(versions).not.toHaveBeenCalled(); expect(list).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('查核檔案')).not.toBeInTheDocument()
})

it('rejects oversized decoded screenshots before creating a job', async () => {
  vi.mocked(createImageBitmap).mockResolvedValue({width: 5000, height: 5000, close: vi.fn()} as never)
  render(view()); await waitFor(() => expect(versions).toHaveBeenCalled())
  fireEvent.change(screen.getByLabelText('查核檔案'), {target: {files: [new File(['png'], 'large.png', {type: 'image/png'})]}})
  expect(await screen.findByRole('alert')).toHaveTextContent('PNG、JPEG 或 PDF')
  expect(create).not.toHaveBeenCalled()
})

it('retries an uncertain creation with the same idempotency key', async () => {
  create.mockRejectedValueOnce(new Error('network lost'))
  render(view()); await submit()
  expect(await screen.findByRole('alert')).toBeVisible()
  fireEvent.click(screen.getByRole('button', {name: '開始查核'}))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(create.mock.calls[0]![2]).toBe(create.mock.calls[1]![2])
})
