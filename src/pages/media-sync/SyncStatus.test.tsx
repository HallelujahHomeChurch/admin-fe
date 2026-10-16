import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SyncStatus } from './SyncStatus'
import type { MediaSyncApi, MediaSyncStatusPage } from '../../lib/media-sync-api'
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ messages: new Proxy({}, { get: (_, key) => String(key) }) }) }))
const page: MediaSyncStatusPage = {
  from: '2026-10-15T00:00:00.000Z', until: '2026-10-16T00:00:00.000Z',
  counts: { received: 0, processing: 0, awaiting_scan: 10, published: 40, failed: 10, cancelled: 0, tombstoned: 0 },
  totalReceived: 60, lastPublishedAt: null, items: [], hasMore: true, cursor: 'next',
}
afterEach(() => vi.useRealTimers())
it('shows unique receipt counts and uses the exact window for pagination', async () => {
  const collectionStatus = vi.fn().mockResolvedValue(page)
  const api = { collectionStatus } as unknown as MediaSyncApi
  const view = render(<SyncStatus collectionId="one" api={api} />)
  expect(await screen.findByText('syncReceived: 60')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'syncMore' }))
  await waitFor(() => expect(collectionStatus).toHaveBeenLastCalledWith('one', expect.objectContaining({ from: page.from, until: page.until, cursor: 'next' })))
  const signal = collectionStatus.mock.calls[1][1].signal as AbortSignal
  view.unmount()
  expect(signal.aborted).toBe(true)
})
it('backs off polling and clears stale data when authorization becomes unavailable', async () => {
  vi.useFakeTimers()
  const collectionStatus = vi.fn().mockResolvedValueOnce({ ...page, hasMore: false }).mockRejectedValue(new Error('forbidden'))
  const view = render(<SyncStatus collectionId="one" api={{ collectionStatus } as unknown as MediaSyncApi} />)
  await act(async () => { await Promise.resolve() })
  expect(screen.getByText('syncReceived: 60')).toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(collectionStatus).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('syncReceived: 60')).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('syncError')
  await act(async () => { await vi.advanceTimersByTimeAsync(9999) })
  expect(collectionStatus).toHaveBeenCalledTimes(2)
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  expect(collectionStatus).toHaveBeenCalledTimes(3)
  view.unmount()
  await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
  expect(collectionStatus).toHaveBeenCalledTimes(3)
})
