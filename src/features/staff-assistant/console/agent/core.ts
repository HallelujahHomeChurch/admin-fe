import { hasPermission } from '../../../../lib/access-control'
import { boundSession } from './session'
import { available } from '../catalog'
import type { Context, FieldSpec, Preview, Tool, Values } from './types'

const lifetime = 120_000
const operations = new Set(['members', 'units', 'rosters', 'resources', 'meetings', 'bookings'])
export const isAgent = (c: Context) =>
  c.status === 'authenticated' &&
  !c.isBootstrapping &&
  c.authorizationStatus === 'available' &&
  c.profile?.is_active === true &&
  c.profile.is_email_verified === true &&
  hasPermission(c.profile, 'cms:staff-assistant:use')

export function canUse(c: Context, tool: Tool) {
  return isAgent(c) && available(c, true, true).includes(tool.topic) && tool.allowed(c)
}

export function validate(fields: FieldSpec[], values: Values) {
  if (Object.keys(values).some((key) => !fields.some((f) => f.key === key))) throw new Error('invalid field')
  return Object.freeze(
    Object.fromEntries(
      fields.map((f) => {
        const value = (values[f.key] ?? '').trim()
        if (
          (!f.optional && !value) ||
          value.length > (f.max ?? (f.kind === 'textarea' ? 4000 : 200)) ||
          value.includes(String.fromCharCode(0)) ||
          /[\u202a-\u202e\u2066-\u2069]/u.test(value)
        )
          throw new Error('invalid input')
        if (f.kind === 'select' && value && f.options?.filter((o) => o.value === value).length !== 1)
          throw new Error('invalid target')
        return [f.key, value]
      }),
    ),
  )
}

export type Review = { summary: string[]; until: number; confirm?: () => Promise<string> }
export class Uncertain extends Error {}
const stale = () => {
  throw new Error('stale proposal')
}

function binding(c: Context, tool: Tool) {
  const p = c.profile
  return JSON.stringify([
    p?.id,
    [...(p?.roles ?? [])].sort(),
    [...(p?.permissions ?? [])].sort(),
    operations.has(tool.topic) && c.operationsAccess.status === 'available'
      ? c.operationsAccess.snapshot.version
      : null,
  ])
}

function selections(fields: FieldSpec[], values: Values) {
  return fields.map((f) => [f.key, f.kind, f.label, f.options?.find((o) => o.value === values[f.key])?.label])
}

export async function propose(
  ctx: Context,
  tool: Tool,
  fields: FieldSpec[],
  input: Values,
  signal: AbortSignal,
): Promise<Review> {
  const values = validate(fields, input)
  const selected = JSON.stringify(selections(fields, values))
  const original = binding(ctx, tool)
  const token = ctx.getAccessToken()
  const check = (until: number) => {
    if (
      signal.aborted ||
      !token ||
      token !== ctx.getAccessToken() ||
      Date.now() >= until ||
      !canUse(ctx, tool) ||
      original !== binding(ctx, tool)
    )
      stale()
  }
  async function authorize(until: number) {
    check(until)
    const client = boundSession(ctx, signal, until)
    const profile = await client.api.me()
    const scoped = operations.has(tool.topic)
    const operationsAccess = scoped ? await ctx.loadOperationsAccess?.() : ctx.operationsAccess
    if (!operationsAccess || (scoped && operationsAccess.status !== 'available')) return stale()
    const fresh = { ...client, profile, operationsAccess }
    if (!canUse(fresh, tool) || original !== binding(fresh, tool)) stale()
    check(until)
    return fresh
  }
  async function load(until: number, previous?: Preview) {
    const fresh = await authorize(until)
    {
      const current = await tool.fields(fresh, signal)
      validate(current, values)
      if (JSON.stringify(selections(current, values)) !== selected) stale()
    }
    check(until)
    const preview = await tool.prepare(fresh, values, signal, previous)
    check(until)
    if (!preview.fingerprint || !preview.summary.length) stale()
    return preview
  }
  const preview = await load(Date.now() + lifetime)
  const until = Date.now() + lifetime
  if (!preview.execute) return { summary: preview.summary, until }
  const snapshot = JSON.stringify([preview.fingerprint, preview.summary])
  let consumed = false
  return {
    summary: preview.summary,
    until,
    async confirm() {
      if (consumed) return stale()
      consumed = true
      const verified = await load(until, preview)
      if (!verified.execute || snapshot !== JSON.stringify([verified.fingerprint, verified.summary]))
        return stale()
      const current = await authorize(until)
      check(until)
      try {
        return await verified.execute(current)
      } catch {
        throw new Uncertain()
      }
    },
  }
}
