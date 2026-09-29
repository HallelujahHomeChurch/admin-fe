/* oxlint-disable react/only-export-components */
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowUpRight, PanelTopOpen } from 'lucide-react'

import { useLocale } from '../preferences/locale-context'

const dismissalKey = 'hhc:admin:line-browser-notice:dismissed'
let dismissedWithoutStorage = false

export const isLineBrowser = (userAgent: string) => /\bLINE\/\d/i.test(userAgent)

export function shouldOfferLineNotice(): boolean {
  if (!isLineBrowser(navigator.userAgent) || dismissedWithoutStorage) return false
  try { return sessionStorage.getItem(dismissalKey) !== '1' } catch { return true }
}

export function externalBrowserHref(path: string, origin: string): string {
  const url = new URL(path, origin)
  url.searchParams.set('openExternalBrowser', '1')
  return url.href
}

export function LineBrowserNotice({ targetPath, onDismiss }: { targetPath?: string; onDismiss?: () => void }) {
  const location = useLocation()
  const { messages } = useLocale()
  const [dismissed, setDismissed] = useState(() => !shouldOfferLineNotice())
  if (dismissed || location.pathname === '/oauth/callback') return null

  const path = targetPath ?? `${location.pathname}${location.search}${location.hash}`
  function close() {
    setDismissed(true)
    try { sessionStorage.setItem(dismissalKey, '1') } catch { dismissedWithoutStorage = true }
    onDismiss?.()
  }

  return <aside className="line-browser-notice" aria-label={messages.lineBrowserRegion}>
    <div className="line-browser-notice__content">
      <span className="line-browser-notice__icon" aria-hidden="true"><PanelTopOpen size={21} /></span>
      <div className="line-browser-notice__copy"><strong>{messages.lineBrowserTitle}</strong><p>{messages.lineBrowserDescription}</p></div>
      <button className="line-browser-notice__close" type="button" onClick={close} aria-label={messages.lineBrowserClose}>×</button>
      <a className="line-browser-notice__action" href={externalBrowserHref(path, window.location.origin)}>{messages.lineBrowserOpen}<ArrowUpRight size={17} aria-hidden="true" /></a>
      <span className="line-browser-notice__manual">{messages.lineBrowserManual}</span>
    </div>
  </aside>
}
