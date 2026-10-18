import { afterEach, describe, expect, it, vi } from 'vitest'

import { startBoundedPolling } from './bounded-polling'

class FakePage extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible'
}

describe('bounded polling', () => {
  afterEach(() => vi.useRealTimers())

  it('uses 2s, 5s, and 10s delays and stops on a terminal result', async () => {
    vi.useFakeTimers()
    const poll = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const stop = startBoundedPolling({ poll, page: new FakePage() })

    await vi.advanceTimersByTimeAsync(0)
    expect(poll).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(poll).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(poll).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(poll).toHaveBeenCalledTimes(3)
    stop()
  })

  it('pauses while hidden and resumes immediately', async () => {
    vi.useFakeTimers()
    const page = new FakePage()
    const poll = vi.fn().mockResolvedValue(true)
    const stop = startBoundedPolling({ poll, page })
    await vi.advanceTimersByTimeAsync(0)

    page.visibilityState = 'hidden'
    page.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(poll).toHaveBeenCalledTimes(1)

    page.visibilityState = 'visible'
    page.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(poll).toHaveBeenCalledTimes(2)
    stop()
  })

  it('uses and clamps a server-recommended delay', async () => {
    vi.useFakeTimers()
    const poll = vi.fn().mockResolvedValueOnce(10).mockResolvedValueOnce(2_500).mockResolvedValueOnce(60_000).mockResolvedValueOnce(false)
    startBoundedPolling({ poll, page: new FakePage() })

    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(999)
    expect(poll).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(poll).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(2_500)
    expect(poll).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(poll).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(poll).toHaveBeenCalledTimes(4)
  })

  it('stops at the workflow timeout', async () => {
    vi.useFakeTimers()
    const poll = vi.fn().mockResolvedValue(true)
    const onTimeout = vi.fn()
    startBoundedPolling({ poll, onTimeout, timeoutMs: 6_000, page: new FakePage() })

    await vi.advanceTimersByTimeAsync(7_000)
    expect(poll).toHaveBeenCalledTimes(2)
    expect(onTimeout).toHaveBeenCalledOnce()
  })

  it('aborts a status request that never settles at the workflow timeout', async () => {
    vi.useFakeTimers()
    const onTimeout = vi.fn()
    let signal: AbortSignal | undefined
    startBoundedPolling({
      poll: (nextSignal) => {
        signal = nextSignal
        return new Promise(() => undefined)
      },
      onTimeout,
      timeoutMs: 6_000,
      page: new FakePage(),
    })

    await vi.advanceTimersByTimeAsync(6_000)
    expect(onTimeout).toHaveBeenCalledOnce()
    expect(signal?.aborted).toBe(true)
  })
})
