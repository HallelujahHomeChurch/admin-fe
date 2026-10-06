import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); vi.doUnmock('@sentry/react') })

it('keeps caught-error handling safe when the SDK cannot load', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.test/1')
  vi.doMock('@sentry/react', () => { throw new Error('SDK unavailable') })
  const { reportReactError, initObservability } = await import('./observability')
  expect(() => reportReactError(new Error('render failed'), { componentStack: '\n    at Broken' })).not.toThrow()
  await expect(initObservability()).resolves.toBeUndefined()
})
