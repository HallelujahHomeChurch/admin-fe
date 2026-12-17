import { expect, it } from 'vitest'
import { plan, selectSuggestion, registry } from './planner'
it('separates local arguments from model terms and binds the requested operation', () => {
  const p = plan('幫我新增一則「主日聚會」消息草稿', registry)
  expect(p?.initial).toEqual('主日聚會')
  expect(p?.codes).toEqual(['agent', 'news', 'op_create', 'draft'])
  expect(selectSuggestion(p!, { version: 1, task: 'news.op_create' })?.map((t) => t.id)).toEqual(['news.create'])
  for (const task of ['news.op_publish', 'roles.op_create', '__proto__'])
    expect(selectSuggestion(p!, { version: 1, task })).toBeUndefined()
  expect(selectSuggestion(p!, { version: 1, task: 'news.op_create', args: {} })).toBeUndefined()
})
it.each([
  ['停用帳號', 'users.disable'],
  ['幫我核准教室預約', 'bookings.approve'],
  ['新增通知草稿', 'notifications.create'],
  ['新增一則主日聚會消息', 'news.create'],
  ['幫我駁回入會申請', 'members.reject'],
  ['暫停 LINE 群組', 'groups.disable'],
  ['建立預定直播', 'live.create'],
  ['請幫忙重試週報 PDF', 'bulletins.retry'],
])('routes %s', (question, id) => {
  expect(plan(question, registry)?.tools.map((t) => t.id)).toContain(id)
})
it('keeps unsupported, ambiguous and denied commands out of dispatch', () => {
  for (const q of [
    '不要發布消息',
    '替我刪除帳號',
    '年會報名',
    '怎麼發布消息',
    '先停用帳號再啟用帳號',
    '重設帳號密碼',
    '發布消息和週報',
  ])
    expect(plan(q, registry)?.codes).toBeUndefined()
  expect(plan('建立角色', [])).toBeUndefined()
  expect(new Set(registry.map((t) => t.id)).size).toEqual(registry.length)
})
it('respects negation, conflicts and language', () => {
  for (const q of ['未核准預約', '無法發布消息', '新增消息再取消發布', '新增消息「名單 a@b.test」'])
    expect(plan(q, registry)).toBeUndefined()
  expect(plan('翻譯簡中消息', registry)?.tools.map((t) => t.id)).toEqual(['news.translate'])
  expect(plan('翻譯英文消息', registry)?.tools.map((t) => t.id)).toEqual(['news.foreign'])
})
it('lets AI rank draft tools without granting publish or exposing the request', () => {
  const p = plan('請幫我整理現有的消息草稿', registry)!
  expect(p.codes).toEqual(['agent', 'news', 'draft', 'edit'])
  expect(p.tools.map((t) => t.id)).toEqual(['news.create', 'news.update'])
  expect(selectSuggestion(p, { version: 1, task: 'news.op_update' })?.map((t) => t.id)).toEqual(['news.update'])
  expect(selectSuggestion(p, { version: 1, task: 'news.op_publish' })).toBeUndefined()
})
it('covers every console topic and keeps tool identities unique', async () => {
  const { topics } = await import('../catalog')
  expect(new Set(registry.map((t) => t.topic))).toEqual(new Set(topics))
  expect(registry).toHaveLength(40)
  expect(new Set(registry.map((t) => t.topic + '.op_' + t.verb)).size).toBe(39)
})
it('never substitutes a nearby object or the current page for an unknown target', () => {
  for (const intent of [
    '發布教會聲明',
    '更新週報內文',
    '暫停新功能',
    '修改場地費用',
    '更新錄影說明',
    '更新錄影封面',
    '更改使用者密碼',
    '修改週報標題並發布',
  ])
    expect(plan(intent, registry, 'users')).toBeUndefined()
})
