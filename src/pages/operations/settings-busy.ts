import { createContext, useContext, useLayoutEffect, type Dispatch, type SetStateAction } from 'react'

export const SettingsRequests = createContext<Dispatch<SetStateAction<number>> | null>(null)

export function useSettingsRequest(busy: boolean) {
  const count = useContext(SettingsRequests)
  useLayoutEffect(() => {
    if (!count || !busy) return
    count(n => n + 1)
    return () => count(n => n - 1)
  }, [busy, count])
}
