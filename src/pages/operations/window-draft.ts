import type { RegistrationWindow, RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { registrationId } from './registration-receipts'
import annual from './annual.json'

type Schedule = RegistrationWindow & {startsAt?: string}

type Binding = Pick<Summary, 'eventId' | 'eventVersion' | 'controlVersion' | 'paused' |
  'authorityId' | 'assignmentId' | 'globalAdmin' | 'eventAdmin'> & { annual?: boolean }
type Source = { kind: 'preset' }
  | { kind: 'program'; eventId: string; eventVersion: string; revision: string }
  | ({ kind: 'edit' | 'copy' } & Binding)
type Delta = { added: string[]; removed: string[] }
type WindowDraft = {
  source: Source
  target: string
  changes: Partial<Pick<Schedule, 'title' | 'opensAt' | 'closesAt' | 'startsAt' | 'endsAt' | 'paused'>>
  testers?: Delta
  managers: Delta
  interrupted: boolean
}

// Never put an active editor, name, form, preview or request in this session.
export class WindowMemory {
  draft?: WindowDraft
  pending = new Map<string, string | undefined>()
  private deadline?: number
  private timer?: ReturnType<typeof setTimeout>
  expired = false

  suspend() {
    if (!this.draft || this.deadline) return
    this.deadline = Date.now() + 15 * 60_000
    this.timer = setTimeout(() => this.checkExpiry(), 15 * 60_000)
  }
  checkExpiry() {
    if (this.deadline && Date.now() >= this.deadline) {
      this.clearDraft()
      this.expired = true
    }
    return this.expired
  }
  clearDraft() {
    clearTimeout(this.timer)
    this.deadline = undefined
    this.expired = false
    this.draft = undefined
  }
}

export type WindowState = {
  source: Source
  base: Schedule
  form: Schedule
  copyFrom?: Summary
}
export class SourceChanged extends Error {}
export const changedMessage = '無法核對最新排程，來源、版本或權限可能已變更。已清除暫存，請重新查詢。'
export const expiredMessage = '暫存已滿 15 分鐘，未恢復排程。請重新編輯。'

export function canEdit(row: Summary) {
  return !(row.authorityId && (row.officeTables || typeof row.stayLocked === 'boolean'))
}
export function canCopy(row: Summary) {
  return row.globalAdmin === true && registrationId(row.authorityId) && registrationId(row.eventId) &&
    registrationId(row.eventVersion) && 'annual' in row && row.annual === true
}
function binding(row: Summary): Binding {
  const { eventId, eventVersion, controlVersion, paused, authorityId, assignmentId, globalAdmin, eventAdmin } = row
  return { eventId, eventVersion, controlVersion, paused, authorityId, assignmentId, globalAdmin, eventAdmin,
    annual: 'annual' in row && typeof row.annual === 'boolean' ? row.annual : undefined }
}
export function windowSource(row: Summary, copy: boolean): Source {
  return { kind: copy ? 'copy' : 'edit', ...binding(row) }
}
export function validIds(ids: string[]) {
  return Array.isArray(ids) && ids.length <= 100 && ids.every(registrationId) && ids.length === new Set(ids).size
}
export function visibleAccounts(form: Schedule) {
  return form.draft.annual ? form.testerIds : form.managerIds
}
export function preset(eventId: string = crypto.randomUUID()): WindowState {
  const base: Schedule = {
    eventId, title: '2027 馬來西亞宣教年會',
    opensAt: '2026-12-20T12:00:00+08:00', closesAt: '2026-12-31T00:00:00+08:00',
    startsAt: '2027-04-03T00:00:00+08:00', endsAt: '2027-04-09T00:00:00+08:00', paused: true, testerIds: [], managerIds: [],
    draft: annual as Schedule['draft'],
  }
  return { source: { kind: 'preset' }, base, form: base }
}

export async function importProgram(client: WindowProps['client'], target: string,
  origin: { eventId: string; eventVersion: string; revision?: string }, signal: AbortSignal): Promise<WindowState> {
  const { eventId, eventVersion } = origin
  if (!registrationId(eventId) || !registrationId(eventVersion) || eventId === target) throw new SourceChanged()
  const program = await client.manageRegistrationProgram(eventId, { action: 'query', eventVersion }, signal)
  signal.throwIfAborted()
  const { draft, revision } = program
  if (program.eventVersion !== eventVersion || !registrationId(revision) || !draft ||
      (origin.revision && revision !== origin.revision) || typeof draft.annual !== 'boolean' ||
      !draft.settings || !Array.isArray(draft.modules) || ('archived' in program && program.archived)) throw new SourceChanged()
  const base: Schedule = { eventId: target, draft,
    title: draft.settings.Layout?.find(row => row.Kind === 'heading')?.Text ?? '',
    opensAt: '', closesAt: '', endsAt: '', paused: draft.annual, testerIds: [], managerIds: [] }
  return { source: { kind: 'program', eventId, eventVersion, revision }, base, form: base }
}

export function matches(input: Schedule, result: Omit<Schedule, 'testerIds' | 'managerIds' | 'draft'>) {
  return input.eventId === result.eventId && input.title === result.title && input.paused === result.paused &&
    Date.parse(input.opensAt) === Date.parse(result.opensAt) && Date.parse(input.closesAt) === Date.parse(result.closesAt) &&
    (input.startsAt === result.startsAt || !!input.startsAt && !!result.startsAt && Date.parse(input.startsAt) === Date.parse(result.startsAt)) &&
    Date.parse(input.endsAt) === Date.parse(result.endsAt)
}

export async function readWindow(api: WindowProps['api'], client: WindowProps['client'], source: Source,
  target: string, signal: AbortSignal): Promise<WindowState> {
  if (source.kind === 'preset') return preset(target)
  if (source.kind === 'program') return importProgram(client, target, source, signal)
  const { kind } = source
  const { rows, window, globalAdmin } = await api.query({ eventId: source.eventId }, signal)
  signal.throwIfAborted()
  const found = rows.filter(row => row.eventId === source.eventId)
  const row = found[0]
  if (found.length !== 1 || !window || !matches(window, row) || window.eventVersion !== row.eventVersion ||
      !registrationId(row.eventId) || !registrationId(row.eventVersion) || typeof row.paused !== 'boolean' ||
      [row.controlVersion, row.authorityId, row.assignmentId].some(id => id !== undefined && !registrationId(id)) ||
      row.controlVersion !== source.controlVersion || row.paused !== source.paused ||
      row.eventVersion !== source.eventVersion || row.authorityId !== source.authorityId ||
      row.assignmentId !== source.assignmentId || row.globalAdmin !== source.globalAdmin ||
      row.eventAdmin !== source.eventAdmin || binding(row).annual !== source.annual ||
      ('controlVersion' in window && window.controlVersion !== row.controlVersion) ||
      ('authorityId' in window && window.authorityId !== row.authorityId) ||
      ('assignmentId' in window && window.assignmentId !== row.assignmentId) ||
      (source.annual !== undefined && source.annual !== window.draft?.annual) ||
      typeof window.draft?.annual !== 'boolean' || !validIds(window.testerIds) || !validIds(window.managerIds) ||
      ('archived' in row && row.archived) || ('archived' in window && window.archived)) throw new SourceChanged()
  const { title, opensAt, closesAt, startsAt, endsAt, testerIds } = window as Schedule
  const managerIds = window.draft.annual ? [] : window.managerIds
  if (kind === 'copy') {
    if (!canCopy(row) || globalAdmin === false || target === row.eventId) throw new SourceChanged()
    const base = { ...preset(target).base, title, opensAt, closesAt, startsAt, endsAt, testerIds, managerIds }
    return { source, base, form: base, copyFrom: row }
  }
  if (!canEdit(row) || target !== row.eventId) throw new SourceChanged()
  const base = { eventId: target, eventVersion: row.eventVersion, title, opensAt, closesAt, startsAt, endsAt,
    paused: row.paused, testerIds, managerIds, draft: window.draft }
  return { source, base, form: base }
}

function delta(base: string[], current: string[]): Delta {
  return { added: current.filter(id => !base.includes(id)), removed: base.filter(id => !current.includes(id)) }
}
export function rememberWindow({ source, base, form }: WindowState, interrupted = false): WindowDraft {
  const changes: WindowDraft['changes'] = {}
  for (const key of ['title', 'opensAt', 'closesAt', 'startsAt', 'endsAt'] as const) {
    if (source.kind === 'edit' && (key === 'title' || key === 'endsAt')) continue
    if (source.kind === 'preset' || form[key] !== base[key]) changes[key] = form[key]
  }
  if (!base.paused && form.paused) changes.paused = true
  return { source, target: form.eventId, changes, interrupted,
    testers: form.draft.annual ? delta(base.testerIds, form.testerIds) : undefined,
    managers: delta(base.managerIds, form.managerIds) }
}

function applyPeople(base: string[], { added, removed }: Delta) {
  const ids = [...base.filter(id => !removed.includes(id)), ...added.filter(id => !base.includes(id))]
  if (!validIds(ids)) throw new SourceChanged()
  return ids
}
export async function restoreWindow(api: WindowProps['api'], client: WindowProps['client'],
  draft: WindowDraft, signal: AbortSignal): Promise<WindowState> {
  const { source, target, testers, managers, changes } = draft
  if (source.kind !== 'edit') {
    const result = await api.query({}, signal)
    signal.throwIfAborted()
    if (result.rows.some(row => row.eventId === target) || result.window?.eventId === target ||
        result.cleanup?.some(row => row.eventId === target)) throw new SourceChanged('target')
  }
  const state = await readWindow(api, client, source, target, signal)
  const { base } = state
  if (base.draft.annual !== !!testers) throw new SourceChanged()
  return { ...state, form: { ...base, ...changes,
    testerIds: testers ? applyPeople(base.testerIds, testers) : base.testerIds,
    managerIds: base.draft.annual ? [] : applyPeople(base.managerIds, managers) } }
}
