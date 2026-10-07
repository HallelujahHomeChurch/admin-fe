import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitCreatePage } from './OrgUnitCreatePage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } }) }))
const operationsApi = { listChurchUnits: vi.fn(), createChurchUnitBatch: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }, { id: 'family', kind: 'family', name: 'Family', parentId: 'church', status: 'active' }])
  operationsApi.createChurchUnitBatch.mockResolvedValue([])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, operationsApi, profile: { permissions: ['*'] } } as never)
})
it('fixes the parent and child kind in contextual creation', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <OrgUnitCreatePage /> }], { initialEntries: ['/memberships/organization-units/new?parentId=family'] })} />)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }), 'New group')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.createChurchUnitBatch).toHaveBeenCalledWith({ items: [{ name: 'New group', kind: 'small_group', parentId: 'family' }] }, expect.any(String)))
})

it('submits an optional unit contact email with aligned creation fields', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <OrgUnitCreatePage /> }], { initialEntries: ['/memberships/organization-units/new?parentId=family'] })} />)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }), 'New group')
  await userEvent.type(screen.getByRole('textbox', { name: 'Email' }), 'group@example.org')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.createChurchUnitBatch).toHaveBeenCalledWith({ items: [{ name: 'New group', email: 'group@example.org', kind: 'small_group', parentId: 'family' }] }, expect.any(String)))
  expect(screen.getByRole('textbox', { name: 'Name' }).closest('.organization-create-row')).toHaveClass('organization-create-row')
})

it('creates multiple small groups under the fixed family', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <OrgUnitCreatePage /> }], { initialEntries: ['/memberships/organization-units/new?parentId=family'] })} />)
  await userEvent.type((await screen.findAllByRole('textbox', { name: 'Name' }))[0], 'Group one')
  await userEvent.click(screen.getByRole('button', { name: 'Add row' }))
  await userEvent.type(screen.getAllByRole('textbox', { name: 'Name' })[1], 'Group two')
  expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(2)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(operationsApi.createChurchUnitBatch).toHaveBeenCalledWith({ items: [
    { name: 'Group one', kind: 'small_group', parentId: 'family' },
    { name: 'Group two', kind: 'small_group', parentId: 'family' },
  ] }, expect.any(String)))
})

it('creates different allowed unit kinds under the fixed church', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <OrgUnitCreatePage /> }], { initialEntries: ['/memberships/organization-units/new?parentId=church'] })} />)
  await userEvent.type((await screen.findAllByRole('textbox', { name: 'Name' }))[0], 'New family')
  await userEvent.click(screen.getByRole('button', { name: 'Add row' }))
  await userEvent.type(screen.getAllByRole('textbox', { name: 'Name' })[1], 'Worship')
  await userEvent.click(screen.getAllByRole('button', { name: /Kind/ })[1])
  await userEvent.click(await screen.findByRole('option', { name: 'Fellowship' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(operationsApi.createChurchUnitBatch).toHaveBeenCalledWith({ items: [
    { name: 'New family', kind: 'family', parentId: 'church' },
    { name: 'Worship', kind: 'fellowship', parentId: 'church' },
  ] }, expect.any(String)))
})

it('shows a fixed title and keeps save in the right header action cell', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <OrgUnitCreatePage /> }], { initialEntries: ['/memberships/organization-units/new?parentId=family'] })} />)
  const heading = await screen.findByRole('heading', { name: 'Create units' })
  const header = heading.closest('header')
  expect(heading).toHaveClass('editor-page-title')
  expect(heading).not.toHaveClass('sr-only')
  expect(header?.lastElementChild).toHaveClass('editor-header-actions')
  expect(header?.lastElementChild).toContainElement(screen.getByRole('button', { name: 'Save' }))
})

it('protects an edited unit draft and clears protection after restoring its name', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <OrgUnitCreatePage /> }], { initialEntries: ['/memberships/organization-units/new?parentId=family'] })} />)
  await screen.findByRole('textbox', { name: 'Name' })
  await waitFor(() => expect(screen.getByRole('button', { name: /Kind/ })).toHaveTextContent('Small group'))
  const name = screen.getByRole('textbox', { name: 'Name' })
  await userEvent.type(name, 'Draft')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await userEvent.clear(name)
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})
