import {useTicketDraft} from './ticket-draft'
import {registrationRefresh} from '@hallelujahhomechurch/operations-client'
import {temporaryReadFailure} from './annual-read'
import {monitorSummary,pauseRead} from './office-summary'
import {useOfficeCooldown} from './useOfficeCooldown'
import {useVisibleOffice} from './office-session'
import { useEffect, useEffectEvent, useRef } from 'react'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { AnnualEvent } from './annual-deadlines'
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

function retained(event:AnnualEvent|undefined,row:AnnualEvent){
  if(event&&(event.canViewOverseas===true)!==(row.canViewOverseas===true))return false
  if(event?.workingRosterEnabled===true&&row.workingRosterEnabled!==true)return false
  if(!event?.boundAnnualOffice)return true
  const flags=['boundAnnualOffice','ticketDeskEnabled','itineraryEnabled','ticketRegistrationEnabled',
    'canExportTickets','emergencyDetailEnabled'] as const
  return flags.every(key=>!event[key]||row[key]===true)
}

// Monitor only a visible protected result. Summary checks do not issue an
// office proof or read a roster. A new interaction never reuses an older check.
export function useOfficeAccess(api: WindowProps['api'], table: RosterScope | undefined,
  binding: Binding, denied: () => void, event?:AnnualEvent) {
  const drafts=useTicketDraft()
  return useSummaryAccess(api, table, row => !!table && Date.parse(table.until) > Date.now() &&
    stillReadable(row, table, binding)&&retained(event,row), limited=>{
      // The parent can unmount a purchase before the child's monitor runs.
      if(limited)drafts?.captureUnsent?.()
      else drafts?.clear()
      denied()
    })
}

// Basic review and room requests also contain names. They have no
// office proof or table expiry, and remain usable without a bound office.
export function useDeskAccess(api: WindowProps['api'], event: RegistrationWindowSummary | undefined,
  denied: (hidden: boolean, limited?:boolean) => void, requireLate=false) {
  const access = useSummaryAccess(api, event, row => !!event &&
    (!requireLate || "canManageLateRegistration" in row && row.canManageLateRegistration===true) &&
    retained(event,row) && row.eventVersion === event.eventVersion && row.paused === event.paused &&
    row.authorityId === event.authorityId && row.assignmentId === event.assignmentId &&
    (!('canExportTickets' in event && event.canExportTickets===true) || ('canExportTickets' in row && row.canExportTickets===true)) &&
    (!event.globalAdmin || row.globalAdmin === true) &&
    (event.globalAdmin || !event.eventAdmin || row.eventAdmin === true && !row.globalAdmin), limited => denied(false,limited))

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
  allowed: (row: RegistrationWindowSummary) => boolean, denied: (limited?:boolean) => void) {
  const visible=useVisibleOffice()
  const {waiting,stop}=useOfficeCooldown()
  const monitor = useRef<AbortController | null>(null)
  const interaction = useRef<AbortController | null>(null)
  // A new interaction can supersede a read, but cannot buy another five
  // seconds for unverified data. Reset only on success or scope teardown.
  const watchdog=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  function clearWatchdog(){
    clearTimeout(watchdog.current)
    watchdog.current=undefined
  }
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function cancelInteraction() {
    clearTimeout(debounce.current)
    interaction.current?.abort()
    interaction.current = null
  }
  function cancel() {
    clearWatchdog()
    cancelInteraction()
    monitor.current?.abort()
    monitor.current = null
  }

  function rejectAccess(limited=false) {
    cancel()
    denied(limited)
  }
  async function check(apply?: () => void) {
    if (!scope || !visible()) return
    if(waiting('summary'))return rejectAccess(true)
    if(apply)monitor.current?.abort()
    const request = new AbortController()
    if (apply) interaction.current = request
    else monitor.current = request
    watchdog.current??=setTimeout(rejectAccess,registrationRefresh.monitorMs)
    try {
      const read=()=>apply ? api.query({}, request.signal) : monitorSummary(api,request.signal)
      // A single retry shares the original five-second permission deadline.
      const {rows}=await read().catch(async error=>{
        if(!temporaryReadFailure(error)||error.retryAfter||error.retryAfterSeconds)throw error
        await pauseRead(300,request.signal)
        if(!visible()||waiting('summary'))throw error
        return read()
      })
      if (request.signal.aborted) return
      const matched = rows.filter(row => row.eventId === scope.eventId)
      if (!visible() || matched.length !== 1 || !allowed(matched[0])) {
        rejectAccess()
        return
      }
      clearWatchdog()
      apply?.()
    } catch(error) {
      if (!request.signal.aborted){rejectAccess(stop('summary',error))}
    } finally {
      if (monitor.current === request) monitor.current = null
      if (interaction.current === request) interaction.current = null
    }
  }

  const poll = useEffectEvent(() => {
    if (!monitor.current && !interaction.current) void check()
  })
  // Replacing the roster cannot reset a pending permission deadline.
  const scopeId=scope?.eventId
  useEffect(() => {
    if (!scopeId) return
    const timer = setInterval(poll, registrationRefresh.monitorMs)
    return () => {
      clearInterval(timer)
      cancel()
    }
  }, [scopeId, api])

  function verify(apply: () => void, delay = 0) {
    cancelInteraction()
    if (delay) debounce.current = setTimeout(() => void check(apply), delay)
    else void check(apply)
  }
  return { verify, cancel, cancelInteraction }
}
