import { AlertDialog } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'

import { useLocale } from '../preferences/locale-context'
import { useReleaseHold } from './use-release-hold'

/** Use once per route; include nested editor drafts in dirty. */
export function useUnsavedChanges(dirty: boolean, busy = false) {
  useReleaseHold(dirty || busy)
  const { messages } = useLocale()
  const allowNextNavigation = useRef(false)
  const [pending, setPending] = useState<{ action: () => void } | null>(null)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (allowNextNavigation.current) {
      allowNextNavigation.current = false
      return false
    }
    return (dirty || busy) && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search || currentLocation.hash !== nextLocation.hash)
  })

  useEffect(() => {
    if (busy && blocker.state === 'blocked') blocker.reset()
  }, [busy, blocker])

  useEffect(() => {
    if (!dirty && !busy) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, busy])

  function allowNavigation(action: () => void) {
    allowNextNavigation.current = true
    try { action() } finally { allowNextNavigation.current = false }
  }

  function confirmDiscard(action: () => void, hasChanges = dirty) {
    if (busy) return
    if (hasChanges) setPending({ action })
    else action()
  }

  function cancel() {
    setPending(null)
    if (blocker.state === 'blocked') blocker.reset()
  }

  const dialog = <AlertDialog
    isOpen={!busy && (blocker.state === 'blocked' || pending !== null)}
    onOpenChange={(open) => { if (!open) cancel() }}
    title={messages.discardChangesTitle}
    description={messages.unsavedChangesDescription}
    confirmLabel={messages.discardChanges}
    cancelLabel={messages.keepEditing}
    confirmVariant="danger"
    onConfirm={() => {
      if (busy) return
      const action = pending?.action
      setPending(null)
      if (blocker.state === 'blocked') blocker.proceed()
      else if (action) allowNavigation(action)
    }}
  />

  return { dialog, confirmDiscard, allowNavigation }
}
