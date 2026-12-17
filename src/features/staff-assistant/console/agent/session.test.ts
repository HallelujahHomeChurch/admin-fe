import { it, expect, vi } from 'vitest'
import { AdminApi } from '../../../../lib/api'
import { boundSession } from './session'
import type { Context } from './types'

it('never refreshes a confirmed write and stops dispatch after session changes', async () => {
  let token = 'fixture'
  const getAccessToken = () => token
  const ctx = { api: new AdminApi({ baseUrl: '/api/account/v1', getAccessToken }), getAccessToken } as Context
  const fetcher = vi.fn(async () => Response.json({ error: 'unauthorized' }, { status: 401 }))
  vi.stubGlobal('fetch', fetcher)
  try {
    const ctrl = new AbortController()
    const bound = boundSession(ctx, ctrl.signal, Date.now() + 10000)
    const write = async () => bound.cmsApi.updateRecordingTitle('fixture', 1, '合成錄影')
    await expect(write()).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
    token = 'other'
    await expect(write()).rejects.toThrow()
    token = 'fixture'
    ctrl.abort()
    await expect(write()).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
