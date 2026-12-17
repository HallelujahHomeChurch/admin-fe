import { it, expect, vi } from 'vitest'
import { contextTools } from './contexts'
import type { Context } from './types'
it('checks correction capability again and only returns aggregate status', async () => {
  const capability = vi.fn().mockResolvedValue({ dataRequests: { emailCorrection: { enabled: false } } })
  const adminList = vi.fn().mockResolvedValue({ items: [{ name: 'do-not-share' }] })
  const c = { api: { dataRequests: { capability, adminList } } } as unknown as Context
  const tool = contextTools.find((t) => t.topic === 'correction')!
  const signal = new AbortController().signal
  await expect(tool.prepare(c, {}, signal)).rejects.toThrow()
  expect(adminList).not.toHaveBeenCalled()
  capability.mockResolvedValue({ dataRequests: { emailCorrection: { enabled: true } } })
  const result = await tool.prepare(c, {}, signal)
  expect(JSON.stringify(result)).not.toContain('do-not-share')
  expect(result.summary.join()).toContain('1 筆')
})
