import { expect, it } from 'vitest'
import cases from './native-v1.test.json'
import { nativeSession, type NativeState } from './native'

const state = (): NativeState => ({
  version: 'current',
  page: 'people',
  allowed: true,
  permissions: cases.map(({ expect: i }) =>
    [i.action, i.key, i.scope].join('/'),
  ),
  archived: false,
  dirty: false,
  filtered: false,
  rows: Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    label: '測試' + i,
    confirmed: i < 6,
    balance: i < 2 ? 3000 : 0,
    passportPending: i < 2,
    shuttleOut: i < 3,
    shuttleBack: i < 5,
    selected: i === 0,
  })),
})
it('matches all 15 v1 cases without exposing labels or rows', async () => {
  let data = state()
  let session = nativeSession(() => data)
  for (const c of cases) {
    if (c.id !== 'T10') {
      data = state()
      data.filtered = c.id === 'T9'
      session = nativeSession(() => data)
    }
    const result = await session.onRequest(c.expect, 'current')
    if (c.native)
      expect(result, c.id).toMatchObject({ status: 'ok', ...c.native })
    else
      expect(result.status, c.id).toBe(
        c.expect.action === 'deny' ? 'forbidden' : 'ok',
      )
    expect(JSON.stringify(result)).not.toMatch(/測試|rows|label/)
  }
})
it('counts partial payments and never expands a settled or empty selection', async () => {
  const data = state()
  const session = nativeSession(() => data)
  data.rows[0].balance = 2000
  expect(await session.onRequest(cases[0].expect, 'current')).toMatchObject({
    count: 2,
    balance: 5000,
  })
  data.rows[0].balance = 0
  expect(await session.onRequest(cases[0].expect, 'current')).toMatchObject({
    count: 1,
    balance: 3000,
  })
  data.filtered = true
  expect(await session.onRequest(cases[8].expect, 'current')).toMatchObject({
    status: 'empty',
  })
  expect(await session.onOpen(cases[9].expect, 'current')).toEqual({
    status: 'empty',
    contextVersion: 'current',
  })
})
it('rechecks role, direction, dirty edits, expiry and unsupported input before navigation', async () => {
  const data = state()
  const { onOpen } = nativeSession(() => data)
  const intent = cases[5].expect
  expect(await onOpen(intent, 'current')).toMatchObject({
    page: 'assign',
    key: 'shuttle_back',
  })
  for (const invalid of [
    { ...intent, v: 2 },
    { ...intent, url: 'x' },
    { ...intent, action: 'send' },
    { ...intent, scope: 'current' },
    null,
  ]) {
    expect((await onOpen(invalid, 'current')).status).toBe('unsupported')
  }
  data.dirty = true
  expect((await onOpen(intent, 'current')).status).toBe('unavailable')
  data.dirty = false
  data.version = 'changed'
  expect((await onOpen(intent, 'current')).status).toBe('stale')
  data.archived = true
  expect((await onOpen(intent, 'changed')).status).toBe('forbidden')
  data.archived = false
  data.allowed = false
  expect((await onOpen(intent, 'changed')).status).toBe('forbidden')
})

it('limits both query and return to permitted page actions, including notice drafts', async () => {
  const data = state()
  data.permissions = ['guide/check_in/event']
  const session = nativeSession(() => data)
  for (const call of [session.onOpen, session.onRequest]) {
    expect((await call(cases[13].expect, 'current')).status).toBe('ok')
    for (const i of [0, 3, 7])
      expect((await call(cases[i].expect, 'current')).status).toBe('forbidden')
  }
  data.permissions = ['summary/outstanding/event']
  data.filtered = true
  expect((await session.onRequest(cases[8].expect, 'current')).status).toBe(
    'forbidden',
  )
})

it('requires one live, unchanged selection from T9 through T10 and opening', async () => {
  const data = state()
  data.filtered = true
  let now = 1000
  const session = nativeSession(
    () => data,
    () => now,
  )
  const ask = async (n: number) =>
    (await session.onRequest(cases[n - 1].expect, 'current')).status
  const open = async () =>
    (await session.onOpen(cases[9].expect, 'current')).status
  expect(await ask(8)).toBe('stale')
  expect(await ask(10)).toBe('stale')
  data.rows[2].selected = true
  expect(await ask(9)).toBe('stale')
  data.rows[2].selected = false
  expect(await ask(9)).toBe('ok')
  expect(await open()).toBe('stale')
  expect(await ask(9)).toBe('ok')
  data.rows[0].selected = false
  data.rows[1].selected = true
  expect(await ask(10)).toBe('stale')
  expect(await ask(9)).toBe('ok')
  now += 119999
  expect(await ask(10)).toBe('ok')
  now++
  expect(await open()).toBe('stale')
  expect(await ask(9)).toBe('ok')
  expect(await ask(10)).toBe('ok')
  data.rows[1].id = 'replacement'
  expect(await open()).toBe('stale')
  expect(await ask(9)).toBe('ok')
  expect(await ask(10)).toBe('ok')
  expect(await open()).toBe('ok')
  expect(await open()).toBe('stale')
})

it('limits context to UI hints and clears the proposal when permissions change', async () => {
  const data = state()
  data.filtered = true
  const session = nativeSession(() => data)
  await session.onRequest(cases[8].expect, 'current')
  const all = data.permissions
  data.permissions = [
    'summary/not_registered/event',
    'summary/outstanding/event',
  ]
  expect(session.context()).toEqual({
    contextVersion: 'current',
    module: 'registration',
    page: 'people',
    dirty: false,
    hasFilter: true,
    allowedKeys: ['outstanding'],
  })
  expect((await session.onRequest(cases[9].expect, 'current')).status).toBe(
    'forbidden',
  )
  data.permissions = all
  expect((await session.onRequest(cases[9].expect, 'current')).status).toBe(
    'stale',
  )
  const targets: unknown[] = []
  const callbacks = session.callbacks((target) => {
    targets.push(target)
  })
  await callbacks.onOpen(cases[5].expect, 'current')
  expect(targets).toEqual([
    { page: 'assign', key: 'shuttle_back', scope: 'event' },
  ])
  data.archived = true
  expect(session.context()).toBeNull()
  await expect(callbacks.onOpen(cases[5].expect, 'current')).rejects.toThrow(
    'forbidden',
  )
  expect(targets).toHaveLength(1)
})
