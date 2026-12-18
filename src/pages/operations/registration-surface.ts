import type { Client } from './registration-finance'
import type { Program } from './registration-program'
import { registrationId } from './registration-receipts'

export type EventRow = Awaited<ReturnType<Client['queryRegistrationEvents']>>['rows'][number]
export type State = Awaited<ReturnType<Client['manageRegistrationSurface']>>
export type Command = Parameters<Client['manageRegistrationSurface']>[1]
export const placements = { hidden: '僅限網址', list: '活動列表', home: '首頁與活動列表' }
export const placement = (s: State) => s.featured ? 'home' : s.listed ? 'list' : 'hidden'

export function wallTime(ms: number) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 16)
}

export function checkSurface(event: EventRow, state: State, program: Program) {
  if (state.eventVersion !== event.eventVersion || program.eventVersion !== event.eventVersion ||
    typeof state.enabled !== 'boolean' || (state.revision !== undefined && !registrationId(state.revision))) throw Error()
  if (state.programRevision !== undefined && (!event.published || !program.reviewed ||
    !registrationId(state.programRevision) || state.programRevision !== program.revision ||
    !program.draft?.modules.includes('page') || !program.draft.settings.Layout?.length)) throw Error()
  if (!state.enabled) {
    if (state.link !== undefined) throw Error()
    return
  }
  if (!state.programRevision || !state.revision || !registrationId(state.link) || !state.from || !state.until ||
    typeof state.listed !== 'boolean' || typeof state.featured !== 'boolean' || (state.featured && !state.listed) ||
    !(Date.parse(state.from) < Date.parse(state.until) && Date.parse(state.until) <= Date.parse(event.endsAt))) throw Error()
}

export function checkChange(command: Command, old: State, next: State) {
  if (!next.revision || next.revision === old.revision || next.programRevision !== old.programRevision) throw Error()
  if (command.action === 'withdraw') {
    if (next.enabled) throw Error()
    return
  }
  const expected = command.action === 'rotate' ? old : command
  if (!next.enabled || next.link === old.link || next.featured !== expected.featured || next.listed !== expected.listed ||
    Date.parse(next.from!) !== Date.parse(expected.from!) || Date.parse(next.until!) !== Date.parse(expected.until!)) throw Error()
}
