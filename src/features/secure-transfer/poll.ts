import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { hasCapability, routeCapabilities } from '../../lib/access-control'
import { transferPost } from './post'

type Snapshot<T> = { data?: T; last?: Date; failed?: boolean }

export function usePoll<T>(read: (signal: AbortSignal) => Promise<T>, interval: number, enabled = true) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> & { read?: typeof read }>({})
  useEffect(() => {
    if (!enabled) return
    let request: AbortController | undefined
    let timer: number | undefined
    let failures = 0
    function stop() {
      request?.abort()
      window.clearTimeout(timer)
    }
    async function refresh() {
      stop()
      if (document.hidden) return
      request = new AbortController()
      const { signal } = request
      try {
        const data = await read(signal)
        if (signal.aborted) return
        failures = 0
        setSnapshot({ read, data, last:new Date() })
      } catch {
        if (signal.aborted) return
        failures++
        setSnapshot(previous => ({ read, failed:true, last: previous.read === read ? previous.last : undefined }))
      }
      timer = window.setTimeout(refresh, Math.min(60000, interval * 2 ** failures))
    }
    void refresh()
    window.addEventListener('online',refresh)
    window.addEventListener('pageshow',refresh)
    window.addEventListener('pagehide',stop)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      stop()
      window.removeEventListener('online',refresh)
      window.removeEventListener('pageshow',refresh)
      window.removeEventListener('pagehide',stop)
      document.removeEventListener('visibilitychange',refresh)
    }
  }, [read, interval, enabled])
  return enabled && snapshot.read === read ? snapshot : {}
}

export function useReceiverId() {
  const { profile, status, authorizationStatus } = useAuth()
  return status === 'authenticated' && authorizationStatus === 'available' && hasCapability(profile, routeCapabilities['/secure'])
    ? profile?.id : undefined
}

export function useTransferCount() {
  const account = useReceiverId()
  const { getAccessToken } = useAuth()
  const read = useCallback(async (signal:AbortSignal) => {
    const { staffTransfers } = await import('@hallelujahhomechurch/operations-client/secure-transfer')
    if (!account || signal.aborted) throw Error()
    return staffTransfers(transferPost(getAccessToken),account).count(signal)
  }, [account,getAccessToken])
  return usePoll(read,30000,Boolean(account)).data
}
