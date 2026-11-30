import type {RecordingAnalyticsReport} from '@hallelujahhomechurch/hhc-web-client'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {createMemoryRouter, RouterProvider} from 'react-router-dom'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {CmsApiError} from '../../lib/cms-api'
import {listMockRecordingAnalytics} from '../../lib/mock-recording-analytics'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {RecordingAnalyticsPage} from './RecordingAnalyticsPage'
import {analyticsHref, defaultAnalyticsDates} from './recording-analytics-query'

vi.mock('../../auth/auth-context', () => ({useAuth: vi.fn()}))
const list = vi.fn(listMockRecordingAnalytics)
const dates = defaultAnalyticsDates()

beforeEach(() => {
  document.cookie = getAdminLocaleCookie('en')
  list.mockReset().mockImplementation(listMockRecordingAnalytics)
  vi.mocked(useAuth).mockReturnValue({
    cmsApi: {listAdminRecordingAnalytics: list},
    profile: {id: 'staff-reader', permissions: ['cms:recordings:read']},
  } as unknown as ReturnType<typeof useAuth>)
})

function view(initial = analyticsHref({origin: 'all', ...dates, limit: 2})) {
  const router = createMemoryRouter([{path: '/content/recordings/analytics', element: <RecordingAnalyticsPage />}], {initialEntries: [initial]})
  render(<LocaleProvider><RouterProvider router={router} /></LocaleProvider>)
  return router
}

describe('recording analytics', () => {
  it('uses totalViews and preserves the summary across pages while distinguishing measured zeros', async () => {
    const router = view()
    const firstTable = await screen.findByRole('table')
    const firstRows = within(firstTable).getAllByRole('row').slice(1)
    expect(firstRows).toHaveLength(2)
    expect(within(firstRows[0]).getAllByRole('cell').map(cell => cell.textContent).slice(2))
      .toEqual(['Not applicable', '0', '0', '0', 'Not observed'])
    expect(within(firstRows[1]).getAllByRole('cell').map(cell => cell.textContent).slice(2, 5))
      .toEqual(['1', '1', '1'])
    const firstSummary = screen.getAllByRole('definition').map(value => value.textContent)
    expect(firstSummary.slice(0, 3)).toEqual(['4', '3', '2'])
    fireEvent.click(screen.getByRole('button', {name: 'Next page'}))
    const expired = await screen.findByRole('link', {name: /Expired replay/})
    expect(router.state.location.search).toContain('cursor=')
    expect(screen.getByRole('heading', {name: 'Media analytics'})).toHaveFocus()
    expect(expired).toHaveAttribute('href', expect.stringContaining('analytics='))
    expect(screen.getByText(/No measurement yet/)).toBeInTheDocument()
    expect(screen.getAllByRole('definition').map(value => value.textContent)).toEqual(firstSummary)
  })

  it('keeps only the same-filter result after a refresh error and clears it on denial', async () => {
    view()
    await screen.findByRole('table')
    list.mockRejectedValueOnce(new CmsApiError(503, 'recording_analytics_unavailable', 'Unavailable'))
    fireEvent.click(screen.getByRole('button', {name: 'Refresh report'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable')
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Showing the last successful result for these filters.')).toBeInTheDocument()
    expect(screen.getByText('Queried at')).toBeInTheDocument()
    list.mockRejectedValueOnce(new CmsApiError(403, 'forbidden', 'Forbidden'))
    fireEvent.click(screen.getByRole('button', {name: 'Retry'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('do not have permission')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('separates an empty selection from a recording whose measurement has not begun', async () => {
    const selection = await listMockRecordingAnalytics({origin: 'all', ...dates})
    const unmeasured = selection.items.find(item => item.metricStatus === 'not_started')!
    list.mockResolvedValueOnce({
      ...selection, items: [unmeasured], summary: {recordingCount: 1, measuredRecordingCount: 0, totalViews: null, watchSeconds: null},
    }).mockResolvedValueOnce({
      ...selection, items: [], summary: {recordingCount: 0, measuredRecordingCount: 0, totalViews: null, watchSeconds: null},
    })
    view()
    expect(await screen.findByText(/No measurement yet/)).toBeInTheDocument()
    expect(screen.getAllByRole('definition').map(value => value.textContent)).toEqual(['1', '0', '—', '—'])
    fireEvent.click(screen.getByRole('button', {name: 'Refresh report'}))
    expect(await screen.findByText('No recordings match these filters.')).toBeInTheDocument()
    expect(screen.getAllByRole('definition').map(value => value.textContent)).toEqual(['0', '0', '—', '—'])
  })

  it('aborts a superseded response and handles a missing CMS route without showing old data', async () => {
    const router = view()
    await screen.findByRole('table')
    let resolve!: (report: RecordingAnalyticsReport) => void
    list.mockImplementationOnce(() => new Promise(complete => {resolve = complete}))
    fireEvent.click(screen.getByRole('button', {name: 'Refresh report'}))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    const previousSignal = list.mock.calls[1][1]
    list.mockRejectedValueOnce(new CmsApiError(404, 'not_found', 'Missing route'))
    await act(() => router.navigate(analyticsHref({origin: 'live', date: 'unknown'})))
    expect(previousSignal?.aborted).toBe(true)
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await act(async () => resolve(await listMockRecordingAnalytics({origin: 'all', ...dates})))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'Retry'}))
    expect(await screen.findByRole('link', {name: /Historical broadcast/})).toBeInTheDocument()
    expect(screen.queryByRole('link', {name: /Sunday replay/})).not.toBeInTheDocument()
  })
})
