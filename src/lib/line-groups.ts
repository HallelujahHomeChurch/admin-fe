export const media = ['image','video','audio','document'] as const
export const analysis = ['text','image','document'] as const
export const preparation = ['songs','scripture','media'] as const
export const replies = ['on_request','reminders','progress'] as const
type Media = (typeof media)[number]
export type Capabilities = {
  purposes: string[]
  timeZone: string
  collect: Media[]
  analyze: (typeof analysis)[number][]
  prepare: (typeof preparation)[number][]
  replies: (typeof replies)[number]
}
export type Group = {
  id: string
  name: string
  generation: number
  revision: number
  status: 'pending'|'active'|'provisioning'|'disabled'
  announcement: 'none'|'delivered'|'reply_expired'|'unknown'|'failed'
  retentionDays: number
  collect: Media[]
  lastChange: string
  requested: boolean
  canRegister: boolean
  canDisable: boolean
  canConfigure: boolean
  pendingSettings?: boolean
  pauseUntil?: string
  settings?: Capabilities & { reminderConfigured: boolean }
}
export type Intent = { intent: 'register', collect: Media[], retentionDays: number }
  | { intent: 'disable' }
  | { intent: 'settings', settings: Capabilities & { reminderUserIds: string[] }, pauseUntil?: string }
export type Preview = { item: Group, disclosure: string, confirmationId: string, expiresAt: string }

export class ListSessionExpired extends Error {}
const base = '/api/ai/v1/registrations'
const uuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s)
const positive = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const date = (s: unknown) => typeof s === 'string' && Number.isFinite(Date.parse(s))
const allowed = (list: unknown, choices: readonly string[]) =>
  Array.isArray(list) && list.every(x => choices.includes(x)) && new Set(list).size === list.length

function valid(g: Group) {
  const s = g?.settings
  return uuid(g?.id) && typeof g.name === 'string' && !!g.name.trim() &&
    positive(g.generation) && positive(g.revision) && date(g.lastChange) &&
    positive(g.retentionDays) && g.retentionDays <= 90 && allowed(g.collect, media) &&
    ['pending','active','provisioning','disabled'].includes(g.status) &&
    ['none','delivered','reply_expired','unknown','failed'].includes(g.announcement) &&
    [g.requested,g.canRegister,g.canConfigure,g.canDisable].every(x => typeof x === 'boolean') &&
    (!g.canRegister || g.status === 'pending') && (!g.canConfigure || g.status === 'active') &&
    (!g.canDisable || g.status !== 'disabled') &&
    (g.status !== 'active' ? s === undefined : (s && typeof g.pendingSettings === 'boolean' &&
      (!g.pauseUntil || date(g.pauseUntil)) && typeof s.reminderConfigured === 'boolean' &&
      Array.isArray(s.purposes) && s.purposes.every(x => typeof x === 'string') &&
      typeof s.timeZone === 'string' && allowed(s.collect,media) && allowed(s.analyze,analysis) &&
      allowed(s.prepare,preparation) && replies.includes(s.replies)))
}

// The caller discards the entire transaction on a token or owner change.
// An uncertain POST is never replayed, even after reauthentication.
export function registry(token: string, signal: AbortSignal) {
  async function request(id?: string, command?: object) {
    if (!token || signal.aborted || (id !== undefined && !uuid(id))) throw Error()
    const response = await fetch(id ? base + '/' + id + '/confirm' : base, {
      method: id ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      headers: { Authorization: 'Bearer ' + token,
        ...(id ? { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() } : {}) },
      ...(id ? { body: JSON.stringify(command) } : {}),
    })
    if (!id && response.status === 401) throw new ListSessionExpired()
    if (response.status !== 200 || response.redirected) throw Error()
    const data = await response.json()
    if (signal.aborted || data?.v !== 1 || (id && (!valid(data.item) || data.item.id !== id))) throw Error()
    return data
  }
  return {
    async list(): Promise<Group[]> {
      const { items } = await request()
      if (!Array.isArray(items) || !items.every(valid) || new Set(items.map(g => g.id)).size !== items.length) throw Error()
      return items
    },
    async preview(group: Group, intent: Intent): Promise<Preview> {
      const result = await request(group.id, { v: 1, action: 'preview', generation: group.generation,
        expectedRevision: group.revision, ...intent })
      if (!uuid(result.confirmationId) || !date(result.expiresAt) || Date.parse(result.expiresAt) <= Date.now() ||
        result.item.generation !== group.generation || result.item.revision !== group.revision ||
        typeof result.disclosure !== 'string' || !result.disclosure.trim()) throw Error()
      return result
    },
    async finish({ item, confirmationId, expiresAt }: Preview, action: 'confirm'|'cancel') {
      if (Date.parse(expiresAt) <= Date.now()) throw Error()
      const result = await request(item.id, { v: 1, action, confirmationId })
      if (result.item.generation !== item.generation) throw Error()
    },
  }
}
