import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { LocaleProvider } from '../preferences/locale-context'
import { CampaignEditorPage } from './CampaignPages'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

function renderEditor() {
  const router = createMemoryRouter([
    { path: '/campaigns/new', element: <LocaleProvider><ToastProvider dismissLabel="Close"><CampaignEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/campaigns', element: <h1>Newsletter list</h1> },
  ], { initialEntries: ['/campaigns/new'] })
  render(<RouterProvider router={router} />)
  return router
}

describe('campaign discard navigation', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: {},
      profile: { permissions: ['cms:read', 'cms:write'] },
    } as never)
  })

  it('leaves a dirty new campaign after one discard confirmation', async () => {
    const router = renderEditor()
    await userEvent.type(screen.getByLabelText(/^Internal name/), 'Draft newsletter')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(await screen.findByRole('heading', { name: 'Newsletter list' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaigns')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('keeps the dirty campaign when discard is cancelled', async () => {
    const router = renderEditor()
    const name = screen.getByLabelText(/^Internal name/)
    await userEvent.type(name, 'Draft newsletter')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))

    expect(router.state.location.pathname).toBe('/campaigns/new')
    expect(name).toHaveValue('Draft newsletter')
  })
})
