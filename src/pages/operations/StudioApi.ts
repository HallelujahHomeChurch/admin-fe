import type { RegistrationWindowSummary as Summary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import { checkForm, type Form } from './StudioForms'
import { registrationId } from './registration-receipts'

// Compatibility during the SDK rollout. Only the SDK can provide transport.
type Windows = WindowProps['api']
type Scope = { eventId: string; eventVersion: string; authorityId: string }
type Answer = { Question: string; Values: string[] }
type StudioMethod = (body: Scope & {
  action: 'query' | 'save' | 'preview' | 'publish' | 'answers'
  expectedRevision?: string; form?: Form; previewId?: string; includeExisting?: boolean; page?: number
}, signal?: AbortSignal) => Promise<{
  eventId: string; revision: string; draft?: Form; published?: Form; version?: string
  includeExisting?: boolean; publishLocked?: boolean; previewId?: string; affectedPeople?: number; affectedEntries?: number
  total?: number; answers?: {
    entryId: string; version: string; form: Form; positions: number[]; common: Answer[]; people: Answer[][]
  }[]
}>
export type StudioApi = Windows extends { manageRegistrationWindowFormStudio: unknown } ? Windows :
  Windows & { manageRegistrationWindowFormStudio: StudioMethod }
export type Result = Awaited<ReturnType<StudioApi['manageRegistrationWindowFormStudio']>>
export type Row = NonNullable<Result['answers']>[number]
export function hasStudio(api: Windows): api is StudioApi {
  return 'manageRegistrationWindowFormStudio' in api && typeof api.manageRegistrationWindowFormStudio === 'function'
}
export function eligible(event: Summary): event is Summary & Scope {
  return event.globalAdmin === true && !event.assignmentId && event.paused === false &&
    registrationId(event.authorityId) && registrationId(event.eventId) && registrationId(event.eventVersion)
}
export function scope(event: Summary & Scope) {
  const { eventId, eventVersion, authorityId } = event
  return { eventId, eventVersion, authorityId }
}
const count = (n?: number) => Number.isSafeInteger(n) && n! >= 0
export function validate(result: Result, event: Pick<Summary, "eventId">) {
  if (result.eventId !== event.eventId || !registrationId(result.revision)) throw Error()
  if (result.publishLocked != null && typeof result.publishLocked !== 'boolean') throw Error()
  if (result.published) checkForm(result.published)
  if (result.draft) checkForm(result.draft)
}
export function checkPreview(result: Result, revision: string, existing: boolean) {
  if (!registrationId(result.previewId) || result.revision !== revision || result.includeExisting !== existing ||
    !count(result.affectedPeople) || !count(result.affectedEntries) ||
    (!existing && (result.affectedPeople || result.affectedEntries))) throw Error()
}
export function checkAnswers(result: Result, page: number) {
  const rows = result.answers
  if (!count(result.total) || !Array.isArray(rows) || rows.length > 20 ||
    rows.length !== Math.min(20, Math.max(0, result.total! - (page - 1) * 20))) throw Error()
  for (const r of rows) {
    checkForm(r.form)
    if (!registrationId(r.entryId) || !registrationId(r.version) || !Array.isArray(r.common) ||
      !Array.isArray(r.people) || !Array.isArray(r.positions) || r.positions.length !== r.people.length ||
      r.people.some(a => !Array.isArray(a))) throw Error()
    const ids = new Set(r.form.Pages.flatMap(p => p.Questions.map(q => q.ID)))
    for (const a of [...r.common, ...r.people.flat()]) {
      if (!ids.has(a.Question) || !Array.isArray(a.Values) || a.Values.some(v => typeof v !== 'string')) throw Error()
    }
  }
}
