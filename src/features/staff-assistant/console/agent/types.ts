import type { useAuth } from '../../../../auth/auth-context'
import type { useLineHarnessApi } from '../../../../lib/use-line-harness-api'
import type { Topic } from '../catalog'

export type Context = ReturnType<typeof useAuth> & {
  bookingKind?: 'venue' | 'vehicle'
  line: ReturnType<typeof useLineHarnessApi>
}
export type Values = Readonly<Record<string, string>>
export type Option = { value: string; label: string }
export type FieldSpec = {
  key: string
  label: string
  kind?: 'text' | 'textarea' | 'select'
  options?: Option[]
  optional?: boolean
  max?: number
  hint?: string
}
export type Preview = { summary: string[]; fingerprint: string; execute?: (current?: Context) => Promise<string> }
export type Verb =
  | 'create'
  | 'update'
  | 'publish'
  | 'withdraw'
  | 'send'
  | 'approve'
  | 'reject'
  | 'enable'
  | 'disable'
  | 'cancel'
  | 'retry'
  | 'inspect'
  | 'translate'
  | 'remove'
export type Tool = {
  id: string
  topic: Topic
  verb: Verb
  label: string
  impact: string
  allowed: (ctx: Context) => boolean
  fields: (ctx: Context, signal: AbortSignal) => Promise<FieldSpec[]>
  prepare: (ctx: Context, values: Values, signal: AbortSignal, previous?: Preview) => Promise<Preview>
}
