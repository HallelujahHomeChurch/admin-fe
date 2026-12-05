import {useSyncExternalStore} from 'react'

// Match the admin shell's desktop breakpoint. Read again when a live update arrives.
const desktopQuery = '(min-width: 961px)'
export const isStudioDesktop = () => window.matchMedia?.(desktopQuery).matches ?? false

function subscribe(listener: () => void) {
  const media = window.matchMedia?.(desktopQuery)
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}

export function useDesktopStudio() {
  return useSyncExternalStore(subscribe, isStudioDesktop, () => false)
}
