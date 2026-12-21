import { ToastProvider } from '@hallelujahhomechurch/ui'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { LocaleProvider } from '../preferences/locale-context'
import { CmsPage } from './CmsPage'

const cmsApi = vi.hoisted(() => ({
  listBulletins: vi.fn(),
  deleteBulletin: vi.fn(),
  createBulletin: vi.fn(),
  createBulletinUpload: vi.fn(),
  uploadFile: vi.fn(),
  completeBulletinUpload: vi.fn(),
  getBulletinTemplateSettings: vi.fn(),
  saveBulletinTemplateSettings: vi.fn(),
}))
vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ cmsApi, profile: { permissions: ['cms:bulletins:write'] } }) }))
vi.mock('./bulletins/bulletin-file', async (importOriginal) => ({
  ...await importOriginal<typeof import('./bulletins/bulletin-file')>(),
  bulletinChecksum: async () => 'a'.repeat(64),
}))

function mount(path = '/content/bulletins') {
  const router = createMemoryRouter([
    { path: '/content/bulletins', element: <CmsPage /> },
    { path: '/content/bulletins/:id', element: <h1>Saved issue</h1> },
    { path: '/elsewhere', element: <h1>Other page</h1> },
  ], { initialEntries: ['/elsewhere', path], initialIndex: 1 })
  render(<LocaleProvider><ToastProvider dismissLabel="Close"><RouterProvider router={router} /></ToastProvider></LocaleProvider>)
  return router
}

beforeEach(() => {
  document.cookie = 'hhc_admin_locale=en; Path=/'
  cmsApi.listBulletins.mockReset().mockResolvedValue({ data: [], meta: { total: 0 } })
  cmsApi.createBulletin.mockReset().mockResolvedValue({ id: 'issue-new' })
  cmsApi.getBulletinTemplateSettings.mockReset().mockResolvedValue({version:7,visionMission:'Mission',visionFellowship:'Fellowship',visionCommitment:'Commitment'})
  cmsApi.saveBulletinTemplateSettings.mockReset()
})

it('keeps shared cover settings owned by the backend',async()=>{
  mount()
  await waitFor(()=>expect(cmsApi.listBulletins).toHaveBeenCalled())
  expect(screen.queryByRole('button',{name:'Shared cover settings'})).not.toBeInTheDocument()
  expect(cmsApi.getBulletinTemplateSettings).not.toHaveBeenCalled()
})

async function openDraft() {
  await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '42')
}

