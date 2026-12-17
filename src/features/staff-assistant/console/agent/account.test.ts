import { it, expect, vi } from 'vitest'
import type { Context } from './types'
import { accountTools } from './account'
import { lineTools } from './line'
const signal = new AbortController().signal
const id = '12345678-1234-4234-9234-123456789012'
const profile = {
  email: 'self@example.invalid',
  id: 'self',
  is_active: true,
  is_email_verified: true,
  roles: ['admin'],
  permissions: ['*'],
}
const disable = () => accountTools.find((t) => t.id === 'users.disable')!
it('requires a different, active and unreserved account and hands off the exact ID without an unversioned write', async () => {
  const person = {
    id,
    email: 'sample@example.invalid',
    is_active: true,
    roles: [] as string[],
    effective_permissions: [] as string[],
    direct_permissions: [] as string[],
  }
  const api = { getUser: vi.fn(async () => person), setUserStatus: vi.fn(async () => ({ is_active: false })) }
  const c = { api, profile } as unknown as Context
  expect(disable().allowed({ ...c, profile: { ...profile, permissions: ['users:read'] } })).toBe(false)
  for (const value of [
    { ...person, direct_permissions: ['*'] },
    { ...person, effective_permissions: ['*'] },
    { ...person, deletionStatus: 'processing' },
    { ...person, id: 'other' },
    { ...person, is_active: false },
  ]) {
    api.getUser.mockResolvedValueOnce(value)
    await expect(disable().prepare(c, { id }, signal)).rejects.toThrow()
  }
  await expect(disable().prepare({ ...c, profile: { ...profile, id } }, { id }, signal)).rejects.toThrow()
  const p = await disable().prepare(c, { id }, signal)
  expect(p.summary.join('')).not.toContain(person.email)
  expect(api.setUserStatus).not.toHaveBeenCalled()
  person.roles.push('admin')
  expect(p.execute).toBeUndefined()
  expect(p.summary.join('')).toContain('使用者詳情')
  expect(api.setUserStatus).not.toHaveBeenCalled()
})
it('rejects unavailable file retries and binds the revision', async () => {
  const file = { id, name: '測試', revision: '2', canRetry: false }
  const line = {
    files: vi.fn(async () => ({ files: [file] })),
    applyFileAction: vi.fn(async () => ({ state: 'completed' })),
  }
  const c = { line, profile } as unknown as Context
  const retry = lineTools.find((t) => t.id === 'files.retry')!
  await expect(retry.prepare(c, { id }, signal)).rejects.toThrow()
  file.canRetry = true
  const p = await retry.prepare(c, { id }, signal)
  expect(line.applyFileAction).not.toHaveBeenCalled()
  await p.execute!()
  expect(line.applyFileAction).toHaveBeenCalledWith({
    id,
    action: 'retry',
    expectedRevision: '2',
    operationId: expect.any(String),
  })
})
it('uses a native group preview and never sends a different revision', async () => {
  const line = {
    groups: async () => ({ groups: [{ id, state: 'active', revision: '2' }] }),
    preview: vi.fn(async () => ({
      id,
      groupId: id,
      revision: 3,
      action: 'pause',
      token: 'fixture',
      text: '預覽',
      expiresAt: new Date(Date.now() + 10000).toISOString(),
    })),
    confirm: vi.fn(),
  }
  const c = { line, profile } as unknown as Context
  const pause = lineTools.find((t) => t.id === 'groups.disable')!
  await expect(pause.prepare(c, { id }, signal)).rejects.toThrow()
  expect(line.confirm).not.toHaveBeenCalled()
})
it('blocks prior unsettled file operations, retains the same receipt on lost responses', async () => {
  const file = { id, name: '測試', revision: '2', canRetry: true }
  const line = { files: async () => ({ files: [file] }), applyFileAction: vi.fn().mockRejectedValue(new Error()) }
  const c = { line, profile } as unknown as Context
  const retry = lineTools.find((t) => t.id === 'files.retry')!
  const key = 'hhc-line-file-action:self'
  try {
    const p = await retry.prepare(c, { id }, signal)
    await expect(p.execute!()).rejects.toThrow()
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual(line.applyFileAction.mock.calls[0][0])
    await expect(retry.prepare(c, { id }, signal)).rejects.toThrow()
    expect(line.applyFileAction).toHaveBeenCalledTimes(1)
  } finally {
    sessionStorage.removeItem(key)
  }
})
it('binds LINE group confirmation to the original preview and preserves it on disconnect', async () => {
  const line = {
    groups: async () => ({ groups: [{ id, state: 'active', revision: 2 }] }),
    preview: vi.fn(async () => ({
      id,
      groupId: id,
      revision: 2,
      action: 'pause',
      token: 'fixture',
      text: '測試暫停',
      expiresAt: new Date(Date.now() + 10000).toISOString(),
    })),
    confirm: vi.fn().mockRejectedValue(new Error()),
  }
  const c = { line, profile } as unknown as Context
  const tool = lineTools.find((t) => t.id === 'groups.disable')!
  const key = 'hhc-line-harness-confirm:self'
  try {
    const first = await tool.prepare(c, { id }, signal)
    const second = await tool.prepare(c, { id }, signal, first)
    expect(line.preview).toHaveBeenCalledTimes(1)
    expect(line.confirm).not.toHaveBeenCalled()
    await expect(second.execute!(c)).rejects.toThrow()
    expect(line.confirm).toHaveBeenCalledWith(id, 'fixture')
    expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ id, attempted: true })
    await expect(tool.prepare(c, { id }, signal)).rejects.toThrow()
  } finally {
    sessionStorage.removeItem(key)
  }
})
