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
  id: string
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

type Status =
  | 'ok'
  | 'unsupported'
  | 'forbidden'
  | 'unavailable'
  | 'stale'
  | 'empty'
type Target = {
  page: NonNullable<(typeof destinations)[keyof typeof destinations]>
  key: string
  scope: string
}

function hints(state: NativeState) {
  const can = (name: string) => state.permissions.includes(name)
  return Object.keys(destinations).flatMap((name) => {
    const [action, key] = name.split('/')
    if (!can(name) || action === 'deny' || action === 'notice_draft') return []
    if (key === 'not_registered' && !can('notice_draft/not_registered/event'))
      return []
    if (
      key === 'audience' &&
      (!state.filtered ||
        state.page !== 'people' ||
        !can('summary/outstanding/event') ||
        !can('notice_draft/outstanding/current'))
    )
      return []
    return [key]
  })
}

export function nativeSession(read: () => NativeState | null, now = Date.now) {
  // Only retain the local opaque selection until the next action. The host
  // replaces the session on identity, activity, page or snapshot changes.
  let pending:
    | { id: string; version: string; started: number; confirmed: boolean }
    | undefined
  function context() {
    const state = read()
    if (!state?.allowed || state.archived || !state.version) {
      pending = undefined
      return null
    }
    const allowedKeys = hints(state)
    if (
      !allowedKeys.includes('audience') ||
      state.dirty ||
      pending?.version !== state.version
    )
      pending = undefined
    if (!allowedKeys.length) return null
    return {
      module: 'registration',
      page: state.page,
      hasFilter: state.filtered,
      dirty: state.dirty,
      contextVersion: state.version,
      allowedKeys,
    }
  }
  function resolve(
    input: unknown,
    contextVersion: string,
    open: boolean,
  ): {
    status: Status
    contextVersion: string
    count?: number
    currency?: string
    balance?: number
    currentCount?: number
    eventCount?: number
  } & (Target | { page?: null }) {
    const previous = pending
    pending = undefined
    const reply = (status: Status) => ({ status, contextVersion })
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
    const current = scope === 'current' || key === 'audience'
    if (
      current &&
      ![
        'summary/outstanding/event',
        'clarify/audience/none',
        'notice_draft/outstanding/current',
      ].every((name) => state.permissions.includes(name))
    )
      return reply('forbidden')
    if ((open || current || action === 'notice_draft') && state.dirty)
      return reply('unavailable')
    if (current && (state.page !== 'people' || !state.filtered))
      return reply('stale')
    if (action === 'notice_draft' && scope === 'event' && state.filtered)
      return reply('stale')
    if (open && !page) return reply('unsupported')
    const ok = reply('ok')
    const target = page ? { ...ok, page, key, scope } : ok
    if (action === 'guide' || action === 'copy_proposal' || key === 'direction')
      return open ? target : ok
    const event = state.rows.filter((row) =>
      matches(row, key === 'audience' ? 'outstanding' : key),
    )
    const rows = current ? event.filter((row) => row.selected) : event
    if (current && state.rows.filter((row) => row.selected).length > 1)
      return reply('stale')
    if (!rows.length) return reply('empty')
    if (current) {
      const id = rows[0].id
      if (!id || state.rows.filter((row) => row.id === id).length !== 1)
        return reply('stale')
      const time = now()
      if (key === 'audience') {
        pending = {
          id,
          version: contextVersion,
          started: time,
          confirmed: false,
        }
        return { ...ok, currentCount: rows.length, eventCount: event.length }
      }
      if (
        previous?.id !== id ||
        previous.version !== contextVersion ||
        time < previous.started ||
        time - previous.started >= 120000 ||
        previous.confirmed !== open
      )
        return reply('stale')
      if (!open) pending = { ...previous, confirmed: true }
    }
    if (open) return target
    const totals = { ...ok, count: rows.length }
    if (key !== 'outstanding' || action !== 'summary') return totals
    return {
      ...totals,
      balance: rows.reduce((total, row) => total + (row.balance ?? 0), 0),
      currency: 'TWD',
    }
  }
  const onRequest = async (input: unknown, version: string) =>
    resolve(input, version, false)
  return {
    context,
    onRequest,
    onOpen: async (input: unknown, version: string) =>
      resolve(input, version, true),
    callbacks(navigate: (target: Target) => void) {
      return {
        onRequest,
        async onOpen(input: unknown, version: string) {
          const result = resolve(input, version, true)
          if (result.status !== 'ok' || !('page' in result) || !result.page)
            throw new Error(result.status)
          navigate({ page: result.page, key: result.key, scope: result.scope })
        },
        onClose() {
          pending = undefined
        },
      }
    },
  }
}