it.each(['cancel', 'escape'])('protects %s dismissal and resets the draft after discard', async (dismiss) => {
  mount()
  await openDraft()
  if (dismiss === 'cancel') await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  else await userEvent.keyboard('{Escape}')
  expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('42')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByRole('dialog', { name: 'Create weekly bulletin issue' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
  expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('')
})

it('guards route navigation and browser unload for the create draft', async () => {
  const router = mount()
  await openDraft()
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  await act(async () => { void router.navigate('/elsewhere') })
  await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('42')
  await act(async () => { void router.navigate('/elsewhere') })
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('heading', { name: 'Other page' })).toBeInTheDocument()
})

it('keeps a failed create draft and its navigation guard', async () => {
  cmsApi.createBulletin.mockRejectedValue(new Error('unavailable'))
  const router = mount()
  await openDraft()
  await userEvent.click(screen.getByRole('button', { name: 'Issue date Issue date' }))
  const calendar = await screen.findByRole('grid')
  await userEvent.click(within(calendar).getAllByRole('button').find((button) => !button.hasAttribute('disabled') && button.textContent === '15')!)
  await userEvent.click(screen.getByRole('button', { name: 'Create' }))
  await screen.findByText('Unable to create the bulletin issue.')
  expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('42')
  await act(async () => { void router.navigate('/elsewhere') })
  expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
})

it('creates the draft and navigates without a stale discard prompt', async () => {
  mount()
  await openDraft()
  await userEvent.click(screen.getByRole('button', { name: 'Issue date Issue date' }))
  const calendar = await screen.findByRole('grid')
  await userEvent.click(within(calendar).getAllByRole('button').find((button) => !button.hasAttribute('disabled') && button.textContent === '15')!)
  await userEvent.click(screen.getByRole('button', { name: 'Create' }))
  expect(await screen.findByRole('heading', { name: 'Saved issue' })).toBeInTheDocument()
  expect(cmsApi.createBulletin).toHaveBeenCalledWith(42, expect.stringMatching(/^\d{4}-\d{2}-15$/), expect.any(String))
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
})

it.each(['', '  Weekly message  '])('requires only the title and submits the trimmed subtitle %j', { timeout: 12_000 }, async (value) => {
  const user = userEvent.setup()
  cmsApi.createBulletin.mockResolvedValueOnce({ id: 'issue-new', version: 1 })
  cmsApi.createBulletinUpload.mockResolvedValueOnce({ asset: { id: 'asset-new' }, uploadTarget: {} })
  cmsApi.uploadFile.mockResolvedValueOnce(undefined)
  cmsApi.completeBulletinUpload.mockResolvedValueOnce({ id: 'issue-new', version: 2 })
  mount()
  await user.click(screen.getByRole('button', { name: 'Create issue' }))
  await user.type(screen.getByRole('textbox', { name: 'Issue number' }), '1749')
  await user.click(screen.getByRole('button', { name: 'Issue date Issue date' }))
  const calendar = await screen.findByRole('grid')
  await user.click(within(calendar).getAllByRole('button').find((button) => !button.hasAttribute('disabled') && button.textContent === '15')!)
  await user.upload(screen.getByLabelText('PDF file'), new File(['%PDF-1.7'], '1749.pdf', { type: 'application/pdf' }))

  const title = screen.getByRole('textbox', { name: 'Title' })
  const subtitle = screen.getByRole('textbox', { name: 'Subtitle' })
  const upload = screen.getByRole('button', { name: 'Upload' })
  expect(title).toBeRequired()
  expect(subtitle).not.toBeRequired()
  expect(upload).toBeDisabled()
  await user.click(subtitle)
  await user.paste('  Weekly message  ')
  expect(subtitle).toHaveValue('  Weekly message  ')
  expect(upload).toBeDisabled()
  await user.clear(subtitle)
  expect(subtitle).toHaveValue('')
  await user.click(title)
  await user.paste('  Good Creation  ')
  expect(title).toHaveValue('  Good Creation  ')
  expect(upload).toBeEnabled()
  expect(cmsApi.createBulletin).not.toHaveBeenCalled()

  if (value) {
    await user.click(subtitle)
    await user.paste(value)
  }
  expect(subtitle).toHaveValue(value)
  await user.click(upload)
  expect(await screen.findByRole('heading', { name: 'Saved issue' })).toBeInTheDocument()
  expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-new', 'asset-new', 1, expect.objectContaining({
    title: 'Good Creation',
    subtitle: value.trim(),
  }), expect.any(AbortSignal))
})

it('returns to the last available filtered page after deleting its only successor', async () => {
  const issue = { id:'draft', issueNumber:101, issueDate:'2026-08-09', status:'draft', version:8, versions:[], updatedAt:'2026-08-10T00:00:00Z' }
  cmsApi.listBulletins.mockResolvedValueOnce({data:[issue], meta:{total:21}})
    .mockResolvedValueOnce({data:[{...issue,id:'earlier',issueNumber:100}],meta:{total:20}})
  const router = mount('/content/bulletins?page=2&q=meeting')
  await userEvent.click(await screen.findByRole('button',{name:'Delete'}))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Delete'}))
  await waitFor(() => expect(cmsApi.listBulletins).toHaveBeenLastCalledWith(expect.objectContaining({page:1,query:'meeting'})))
  expect(cmsApi.deleteBulletin).toHaveBeenCalledWith('draft',8)
  expect(router.state.location.search).toBe('?q=meeting')
  expect(screen.queryByText('Create the first weekly bulletin issue.')).not.toBeInTheDocument()
})

it('shows one load error without redirecting the operator to creation', async () => {
  cmsApi.listBulletins.mockRejectedValueOnce(new Error('offline'))
  mount()
  await screen.findByRole('alert')
  expect(screen.queryByText('Create the first weekly bulletin issue.')).not.toBeInTheDocument()
})

it('fills the gap from the next page without replaying deletion when readback fails', async () => {
  const row = {id:'old',issueNumber:12,issueDate:'2026-08-09',status:'draft',version:2,versions:[],updatedAt:'2026-08-10T00:00:00Z'}
  cmsApi.listBulletins.mockResolvedValueOnce({data:[row],meta:{total:21}})
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({data:[{...row,id:'from-next-page',issueNumber:13}],meta:{total:20}})
  mount('/content/bulletins?q=meeting&sort=title&status=draft')
  await userEvent.click(await screen.findByRole('button',{name:'Delete'}))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Delete'}))
  const error = await screen.findByRole('alert')
  expect(screen.queryByRole('button',{name:'Delete'})).toBeNull()
  await userEvent.click(within(error).getByRole('button'))
  await screen.findByRole('button',{name:'Delete'})
  expect(cmsApi.listBulletins).toHaveBeenLastCalledWith(expect.objectContaining({page:1,query:'meeting',sort:'title',status:'draft'}))
  expect(cmsApi.deleteBulletin).toHaveBeenCalledOnce()
})
