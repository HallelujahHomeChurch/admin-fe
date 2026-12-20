import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const actor = vi.hoisted(() => ({ permissions: ['rbac:read', 'rbac:manage'] }))
const api = vi.hoisted(() => ({
  assignPermissionsToRole: vi.fn(), createRole: vi.fn(), listPermissions: vi.fn(), listRoles: vi.fn(), removePermissionsFromRole: vi.fn(),
}))

vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ api, profile: actor }) }))

import { RoleDetailPage } from './RoleDetailPage'
import { AccessPage } from './AccessPage'

const permissions = [
  { id: 'pages-read', code: 'cms:pages:read' },
  { id: 'pages-write', code: 'cms:pages:write' },
  { id: 'pages-publish', code: 'cms:pages:publish' },
  { id: 'news-read', code: 'cms:news:read' },
  { id: 'line-manage', code: 'presenter:line:manage' },
  { id: 'meetings-read', code: 'operations:meetings:read' },
  { id: 'meetings-write', code: 'operations:meetings:write' },
]

describe('RoleDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    actor.permissions = ['rbac:read', 'rbac:manage']
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'custom_editor', description: 'Custom church-wide role', permissions: permissions.slice(0, 2) }])
    api.listPermissions.mockResolvedValue(permissions)
    api.assignPermissionsToRole.mockResolvedValue({})
    api.removePermissionsFromRole.mockResolvedValue(undefined)
  })

  it('renders a business capability table instead of API permission switches', async () => {
    render(<RouterProvider router={createMemoryRouter([{path:"/access/roles/:roleId",element:<RoleDetailPage/>},{path:"/access",element:<h1>Role directory</h1>}],{initialEntries:["/access/roles/role-editor"]})}/>)

    expect(await screen.findByRole('heading', { name: 'Custom Editor' })).toBeInTheDocument()
    expect(screen.getByText(/System roles apply church-wide/)).toBeInTheDocument()
    expect(screen.getByLabelText('Page settings Access level')).toHaveClass('hhc-select__trigger')
    expect(screen.getByLabelText('Page settings Access level')).toHaveTextContent('Edit')
    expect(screen.getByLabelText('Reservations Access level')).toHaveTextContent('None')
    expect(screen.getByLabelText('AI chat and files (Manage includes staff assistant) Access level')).toBeDisabled()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByText('Advanced: effective permission codes (read-only)')).not.toBeInTheDocument()
    expect(document.querySelector('code')).not.toBeInTheDocument()
  })

  it.each(['assign', 'revoke', 'limited', 'custom'])('limits administrator role changes to explicit AI access (%s)', async mode => {
    if (mode !== 'limited') actor.permissions = ['*']
    const wildcard = { id: 'all', code: '*' }
    const chat = { id: 'chat-admin', code: 'ai:webui:admin' }
    api.listPermissions.mockResolvedValue([...permissions, wildcard, chat, { id: 'chat-use', code: 'ai:webui:use' }])
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: mode === 'custom' ? 'other' : 'admin', permissions: mode === 'revoke' ? [wildcard, chat] : [wildcard] }])
    render(<RouterProvider router={createMemoryRouter([{ path: '/access/roles/:roleId', element: <RoleDetailPage /> }], { initialEntries: ['/access/roles/role-editor'] })} />)
    const field = await screen.findByLabelText('AI chat and files (Manage includes staff assistant) Access level')
    expect(screen.getByLabelText('Page settings Access level')).toBeDisabled()
    if (mode === 'limited' || mode === 'custom') {
      expect(field).toBeDisabled()
      return
    }
    expect(field).toBeEnabled()
    expect(screen.getByText(/first save None/)).toBeInTheDocument()
    await userEvent.click(field)
    if (mode === 'revoke') expect(screen.queryByRole('option', { name: 'Use' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('option', { name: mode === 'assign' ? 'Manage' : 'None' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))
    if (mode === 'assign') {
      expect(api.assignPermissionsToRole).toHaveBeenCalledWith('role-editor', ['all', 'chat-admin'])
      expect(api.removePermissionsFromRole).not.toHaveBeenCalled()
    } else {
      expect(api.removePermissionsFromRole).toHaveBeenCalledWith('role-editor', ['chat-admin'])
      expect(api.assignPermissionsToRole).not.toHaveBeenCalled()
    }
  })

  it.each([['Use', 'chat-use'], ['Manage', 'chat-admin']])('saves just the explicit WebUI %s grant', async (label, id) => {
    api.listPermissions.mockResolvedValue([...permissions,
      { id: 'chat-use', code: 'ai:webui:use' },
      { id: 'chat-admin', code: 'ai:webui:admin' },
      { id: 'assistant', code: 'cms:staff-assistant:use' },
    ])
    render(<RouterProvider router={createMemoryRouter([{ path: '/access/roles/:roleId', element: <RoleDetailPage /> }], { initialEntries: ['/access/roles/role-editor'] })} />)
    await userEvent.click(await screen.findByLabelText('AI chat and files (Manage includes staff assistant) Access level'))
    await userEvent.click(await screen.findByRole('option', { name: label }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))
    expect(api.assignPermissionsToRole).toHaveBeenCalledWith('role-editor', [id])
    expect(api.removePermissionsFromRole).not.toHaveBeenCalled()
  })

  it.each(['revoke', 'assign'])('shows actual WebUI permissions after a failed %s during downgrade', async failure => {
    const admin = { id: 'chat-admin', code: 'ai:webui:admin' }
    const role = { id: 'role-editor', name: 'custom_editor', permissions: [admin] }
    api.listPermissions.mockResolvedValue([...permissions, admin, { id: 'chat-use', code: 'ai:webui:use' }])
    api.listRoles.mockResolvedValueOnce([role]).mockResolvedValue([{ ...role, permissions: failure === 'revoke' ? [admin] : [] }])
    if (failure === 'revoke') api.removePermissionsFromRole.mockRejectedValueOnce(new Error('failed'))
    else api.assignPermissionsToRole.mockRejectedValueOnce(new Error('failed'))
    render(<RouterProvider router={createMemoryRouter([{ path: '/access/roles/:roleId', element: <RoleDetailPage /> }], { initialEntries: ['/access/roles/role-editor'] })} />)
    await userEvent.click(await screen.findByLabelText('AI chat and files (Manage includes staff assistant) Access level'))
    await userEvent.click(await screen.findByRole('option', { name: 'Use' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to update role permissions.')
    expect(api.removePermissionsFromRole).toHaveBeenCalledWith('role-editor', ['chat-admin'])
    if (failure === 'revoke') expect(api.assignPermissionsToRole).not.toHaveBeenCalled()
    else expect(api.removePermissionsFromRole).toHaveBeenCalledBefore(api.assignPermissionsToRole)
    expect(await screen.findByLabelText('AI chat and files (Manage includes staff assistant) Access level')).toHaveTextContent(failure === 'revoke' ? 'Manage' : 'None')
  })

  it('does not promote retired assistant grants or expose a third AI capability', async () => {
    const assistant = { id: 'old', code: 'cms:staff-assistant:use' }
    api.listPermissions.mockResolvedValue([...permissions, assistant, { id: 'use', code: 'ai:webui:use' }, { id: 'manage', code: 'ai:webui:admin' }])
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'custom_editor', permissions: [assistant] }])
    render(<RouterProvider router={createMemoryRouter([{ path: '/access/roles/:roleId', element: <RoleDetailPage /> }], { initialEntries: ['/access/roles/role-editor'] })} />)
    expect(await screen.findByLabelText('AI chat and files (Manage includes staff assistant) Access level')).toHaveTextContent('None')
    expect(screen.queryByLabelText('Staff assistant queries and confirmed actions Access level')).not.toBeInTheDocument()
    expect(api.assignPermissionsToRole).not.toHaveBeenCalled()
  })

  it('compiles Publish to the cumulative page permission bundle', async () => {
    render(<RouterProvider router={createMemoryRouter([{path:"/access/roles/:roleId",element:<RoleDetailPage/>},{path:"/access",element:<h1>Role directory</h1>}],{initialEntries:["/access/roles/role-editor"]})}/>)

    const level = await screen.findByLabelText('Page settings Access level')
    await userEvent.click(level)
    await userEvent.click(await screen.findByRole('option', { name: 'Publish' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(api.assignPermissionsToRole).toHaveBeenCalledWith('role-editor', ['pages-publish'])
    expect(api.removePermissionsFromRole).not.toHaveBeenCalled()
  })

  it('presents canonical roles without internal role or permission codes', async () => {
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'meeting_editor', description: 'Edit meeting administration data.', permissions: permissions.slice(-2) }])
    render(<RouterProvider router={createMemoryRouter([{path:"/access/roles/:roleId",element:<RoleDetailPage/>},{path:"/access",element:<h1>Role directory</h1>}],{initialEntries:["/access/roles/role-editor"]})}/>)

    expect(await screen.findByRole('heading', { name: 'Meeting editor' })).toBeInTheDocument()
    expect(screen.getByText('Create and edit meeting information.')).toBeInTheDocument()
    expect(screen.queryByText('meeting_editor')).not.toBeInTheDocument()
    expect(screen.queryByText('operations:meetings:write')).not.toBeInTheDocument()
    expect(document.querySelector('code')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save role changes' }).closest('.editor-page-header')).toBeInTheDocument()
  })

  it('blocks incomplete cumulative permission combinations', async () => {
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'custom_editor', permissions: [permissions[0], permissions[2]] }])
    render(<RouterProvider router={createMemoryRouter([{path:"/access/roles/:roleId",element:<RoleDetailPage/>},{path:"/access",element:<h1>Role directory</h1>}],{initialEntries:["/access/roles/role-editor"]})}/>)

    expect(await screen.findByRole('alert')).toHaveTextContent('incomplete permission combination')
    expect(screen.getByRole('button', { name: 'Save role changes' })).toBeDisabled()
  })

  it('warns before unloading unsaved role changes', async () => {
    render(<RouterProvider router={createMemoryRouter([{path:"/access/roles/:roleId",element:<RoleDetailPage/>},{path:"/access",element:<h1>Role directory</h1>}],{initialEntries:["/access/roles/role-editor"]})}/>)
    await userEvent.click(await screen.findByLabelText('Page settings Access level'))
    await userEvent.click(await screen.findByRole('option', { name: 'Publish' }))

    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('lists a human-readable custom role without exposing its stable code', async () => {
    render(<RouterProvider router={createMemoryRouter([{path:"/access",element:<ToastProvider dismissLabel="Close"><AccessPage /></ToastProvider>}],{initialEntries:["/access"]})}/>)

    expect(await screen.findByRole('button', { name: 'Create role' })).toBeInTheDocument()
    expect(screen.getByText('Custom Editor')).toBeInTheDocument()
    expect(screen.queryByText('custom_editor')).not.toBeInTheDocument()
  })

it('keeps unsaved role changes when Back is cancelled',async()=>{
 render(<RouterProvider router={createMemoryRouter([{path:"/access/roles/:roleId",element:<RoleDetailPage/>},{path:"/access",element:<h1>Role directory</h1>}],{initialEntries:["/access/roles/role-editor"]})}/>)
 await userEvent.click(await screen.findByLabelText('Page settings Access level'));await userEvent.click(await screen.findByRole('option',{name:'Publish'}));await userEvent.click(screen.getByRole('link',{name:'Back'}))
 expect(await screen.findByRole('alertdialog',{name:'Discard unsaved changes?'})).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));expect(screen.getByLabelText('Page settings Access level')).toHaveTextContent('Publish')
 await userEvent.click(screen.getByRole('link',{name:'Back'}));await userEvent.click(screen.getByRole('button',{name:'Discard changes'}));expect(await screen.findByRole('heading',{name:'Role directory'})).toBeInTheDocument()
})

