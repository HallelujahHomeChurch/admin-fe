import { fireEvent, render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import type { Tool, Context } from './types'
import { AgentPanel } from './AgentPanel'

function show() {
  const profile = {
    id: 'a',
    permissions: ['cms:staff-assistant:use', 'rbac:manage', 'rbac:read'],
    is_active: true,
    is_email_verified: true,
  }
  const ctx = {
    profile,
    api: { me: async () => profile },
    status: 'authenticated',
    authorizationStatus: 'available',
    operationsAccess: { status: 'unavailable' },
    getAccessToken: () => 'fixture',
  } as unknown as Context
  const execute = vi.fn(async () => '已建立')
  const tool: Tool = {
    id: 'roles.create',
    topic: 'roles',
    verb: 'create',
    label: '建立角色',
    impact: '空白角色',
    allowed: () => true,
    fields: async () => [{ key: 'name', label: '名稱' }],
    prepare: async (_, v) => ({ summary: [v.name], fingerprint: v.name, execute }),
  }
  const cancel = vi.fn()
  render(<AgentPanel ctx={ctx} tool={tool} cancel={cancel} openNative={vi.fn()} />)
  return { execute, cancel }
}
it.each([true, false])('explicit review with commit %s', async (ok) => {
  const f = show()
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: '同工甲' } })
  fireEvent.click(screen.getByRole('button', { name: '預覽變更' }))
  await screen.findByText('同工甲')
  expect(f.execute).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: ok ? '確認建立角色' : '取消' }))
  if (ok) {
    await screen.findByText('已建立')
    expect(f.execute).toHaveBeenCalledTimes(1)
  } else {
    expect(f.cancel).toHaveBeenCalled()
    expect(f.execute).not.toHaveBeenCalled()
  }
})
