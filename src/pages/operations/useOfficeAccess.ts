import { useEffect, useEffectEvent, useRef } from 'react'
import type { RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { WindowProps } from './RegistrationWindows'
import type { OfficeTable } from './office-rows'

type Binding = { authorityId: string; assignmentId?: string }

function stillReadable(row: RegistrationWindowSummary, table: OfficeTable, binding: Binding) {
  if (row.eventVersion !== table.eventVersion || row.authorityId !== binding.authorityId ||
      row.paused !== false || row.officeTables !== true || !(row.liveCount > 0)) return false
  // A global manager may also be assigned. Operations binds the global
  // authority alone in that case, even after the extra assignment is removed.
  if (!binding.assignmentId) return row.globalAdmin === true && row.assignmentId === undefined
  return !row.globalAdmin && row.eventAdmin === true && row.assignmentId === binding.assignmentId
}

// Monitor only a visible protected result. Summary checks do not issue an
// office proof or read a roster. A new interaction never reuses an older check.
export function useOfficeAccess(api: WindowProps['api'], table: OfficeTable | undefined,
  binding: Binding, denied: () => void) {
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

  async function check(apply?: () => void) {
    if (!table || document.hidden) return
    const request = new AbortController()
    if (apply) interaction.current = request
    else monitor.current = request
    const timeout = setTimeout(() => {
      if (!request.signal.aborted) denied()
    }, 5000)
    request.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })
    try {
      const { rows } = await api.query({}, request.signal)
      if (request.signal.aborted) return
      const matched = rows.filter(row => row.eventId === table.eventId)
      if (document.hidden || Date.parse(table.until) <= Date.now() || matched.length !== 1 ||
          !stillReadable(matched[0], table, binding)) {
        denied()
        return
      }
      apply?.()
    } catch {
      if (!request.signal.aborted) denied()
    } finally {
      clearTimeout(timeout)
      if (monitor.current === request) monitor.current = null
      if (interaction.current === request) interaction.current = null
    }
  }

  const poll = useEffectEvent(() => {
    if (!monitor.current) void check()
  })
  useEffect(() => {
    if (!table) return
    const timer = setInterval(poll, 5000)
    return () => {
      clearInterval(timer)
      cancel()
    }
  }, [table, api, binding.authorityId, binding.assignmentId])

  function verify(apply: () => void, delay = 0) {
    cancelInteraction()
    if (delay) debounce.current = setTimeout(() => void check(apply), delay)
    else void check(apply)
  }
  return { verify, cancel, cancelInteraction }
}