it('confirms discarding an unfinished new role on dialog close',async()=>{
 render(<RouterProvider router={createMemoryRouter([{path:"/access",element:<ToastProvider dismissLabel="Close"><AccessPage /></ToastProvider>}],{initialEntries:["/access"]})}/>);
 await userEvent.click(await screen.findByRole('button',{name:'Create role'}));await userEvent.type(screen.getByLabelText('Role name'),'Draft role');await userEvent.click(screen.getByRole('button',{name:'Cancel'}));
 expect(await screen.findByRole('alertdialog',{name:'Discard unsaved changes?'})).toBeInTheDocument();await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));expect(screen.getByLabelText('Role name')).toHaveValue('Draft role')
})

it('keeps creation failures in the role dialog and separates a successful save from a failed reload', async () => {
  render(<RouterProvider router={createMemoryRouter([{path:"/access",element:<ToastProvider dismissLabel="Close"><AccessPage /></ToastProvider>}],{initialEntries:["/access"]})}/>)
  await screen.findByText('Custom Editor')
  await userEvent.click(screen.getByRole('button', {name:'Create role'}))
  const dialog = await screen.findByRole('dialog')
  const input = within(dialog).getByLabelText('Role name')
  await userEvent.type(input, 'Reviewers')
  api.createRole.mockRejectedValueOnce(new Error('duplicate'))
  await userEvent.click(within(dialog).getByRole('button', {name:'Create'}))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Unable to create role.')
  expect(input).toHaveValue('Reviewers')
  api.createRole.mockResolvedValueOnce({id:'role-reviewers'})
  api.listRoles.mockRejectedValueOnce(new Error('offline'))
  fireEvent.submit(input.closest('form')!)
  fireEvent.submit(input.closest('form')!)
  expect(await screen.findByText('Unable to load access data.')).toBeVisible()
  await userEvent.click(screen.getByRole('button',{name:'Retry'}))
  expect(api.createRole).toHaveBeenCalledTimes(2)
})

it('preserves requested role permissions and shows a failed save',async()=>{
 render(<RouterProvider router={createMemoryRouter([{path:'/access/roles/:roleId',element:<RoleDetailPage/>}],{initialEntries:['/access/roles/role-editor']})}/>);
 await userEvent.click(await screen.findByLabelText('Page settings Access level'));await userEvent.click(await screen.findByRole('option',{name:'Publish'}));api.assignPermissionsToRole.mockRejectedValueOnce(new Error('failed'));
 await userEvent.click(screen.getByRole('button',{name:'Save role changes'}));expect(await screen.findByRole('alert')).toHaveTextContent('Unable to update role permissions.');expect(screen.getByLabelText('Page settings Access level')).toHaveTextContent('Publish')
})

})
