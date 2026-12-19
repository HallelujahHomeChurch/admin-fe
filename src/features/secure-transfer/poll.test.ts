import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { usePoll } from './poll'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('backs off on disconnect, pauses in background and refreshes on foreground', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const read = vi.fn().mockResolvedValueOnce(4).mockRejectedValueOnce(Error()).mockResolvedValue(1)
  const view = renderHook(() => usePoll(read,3000))
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(view.result.current.data).toBe(4)
  await act(() => vi.advanceTimersByTimeAsync(3000))
  expect(view.result.current.failed).toBe(true)
  expect(view.result.current.last).toBeDefined()
  expect(view.result.current.data).toBeUndefined()
  await act(() => vi.advanceTimersByTimeAsync(5999))
  expect(read).toHaveBeenCalledTimes(2)
  hidden.mockReturnValue(true)
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  await act(() => vi.advanceTimersByTimeAsync(60000))
  expect(read).toHaveBeenCalledTimes(2)
  hidden.mockReturnValue(false)
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(view.result.current.data).toBe(1)
  view.unmount()
})

it('discards stale sidebar results after switching accounts', async () => {
  let resolve!: (value:number) => void
  const first = () => new Promise<number>(done => { resolve = done })
  const second = async () => 3
  const view = renderHook(read => usePoll(read,30000), {initialProps:first})
  view.rerender(second)
  await act(async () => { resolve(8) })
  expect(view.result.current.data).toBe(3)
  view.unmount()
})
