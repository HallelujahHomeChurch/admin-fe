import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { LocaleProvider, useLocale } from '../preferences/locale-context'
import { CampaignScheduleEditorPage, CampaignSchedulesPage } from './CampaignSchedulePages'

function LocaleSwitch() { const { setLocale } = useLocale(); return <button onClick={() => setLocale('zh-Hant')}>Change UI language</button> }

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

function renderEditor() {
  const router = createMemoryRouter([
    { path: '/campaign-schedules/new', element: <LocaleProvider><ToastProvider dismissLabel="Close"><CampaignScheduleEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/campaign-schedules', element: <h1>Schedule list</h1> },
  ], { initialEntries: ['/campaign-schedules/new'] })
  render(<RouterProvider router={router} />)
  return router
}

function renderList() {
  render(<RouterProvider router={createMemoryRouter([
    { path: '/campaign-schedules', element: <LocaleProvider><ToastProvider dismissLabel="Close"><CampaignSchedulesPage /></ToastProvider></LocaleProvider> },
  ], { initialEntries: ['/campaign-schedules'] })} />)
}

describe('campaign schedule discard navigation', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: {},
      profile: { permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'] },
    } as never)
  })

  it('preserves an edited schedule when the UI language changes', async () => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    const item = { id: 'schedule-1', version: 1, name: 'Weekly', scheduleType: 'cron', runAt: null, channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], cronExpression: '0 9 * * 2', timezone: 'Asia/Taipei', enabled: false, nextRunAt: null, lastRunAt: null, translations: { 'zh-Hant': { subject: 'Weekly subject', body: 'Body' } }, createdBy: 'user-1', createdAt: '', updatedAt: '' }
    const getCampaignSchedule = vi.fn().mockResolvedValue(item)
    vi.mocked(useAuth).mockReturnValue({ cmsApi: { getCampaignSchedule }, profile: { permissions: ['campaigns:read', 'campaigns:write'] } } as never)
    render(<RouterProvider router={createMemoryRouter([{ path: '/campaign-schedules/:scheduleId', element: <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close"><CampaignScheduleEditorPage /></ToastProvider></LocaleProvider> }], { initialEntries: ['/campaign-schedules/schedule-1'] })} />)
    await userEvent.type(await screen.findByDisplayValue('Weekly'), ' draft')
    await userEvent.click(screen.getByRole('button', { name: 'Change UI language' }))
    expect(await screen.findByDisplayValue('Weekly draft')).toBeInTheDocument()
    await waitFor(() => expect(getCampaignSchedule).toHaveBeenCalledTimes(1))
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  })

  it('leaves a dirty new schedule after one discard confirmation', async () => {
    const router = renderEditor()
    await userEvent.type(screen.getByLabelText(/^Notification name/), 'Draft schedule')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(await screen.findByRole('heading', { name: 'Schedule list' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaign-schedules')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('keeps the dirty schedule when discard is cancelled', async () => {
    const router = renderEditor()
    const name = screen.getByLabelText(/^Notification name/)
    await userEvent.type(name, 'Draft schedule')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))

    expect(router.state.location.pathname).toBe('/campaign-schedules/new')
    expect(name).toHaveValue('Draft schedule')
  })

  it('shows a disabled AI action and save-first hint on a new schedule', () => {
    renderEditor()
    expect(screen.getByRole('button', { name: 'Translate all' })).toBeDisabled()
    expect(screen.getByText('Save the Traditional Chinese content before generating AI translations.')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Basic settings', 'Schedule settings', 'Content'])
    expect(document.querySelector('.campaign-editor-layout')).toBeInTheDocument()
    expect(document.querySelectorAll('.campaign-editor-sidebar > .campaign-editor-card')).toHaveLength(2)
    expect(document.querySelector('.campaign-editor-content.campaign-editor-card')).toBeInTheDocument()
    expect(document.querySelector('form.content-editor')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Timezone/ })).toHaveTextContent('Taipei')
    expect(document.querySelector('input[type="datetime-local"]')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send time/ })).toBeInTheDocument()
  })
})

describe('campaign schedule list actions', () => {
  it('uses an icon-only delete action', async () => {
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: { listCampaignSchedules: vi.fn().mockResolvedValue([{ id: 'schedule-1', version: 1, name: 'Weekly', scheduleType: 'cron', runAt: null, channel: 'email', audienceType: 'newsletter', roleId: '', userIds: [], cronExpression: '0 9 * * 2', timezone: 'Asia/Taipei', enabled: true, nextRunAt: null, lastRunAt: null, translations: { 'zh-Hant': { subject: 'Weekly subject', body: 'Body' } }, createdBy: 'user-1', createdAt: '', updatedAt: '' }]) },
      profile: { permissions: ['campaigns:read', 'campaigns:write'] },
    } as never)
    renderList()
    const deleteAction = await screen.findByRole('button', { name: 'Delete' })
    expect(deleteAction).toHaveTextContent('')
    expect(deleteAction).toHaveClass('table-icon-action', 'table-icon-action--danger')
  })
})
