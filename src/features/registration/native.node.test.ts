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
