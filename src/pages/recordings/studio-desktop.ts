import {useSyncExternalStore} from 'react'

// One viewport query drives both the room layout and the first live transition.
const desktopQuery = '(min-width: 900px)'
export const isStudioDesktop = () => window.matchMedia?.(desktopQuery).matches ?? false

function subscribe(listener: () => void) {
  const media = window.matchMedia?.(desktopQuery)
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}

export function useDesktopStudio() {
  return useSyncExternalStore(subscribe, isStudioDesktop, () => false)
}
