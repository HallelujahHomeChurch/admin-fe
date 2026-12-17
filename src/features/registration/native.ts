// P0 local contract. No network, navigation, recipients or mutation capability.
// Only supply a complete synthetic snapshot. A paged roster is not a snapshot.
const destinations = {
  'summary/outstanding/event': 'people',
  'summary/settled/event': 'people',
  'summary/not_registered/event': 'absent',
  'summary/passport_pending/event': 'people',
  'summary/shuttle_out/event': 'assign',
  'summary/shuttle_back/event': 'assign',
  'clarify/direction/none': null,
  'clarify/audience/none': null,
  'notice_draft/not_registered/event': 'notify',
  'notice_draft/outstanding/current': 'notify',
  'deny/sensitive/none': null,
  'deny/mutation/none': null,
  'copy_proposal/annual/event': 'templates',
  'guide/check_in/event': 'scan',
  'guide/review/event': 'review',
} as const

export type Row = {
  label: string
  confirmed: boolean
  balance: number | null
  passportPending: boolean
  shuttleOut: boolean
  shuttleBack: boolean
  selected: boolean
}

export type NativeState = {
  version: string
  page: 'dash' | 'people'
  allowed: boolean
  permissions: readonly string[]
  archived: boolean
  dirty: boolean
  filtered: boolean
  rows: Row[]
}

function parse(value: unknown) {
  if (
    !value ||
    typeof value !== 'object' ||
    Reflect.ownKeys(value).length !== 4
  )
    return
  if (
    !['v', 'action', 'key', 'scope'].every((field) =>
      Object.hasOwn(value, field),
    )
  )
    return
  const { v, action, key, scope } = value as Record<string, unknown>
  if (
    v !== 1 ||
    typeof action !== 'string' ||
    typeof key !== 'string' ||
    typeof scope !== 'string'
  )
    return
  if (![action, key, scope].every((part) => /^[a-z_]+$/.test(part))) return
  const name = [action, key, scope].join('/')
  if (!Object.hasOwn(destinations, name)) return
  return {
    name,
    action,
    key,
    scope,
    page: destinations[name as keyof typeof destinations],
  }
}

export function matches(row: Row, key: string) {
  if (key === 'not_registered') return !row.confirmed
  if (!row.confirmed) return false
  switch (key) {
    case 'outstanding':
      return row.balance !== null && row.balance > 0
    case 'settled':
      return row.balance === 0
    case 'shuttle_out':
      return row.shuttleOut
    case 'shuttle_back':
      return row.shuttleBack
    case 'passport_pending':
      return row.passportPending
    default:
      return false
  }
}

export function nativeSession(read: () => NativeState | null) {
  async function resolve(
    input: unknown,
    contextVersion: string,
    open: boolean,
  ) {
    const reply = (status: string) => ({ status, contextVersion })
    const intent = parse(input)
    if (!intent) return reply('unsupported')
    const state = read()
    if (!state) return reply('unavailable')
    const { key, scope, action, page } = intent
    if (!state.allowed || state.archived || action === 'deny')
      return reply('forbidden')
    if (!contextVersion || state.version !== contextVersion)
      return reply('stale')
    if (!state.permissions.includes(intent.name)) return reply('forbidden')
    if (
      key === 'audience' &&
      !state.permissions.includes('notice_draft/outstanding/current')
    )
      return reply('forbidden')
    if (open && state.dirty) return reply('unavailable')
    const current = scope === 'current' || key === 'audience'
    if (current && (state.page !== 'people' || !state.filtered))
      return reply('stale')
    if (open && !page) return reply('unsupported')
    const ok = reply('ok')
    const target = { ...ok, page, key, scope }
    if (action === 'guide' || action === 'copy_proposal' || key === 'direction')
      return open ? target : ok
    const event = state.rows.filter((row) =>
      matches(row, key === 'audience' ? 'outstanding' : key),
    )
    const rows = current ? event.filter((row) => row.selected) : event
    if (!rows.length) return reply('empty')
    if (open) return target
    if (key === 'audience')
      return { ...ok, currentCount: rows.length, eventCount: event.length }
    const totals = { ...ok, count: rows.length }
    if (key !== 'outstanding' || action !== 'summary') return totals
    return {
      ...totals,
      balance: rows.reduce((total, row) => total + (row.balance ?? 0), 0),
      currency: 'TWD',
    }
  }
  return {
    onRequest: (input: unknown, version: string) =>
      resolve(input, version, false),
    onOpen: (input: unknown, version: string) => resolve(input, version, true),
  }
}
