import { ToastProvider } from '@hallelujahhomechurch/ui'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { LocaleProvider } from '../preferences/locale-context'
import { CmsPage } from './CmsPage'

const cmsApi = vi.hoisted(() => ({ listBulletins: vi.fn(), createBulletin: vi.fn(), getBulletinTemplateSettings: vi.fn(), saveBulletinTemplateSettings: vi.fn() }))
vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ cmsApi, profile: { permissions: ['cms:bulletins:write'] } }) }))

function mount() {
  const router = createMemoryRouter([
    { path: '/content/bulletins', element: <CmsPage /> },
    { path: '/content/bulletins/:id', element: <h1>Saved issue</h1> },
    { path: '/elsewhere', element: <h1>Other page</h1> },
  ], { initialEntries: ['/elsewhere', '/content/bulletins'], initialIndex: 1 })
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

it('cannot discard a pending settings save through browser Back',async()=>{
  let finish!:(value:unknown)=>void
  cmsApi.saveBulletinTemplateSettings.mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
  const router=mount()
  await userEvent.click(screen.getByRole('button',{name:'Shared cover settings'}))
  const input=await screen.findByRole('textbox',{name:'Vision and mission'})
  await waitFor(()=>expect(input).toHaveValue('Mission'))
  await userEvent.type(input,' changed')
  await userEvent.click(screen.getByRole('button',{name:'Save settings'}))
  await act(async()=>{void router.navigate(-1)})
  if(screen.queryByRole('button',{name:'Discard changes'})) await userEvent.click(screen.getByRole('button',{name:'Discard changes'}))
  expect(router.state.location.pathname).toBe('/content/bulletins')
  expect(screen.getByRole('dialog',{name:'Shared cover settings'})).toBeInTheDocument()
  expect(cmsApi.saveBulletinTemplateSettings).toHaveBeenCalledTimes(1)
  expect(cmsApi.saveBulletinTemplateSettings.mock.calls[0]![2].aborted).toBe(false)
  await act(async()=>finish({version:8,visionMission:'Mission changed',visionFellowship:'Fellowship',visionCommitment:'Commitment'}))
  await act(async()=>{void router.navigate(-1)})
  expect(await screen.findByRole('heading',{name:'Other page'})).toBeInTheDocument()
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
