export interface AssistantContext {
  module: string
  page: string
  allowedKeys: readonly string[]
  hasFilter: boolean
  dirty: boolean
  contextVersion: string
}

export interface Answer {
  contextVersion: string
  status: 'ok' | 'forbidden' | 'stale' | 'unavailable' | 'unsupported' | 'empty'
  count?: number
  currentCount?: number
  eventCount?: number
  balance?: number
  currency?: string
  asOf?: string
}

export interface AssistantProps<I> {
  context: AssistantContext
  onSuggest?: (codes: readonly string[], signal: AbortSignal) => Promise<unknown>
  onRequest: (intent: I, contextVersion: string) => Promise<Answer>
  onOpen: (intent: I, contextVersion: string) => void | Promise<void>
  onClose: () => void
}

export interface Option<I> {
  label: string
  intent: I
}

export interface Reply<I> {
  title: string
  detail?: string
  source?: string
  choices?: Option<I>[]
  open?: Option<I>
  stop?: boolean
}

export interface AssistantModule<I> {
  page: string
  suggestions: Option<I>[]
  terms?: (input: string) => readonly string[] | undefined
  suggestion?: (codes: readonly string[], value: unknown) => Option<I> | undefined
  identify: (input: string, previous?: Reply<I>) => I | undefined
  allowed: (intent: I, previous?: Reply<I>) => boolean
  local: (intent?: I) => Reply<I> | undefined
  answer: (intent: I, result: Answer) => Reply<I>
}
