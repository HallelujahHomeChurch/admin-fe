import { Button } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import type { AdminApi, DSRNotificationHistory } from '../lib/api'
import { dsrEventLabel, dsrText } from './dsr-guidance'

export function DSRNotificationHistoryPanel({ api, requestID, locale }: { api: Pick<AdminApi, 'listDSRNotificationHistory'>; requestID: string; locale: string }) {
 const text = dsrText(locale)
 const [items, setItems] = useState<DSRNotificationHistory[] | null>(null)
 const [cursor, setCursor] = useState<string>()
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState(false)
 async function load() {
  if (busy) return
  setBusy(true); setError(false)
  try {
   const page = await api.listDSRNotificationHistory(requestID, cursor)
   setItems(previous => [...(previous ?? []), ...page.notifications]); setCursor(page.next_cursor)
  } catch { setError(true) } finally { setBusy(false) }
 }
 return <details aria-busy={busy} className="dsr-notifications" onToggle={event => { if (event.currentTarget.open && items === null) void load() }}>
  <summary>{text.previousNotifications}</summary>
  <p>{text.replacedNotification}</p>
  {items?.length === 0 && !error ? <p>{text.noPreviousNotifications}</p> : null}
  <ul>{items?.map(item => <li key={item.id}>
   <strong>{dsrEventLabel(locale, item.event)}</strong>
   <p>{item.case_version ? <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(locale)}</time> : text.roundUnverified}</p>
   <p>{item.delivery_state ? text.deliveryStates[item.delivery_state] : text.deliveryUnverified}</p>
   {item.last_checked_at ? <p>{text.lastStatusCheck}: <time dateTime={item.last_checked_at}>{new Date(item.last_checked_at).toLocaleString(locale)}</time></p> : null}
   {item.check_failed ? <p>{text.statusCheckFailed}</p> : null}
  </li>)}</ul>
  {error ? <p role="alert">{text.historyError}</p> : null}
  {error || cursor ? <Button isPending={busy} onPress={() => void load()}>{error ? (locale === 'en' ? 'Retry' : locale === 'zh-Hans' ? '重试' : '重試') : text.loadMore}</Button> : null}
 </details>
}
