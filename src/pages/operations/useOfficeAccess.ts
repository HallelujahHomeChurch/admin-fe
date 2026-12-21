import { useEffect, useEffectEvent, useRef } from 'react'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import type { OfficeTable } from './office-rows'

type RosterScope = Pick<OfficeTable,'eventId'|'eventVersion'|'until'>
type Binding = { authorityId: string; assignmentId?: string }

export function stillReadable(row: RegistrationWindowSummary, table: RosterScope, binding: Binding) {
  if (row.eventVersion !== table.eventVersion || row.authorityId !== binding.authorityId ||
      row.paused !== false || row.officeTables !== true || !(row.liveCount > 0)) return false
  // A global manager may also be assigned. Operations binds the global
  // authority alone in that case, even after the extra assignment is removed.
  if (!binding.assignmentId) return row.globalAdmin === true && row.assignmentId === undefined
  return !row.globalAdmin && row.eventAdmin === true && row.assignmentId === binding.assignmentId
}

// Monitor only a visible protected result. Summary checks do not issue an
// office proof or read a roster. A new interaction never reuses an older check.
export function useOfficeAccess(api: WindowProps['api'], table: RosterScope | undefined,
  binding: Binding, denied: () => void) {
  return useSummaryAccess(api, table, row => !!table && Date.parse(table.until) > Date.now() &&
    stillReadable(row, table, binding), denied)
}

// Basic review and room requests also contain names. They have no
// office proof or table expiry, and remain usable without a bound office.
export function useDeskAccess(api: WindowProps['api'], event: RegistrationWindowSummary | undefined,
  denied: (hidden: boolean) => void) {
  const access = useSummaryAccess(api, event, row => !!event &&
    row.eventVersion === event.eventVersion && row.paused === event.paused &&
    row.authorityId === event.authorityId && row.assignmentId === event.assignmentId &&
    (!('canExportTickets' in event && event.canExportTickets===true) || ('canExportTickets' in row && row.canExportTickets===true)) &&
    (!('ticketOperator' in event && event.ticketOperator===true) || ('ticketOperator' in row && row.ticketOperator===true)) &&
    (!event.globalAdmin || row.globalAdmin === true) &&
    (event.globalAdmin || !event.eventAdmin || row.eventAdmin === true && !row.globalAdmin), () => denied(false))

  const discard = useEffectEvent(() => {
    access.cancel()
    denied(true)
  })
  useEffect(() => {
    if (!event) return
    function leave() { discard() }
    function hide() { if (document.hidden) discard() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    hide()
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
    }
  }, [event])
  return access
}

function useSummaryAccess(api: WindowProps['api'], scope: {eventId: string} | undefined,
  allowed: (row: RegistrationWindowSummary) => boolean, denied: () => void) {
  const monitor = useRef<AbortController | null>(null)
  const interaction = useRef<AbortController | null>(null)
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function cancelInteraction() {
    clearTimeout(debounce.current)
    interaction.current?.abort()
    interaction.current = null
  }
  function cancel() {
    cancelInteraction()
    monitor.current?.abort()
    monitor.current = null
  }

  function rejectAccess() {
    cancel()
    denied()
  }
  async function check(apply?: () => void) {
    if (!scope || document.hidden) return
    const request = new AbortController()
    if (apply) interaction.current = request
    else monitor.current = request
    const timeout = setTimeout(() => {
      if (!request.signal.aborted) rejectAccess()
    }, 5000)
    request.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })
    try {
      const { rows } = await api.query({}, request.signal)
      if (request.signal.aborted) return
      const matched = rows.filter(row => row.eventId === scope.eventId)
      if (document.hidden || matched.length !== 1 || !allowed(matched[0])) {
        rejectAccess()
        return
      }
      apply?.()
    } catch {
      if (!request.signal.aborted) rejectAccess()
    } finally {
      clearTimeout(timeout)
      if (monitor.current === request) monitor.current = null
      if (interaction.current === request) interaction.current = null
    }
  }

  const poll = useEffectEvent(() => {
    if (!monitor.current && !interaction.current) void check()
  })
  useEffect(() => {
    if (!scope) return
    const timer = setInterval(poll, 5000)
    return () => {
      clearInterval(timer)
      cancel()
    }
  }, [scope, api])

  function verify(apply: () => void, delay = 0) {
    cancelInteraction()
    if (delay) debounce.current = setTimeout(() => void check(apply), delay)
    else void check(apply)
  }
  return { verify, cancel, cancelInteraction }
}
