import { it, expect, vi } from 'vitest'
import { propose, canUse, validate } from './core'
import type { Tool, Context } from './types'

const fixture = () => {
  const profile = {
    id: 'actor',
    is_active: true,
    is_email_verified: true,
    permissions: ['cms:staff-assistant:use', 'cms:news:read', 'cms:news:write'],
  }
  const me = vi.fn(async () => profile)
  const ctx = {
    profile,
    api: { me },
    authorizationStatus: 'available',
    status: 'authenticated',
    getAccessToken: () => 'synthetic',
    operationsAccess: { status: 'unavailable' },
  } as unknown as Context
  const execute = vi.fn(async () => '完成')
  const tool: Tool = {
    id: 'news.create',
    topic: 'news',
    verb: 'create',
    label: '建立消息',
    impact: '僅建立草稿',
    allowed: (c) => !!c.profile?.permissions?.includes('cms:news:write'),
    fields: async () => [{ key: 'title', label: '標題' }],
    prepare: vi.fn(async (_, v) => ({ summary: [v.title], fingerprint: 'v1', execute })),
  }
  const controller = new AbortController()
  return {
    ctx,
    tool,
    profile,
    me,
    execute,
    controller,
    open: async () =>
      propose(ctx, tool, await tool.fields(ctx, controller.signal), { title: '測試' }, controller.signal),
  }
}
it('revalidates, consumes the proposal once and never writes for preview', async () => {
  const f = fixture()
  const review = await f.open()
  expect(f.execute).not.toHaveBeenCalled()
  const responses = await Promise.allSettled([review.confirm!(), review.confirm!()])
  expect(responses.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(f.execute).toHaveBeenCalledTimes(1)
  expect(f.tool.prepare).toHaveBeenCalledTimes(2)
})
it.each(['actor', 'revoked', 'aborted', 'target', 'expiry', 'changed options', 'after wait'])(
  'blocks stale approval %s',
  async (reason) => {
    const f = fixture()
    const review = await f.open()
    if (reason === 'actor') f.me.mockResolvedValue({ ...f.profile, id: 'other' })
    if (reason === 'revoked')
      f.me.mockResolvedValue({ ...f.profile, permissions: ['cms:staff-assistant:use', 'cms:news:read'] })
    if (reason === 'aborted') f.controller.abort()
    if (reason === 'target')
      vi.mocked(f.tool.prepare).mockResolvedValue({ summary: ['測試'], fingerprint: 'v2', execute: f.execute })
    if (reason === 'expiry') vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120001)
    if (reason === 'changed options')
      f.tool.fields = async () => [{ key: 'title', label: '標題', kind: 'select', options: [] }]
    if (reason === 'after wait')
      vi.mocked(f.tool.prepare).mockImplementation(async () => {
        f.controller.abort()
        return { summary: ['測試'], fingerprint: 'v1', execute: f.execute }
      })
    try {
      await expect(review.confirm!()).rejects.toThrow()
      expect(f.execute).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
    }
  },
)
it('rejects unexpected fields, arbitrary targets and inactive users', () => {
  const { ctx, tool } = fixture()
  expect(canUse(ctx, tool)).toBe(true)
  expect(canUse({...ctx,profile:{...ctx.profile!,permissions:['*','cms:news:read','cms:news:write']}},tool)).toBe(false)
  expect(canUse({ ...ctx, profile: { ...ctx.profile!, is_active: false } }, tool)).toBe(false)
  expect(() =>
    validate([{ key: 'id', label: '對象', kind: 'select', options: [{ value: '1', label: '甲' }] }], { id: '2' }),
  ).toThrow()
  expect(() => validate([], { url: 'https://invalid.invalid' })).toThrow()
})
it('checks revocation after awaiting slow domain reads', async () => {
  const f = fixture()
  const r = await f.open()
  vi.mocked(f.tool.prepare).mockImplementation(async () => {
    f.me.mockResolvedValue({ ...f.profile, permissions: ['cms:news:write', 'cms:news:read'] })
    return { summary: ['測試'], fingerprint: 'v1', execute: f.execute }
  })
  await expect(r.confirm!()).rejects.toThrow()
  expect(f.execute).not.toHaveBeenCalled()
})
