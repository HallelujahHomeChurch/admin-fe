import { useLayoutEffect, useMemo, useRef } from 'react'
import { useAuth } from '../auth/auth-context'
import { createLineHarnessApi } from './line-harness-api'

// Both callers are keyed by account. An old 401 must never replay its mutation
// with a token obtained after the user switches account or leaves the workspace.
export function useLineHarnessApi() {
  const { getAccessToken, refreshAccessToken } = useAuth()
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  return useMemo(() => createLineHarnessApi({
    getAccessToken: () => mounted.current ? getAccessToken() : null,
    refreshAccessToken: async rejected => {
      if (!mounted.current) return null
      const token = await refreshAccessToken(rejected)
      return mounted.current ? token : null
    },
  }), [getAccessToken, refreshAccessToken])
}
