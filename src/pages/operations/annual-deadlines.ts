import type { AnnualDeadlineCommand, AnnualDeadlineReview, AnnualDeadlines, RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'

export type AnnualEvent = RegistrationWindowSummary & {
  ticketDeskEnabled?: boolean
  canExportTickets?: boolean
}

export const cutoffs = ['closesAt','supplementUntil','stayChangeUntil'] as const
export type Cutoff = typeof cutoffs[number]
export type Times = AnnualDeadlines
export type Command = AnnualDeadlineCommand
export type Review = AnnualDeadlineReview

// Use microseconds for comparisons. Date alone discards the sub-millisecond
// portion of a timestamp received from PostgreSQL.
function instant(iso: string) {
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed) || !/(Z|[+-]\d\d:\d\d)$/.test(iso)) throw Error('invalid deadline')
  const fraction = /\.(\d+)/.exec(iso)?.[1] ?? ''
  if (fraction.length > 6) throw Error('invalid precision')
  return BigInt(parsed) * 1000n + BigInt(fraction.padEnd(6, '0').slice(3))
}
function same(a?: string,b?: string) {
  return a === b || (!!a && !!b && instant(a) === instant(b))
}
export function localTime(iso?: string, last = false) {
  if (!iso) return ''
  const t = instant(iso) - (last ? 1n : 0n)
  const local = new Date(Number(t/1000n)+28800000).toISOString()
  return last ? local.slice(0,19).replace('T',' ') : local.slice(0,19)
}
export function deadlinePlan(event: AnnualEvent, edits: Partial<Times>) {
  const times = {} as Times
  const changed: Cutoff[] = []
  const now = BigInt(Date.now())*1000n
  let previous = instant(event.opensAt)
  for (const key of cutoffs) {
    const before = event[key]
    const value = edits[key]
    // Keep the original ISO string byte for byte when a field is untouched.
    const next = value === undefined ? before : value && new Date(value + '+08:00').toISOString()
    if (!next) return
    const end = instant(next)
    if (end < previous || (key==='closesAt' && end===previous) || end > instant(event.endsAt)) return
    if (!same(before,next)) {
      if (end<=now || (before && instant(before)<=now) || (key==='stayChangeUntil' && event.stayLocked)) return
      if ((!before || end<instant(before)) && end<=now+60000000n) return
      changed.push(key)
    }
    times[key] = next
    previous = end
  }
  return {times,changed}
}
export function verifyReview(event: AnnualEvent, cmd: Command, changed: Cutoff[], result: Review) {
  return result.applied === (cmd.action==='setDeadlines') && result.eventId===cmd.eventId &&
    result.eventVersion===cmd.eventVersion && result.controlVersion===cmd.controlVersion &&
    result.stayLocked===event.stayLocked && same(result.endsAt,event.endsAt) &&
    Array.isArray(result.changed) && result.changed.length===changed.length &&
    changed.every(k=>result.changed.includes(k)) &&
    cutoffs.every(k=>same(result.previous[k],event[k]) && same(result[k],cmd[k]))
}

export function verifySaved(event: AnnualEvent, cmd: Command, row: AnnualEvent) {
  return row.eventId===event.eventId && row.eventVersion===event.eventVersion &&
    row.authorityId===event.authorityId &&
    (event.globalAdmin ? row.globalAdmin===true && row.canSetDeadlines===true :
      row.globalAdmin===false && row.eventAdmin===true && row.canSetBasicDeadlines===true &&
      !!event.assignmentId && row.assignmentId===event.assignmentId && cmd.assignmentId===event.assignmentId) &&
    !!row.controlVersion && row.controlVersion!==cmd.controlVersion &&
    row.stayLocked===event.stayLocked && row.paused===event.paused &&
    row.intakePaused===event.intakePaused && same(row.endsAt,event.endsAt) &&
    same(row.opensAt,event.opensAt) && cutoffs.every(k=>same(row[k],cmd[k]))
}
