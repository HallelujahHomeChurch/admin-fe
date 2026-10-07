import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { ServicePrincipalDetailPage, ServicePrincipalsPage } from './ServicePrincipalsPage'
import { ApiError } from '../lib/api'

const api = { listServicePrincipals: vi.fn(), getServicePrincipal: vi.fn(), createServicePrincipal: vi.fn(), updateServicePrincipal: vi.fn(), listServiceCredentials: vi.fn(), createServiceCredential: vi.fn(), revokeServiceCredential: vi.fn() }
const profile = { permissions: ['*'] }
vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ api, profile }) }))
vi.mock('../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: {discardChangesTitle:'Discard unsaved changes?',unsavedChangesDescription:'Your changes have not been saved.',discardChanges:'Discard changes',keepEditing:'Keep editing'} }) }))
const principal = { id: 'principal-1', name: 'Church uploader', active: true, client_id: 'sp_example', permissions: ['cms:recordings:read'], created_by: 'admin', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', oauth_client_id: 'client-1' }
const credential = { id: 'credential-1', created_by: 'admin', created_at: '2026-10-01T00:00:00Z', expires_at: '2099-01-01T00:00:00Z' }
beforeEach(() => {
  vi.resetAllMocks(); profile.permissions = ['*']
  api.listServicePrincipals.mockResolvedValue({ principals: [principal], page: 1, per_page: 20, has_more: false })
  api.getServicePrincipal.mockResolvedValue(principal)
  api.createServicePrincipal.mockResolvedValue(principal)
  api.listServiceCredentials.mockResolvedValue({ credentials: [], page: 1, per_page: 20, has_more: false })
  api.createServiceCredential.mockResolvedValue({ credential, client_secret: 'one-time-secret' })
})
const mount = (path = '/service-principals') => render(<RouterProvider router={createMemoryRouter([{path:"/service-principals",element:<ServicePrincipalsPage/>},{path:"/service-principals/:principalId",element:<ServicePrincipalDetailPage/>}],{initialEntries:[path]})}/>)

it('creates a principal with only the selected recording permissions', async () => {
  mount(); await screen.findByText('Church uploader')
  await userEvent.click(screen.getByRole('button', { name: 'Create service account' }))
  await userEvent.type(screen.getByLabelText('Name'), 'Windows uploader')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Read recordings' }))
  await userEvent.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(api.createServicePrincipal).toHaveBeenCalledWith({ name: 'Windows uploader', permissions: ['cms:recordings:read'] }))
  expect(await screen.findByText('sp_example')).toBeInTheDocument()
})

it('keeps read-only administrators out of mutations and pages using server has_more', async () => {
  profile.permissions = ['iam:service-principals:read']
  api.listServicePrincipals.mockResolvedValue({ principals: [principal], page: 1, per_page: 20, has_more: true })
  mount(); await screen.findByText('Church uploader')
  expect(screen.queryByRole('button', { name: 'Create service account' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(api.listServicePrincipals).toHaveBeenLastCalledWith(2, expect.any(AbortSignal)))
})

it('displays a newly issued secret once and clears it when dismissed', async () => {
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  await userEvent.click(screen.getByRole('button', { name: 'Issue credential' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirm issue' }))
  expect(await screen.findByDisplayValue('one-time-secret')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'I have saved the secret' }))
  expect(screen.queryByDisplayValue('one-time-secret')).not.toBeInTheDocument()
  expect(api.createServiceCredential).toHaveBeenCalledTimes(1)
})

it('does not automatically reissue after an ambiguous credential failure', async () => {
  api.createServiceCredential.mockRejectedValue(new TypeError('lost response'))
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  await userEvent.click(screen.getByRole('button', { name: 'Issue credential' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirm issue' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Check the credential list')
  expect(screen.getByRole('button', { name: 'Issue credential' })).toBeDisabled()
  expect(api.createServiceCredential).toHaveBeenCalledTimes(1)
})

it('separates write from credential permissions', async () => {
  profile.permissions = ['iam:service-principals:read', 'iam:service-principals:write', 'cms:recordings:read']
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Issue credential' })).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Publish recordings' })).toBeDisabled()
})

it('allows a deliberate retry after a definitive credential rejection, not an automatic retry', async () => {
  api.createServiceCredential.mockRejectedValue(new ApiError(409, 'credential limit'))
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  await userEvent.click(screen.getByRole('button', { name: 'Issue credential' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirm issue' }))
  expect(await screen.findByRole('alert')).not.toHaveTextContent('Check the credential list')
  expect(screen.getByRole('button', { name: 'Issue credential' })).toBeEnabled()
  expect(api.createServiceCredential).toHaveBeenCalledTimes(1)
})

it('confirms metadata and grants before saving', async () => {
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  await userEvent.clear(screen.getByLabelText('Name'))
  await userEvent.type(screen.getByLabelText('Name'), 'New uploader')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Active' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Publish recordings' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(api.updateServicePrincipal).not.toHaveBeenCalled()
  await userEvent.click(screen.getAllByRole('button', { name: 'Save changes' }).at(-1)!)
  await waitFor(() => expect(api.updateServicePrincipal).toHaveBeenCalledWith('principal-1', { name: 'New uploader', active: false, permissions: ['cms:recordings:read', 'cms:recordings:publish'] }))
})

it('lets credential operators revoke only after confirmation without granting metadata access', async () => {
  profile.permissions = ['iam:service-principals:read', 'iam:service-principals:credentials']
  api.listServiceCredentials.mockResolvedValue({ credentials: [credential], page: 1, per_page: 20, has_more: false })
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  expect(screen.getByLabelText('Name')).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Revoke' }))
  expect(api.revokeServiceCredential).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Confirm revocation' }))
  await waitFor(() => expect(api.revokeServiceCredential).toHaveBeenCalledWith('principal-1', 'credential-1'))
})

it('allows removing an existing grant the manager cannot issue', async () => {
  profile.permissions = ['iam:service-principals:read', 'iam:service-principals:write']
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  expect(screen.getByRole('checkbox', { name: 'Read recordings' })).toBeEnabled()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Read recordings' }))
  expect(screen.getByRole('checkbox', { name: 'Read recordings' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await userEvent.click(screen.getAllByRole('button', { name: 'Save changes' }).at(-1)!)
  await waitFor(() => expect(api.updateServicePrincipal).toHaveBeenCalledWith('principal-1', { name: principal.name, active: true, permissions: [] }))
})

it('reconciles principal metadata after an uncertain save', async () => {
  api.updateServicePrincipal.mockRejectedValue(new TypeError('response lost'))
  mount('/service-principals/principal-1'); await screen.findByText('sp_example')
  await userEvent.type(screen.getByLabelText('Name'), ' changed')
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await userEvent.click(screen.getAllByRole('button', { name: 'Save changes' }).at(-1)!)
  await screen.findByRole('alert')
  api.getServicePrincipal.mockResolvedValue({ ...principal, name: 'Server value' })
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  await userEvent.click(await screen.findByRole('button',{name:'Discard changes'}))
  expect(await screen.findByDisplayValue('Server value')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('warns on unsaved principal Back and preserves cancelled edits',async()=>{
 mount('/service-principals/principal-1');await screen.findByText('sp_example');await userEvent.type(screen.getByLabelText('Name'),' changed');await userEvent.click(screen.getByRole('link',{name:'Back'}))
 expect(await screen.findByRole('alertdialog',{name:'Discard unsaved changes?'})).toBeInTheDocument();await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));expect(screen.getByLabelText('Name')).toHaveValue('Church uploader changed')
})
it('protects unfinished principal creation when closing its dialog',async()=>{
 mount();await screen.findByText('Church uploader');await userEvent.click(screen.getByRole('button',{name:'Create service account'}));await userEvent.type(screen.getByLabelText('Name'),'Draft uploader');await userEvent.click(screen.getAllByRole('button',{name:'Cancel'}).at(-1)!);expect(await screen.findByRole('alertdialog',{name:'Discard unsaved changes?'})).toBeInTheDocument();await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));expect(screen.getByLabelText('Name')).toHaveValue('Draft uploader')
})

it('clears an explicitly discarded principal creation draft',async()=>{
 mount();await screen.findByText('Church uploader');await userEvent.click(screen.getByRole('button',{name:'Create service account'}));await userEvent.type(screen.getByLabelText('Name'),'Discard me');await userEvent.click(screen.getAllByRole('button',{name:'Cancel'}).at(-1)!);await userEvent.click(await screen.findByRole('button',{name:'Discard changes'}));await userEvent.click(screen.getByRole('button',{name:'Create service account'}));expect(screen.getByLabelText('Name')).toHaveValue('')
})
