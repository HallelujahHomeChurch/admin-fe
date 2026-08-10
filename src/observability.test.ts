import { describe, expect, it, vi } from 'vitest'

import { recordRequestId, sanitizeSentryEvent } from './observability'

describe('observability privacy boundary', () => {
  it('removes user data and sensitive URL values before sending', () => {
    const event = sanitizeSentryEvent({
      request: {
        url: 'https://admin.alive.org.tw/oauth/callback?code=secret&state=secret#done',
        headers: { cookie: 'refresh=secret' },
      },
      user: { email: 'admin@example.com' },
      message: 'Failed for admin@example.com with token=secret',
    })

    expect(event.request).toEqual({ url: 'https://admin.alive.org.tw/oauth/callback' })
    expect(event.user).toBeUndefined()
    expect(event.message).toBe('Failed for [redacted-email] with token=[redacted]')
    expect(JSON.stringify(event)).not.toContain('secret')
    expect(JSON.stringify(event)).not.toContain('admin@example.com')
  })

  it('records only bounded request IDs', () => {
    const addBreadcrumb = vi.fn()

    recordRequestId(new Response(null, { headers: { 'X-HHC-Request-ID': 'req-123' } }), addBreadcrumb)
    recordRequestId(new Response(null, { headers: { 'X-HHC-Request-ID': 'not valid' } }), addBreadcrumb)

    expect(addBreadcrumb).toHaveBeenCalledOnce()
    expect(addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({ data: { request_id: 'req-123' } }))
  })
})
