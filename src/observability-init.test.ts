import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); vi.doUnmock('@sentry/react') })

it('keeps caught-error handling safe when the SDK cannot load', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.test/1')
  vi.doMock('@sentry/react', () => { throw new Error('SDK unavailable') })
  const { reportReactError, initObservability } = await import('./observability')
  expect(() => reportReactError(new Error('render failed'), { componentStack: '\n    at Broken' })).not.toThrow()
  await expect(initObservability()).resolves.toBeUndefined()
})

it('omits tracing headers on anonymous cross-origin share previews while retaining private API tracing', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.test/1')
  const init = vi.fn()
  vi.doMock('@sentry/react', () => ({init, addBreadcrumb: vi.fn(), browserTracingIntegration: vi.fn()}))
  const {initObservability} = await import('./observability')
  await initObservability()
  const targets = init.mock.calls[0][0].tracePropagationTargets as RegExp[]
  const traced = (url: string) => targets.some(target => target.test(url))
  for (const path of ['video-previews/Ab_012-xyzQ', 'video-previews/Ab_012-xyzQ/cover', 'recording-previews/recording/cover']) {
    expect(traced(`https://www.alive.org.tw/api/${path}`)).toBe(false)
  }
  for (const url of ['/api/member/videos/id/watch', 'https://www.alive.org.tw/api/member/videos/id/watch', 'https://admin.alive.org.tw/api/admin/recordings', 'https://account.alive.org.tw/api/account/v1/me']) expect(traced(url)).toBe(true)
})
