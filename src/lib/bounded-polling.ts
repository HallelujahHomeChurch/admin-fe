type PollingPage = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
type PollDecision = boolean | number

export function startBoundedPolling(options: {
  poll: (signal: AbortSignal) => Promise<PollDecision>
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
  const schedule = (recommendedDelay?: number) => {
    if (stopped || page.visibilityState === 'hidden') return
    const delay = recommendedDelay === undefined
      ? delays[Math.min(delayIndex++, delays.length - 1)]!
      : Math.min(10_000, Math.max(1_000, recommendedDelay))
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
    let decision: PollDecision = true
    try {
      decision = await options.poll(controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) options.onError?.(error)
    } finally {
      running = false
    }
    if (!decision) stop()
    else schedule(typeof decision === 'number' ? decision : undefined)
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
