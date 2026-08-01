type PollingPage = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

export function startBoundedPolling(options: {
  poll: (signal: AbortSignal) => Promise<boolean>
  onError?: (error: unknown) => void
  onTimeout?: () => void
  timeoutMs?: number
  page?: PollingPage
}) {
  const page = options.page ?? document
  const controller = new AbortController()
  const delays = [2_000, 5_000, 10_000]
  const startedAt = Date.now()
  const timeoutMs = options.timeoutMs ?? 15 * 60_000
  let delayIndex = 0
  let running = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    if (stopped) return
    stopped = true
    controller.abort()
    if (timer) clearTimeout(timer)
    if (deadlineTimer) clearTimeout(deadlineTimer)
    page.removeEventListener('visibilitychange', onVisibilityChange)
  }
  const schedule = () => {
    if (stopped || page.visibilityState === 'hidden') return
    const delay = delays[Math.min(delayIndex++, delays.length - 1)]!
    timer = setTimeout(() => {
      timer = undefined
      void run()
    }, delay)
  }
  const run = async () => {
    if (stopped || running || page.visibilityState === 'hidden') return
    if (Date.now() - startedAt >= timeoutMs) {
      options.onTimeout?.()
      stop()
      return
    }
    running = true
    let active = true
    try {
      active = await options.poll(controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) options.onError?.(error)
    } finally {
      running = false
    }
    if (!active) stop()
    else schedule()
  }
  function onVisibilityChange() {
    if (page.visibilityState === 'hidden') {
      if (timer) clearTimeout(timer)
      timer = undefined
    } else {
      void run()
    }
  }

  page.addEventListener('visibilitychange', onVisibilityChange)
  deadlineTimer = setTimeout(() => {
    options.onTimeout?.()
    stop()
  }, timeoutMs)
  void run()
  return stop
}
