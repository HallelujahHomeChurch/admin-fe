import {createPortal} from 'react-dom'
import {Send} from 'lucide-react'
import {AlertDialog, Button, IconButton} from '@hallelujahhomechurch/ui'
import {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import type {StatementNotificationBatch, StatementNotificationRequest} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {CmsApiError, type ContentItem} from '../../lib/cms-api'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {useLocale} from '../../preferences/locale-context'

export function StatementPublicationPanel({item, dirty, onUpdated, actionsContainer}: {actionsContainer?: HTMLElement | null; item: ContentItem; dirty: boolean; onUpdated: (item: ContentItem) => void}) {
  const {cmsApi, profile} = useAuth()
  const {messages} = useLocale()
  const canSend = hasPermission(profile, 'campaigns:send') || hasPermission(profile, 'cms:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const subject = item.translations.find((translation) => translation.locale === 'zh-Hant')?.title ?? item.translations[0]?.title ?? ''
  const request = useRef<StatementNotificationRequest | null>(null)
  const [batches, setBatches] = useState<StatementNotificationBatch[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflictId, setConflictId] = useState<string>()
  const [reload, setReload] = useState(0)
  const [clock, setClock] = useState(() => Date.parse(item.serverNow ?? new Date().toISOString()))
  useEffect(() => {
    const origin = Date.now()
    const server = Date.parse(item.serverNow ?? new Date().toISOString())
    setClock(server)
    const timer = setInterval(() => setClock(server + Date.now() - origin), 1000)
    return () => clearInterval(timer)
  }, [item.serverNow])
  const pending = item.status === 'publishing' || item.status === 'unpublishing'
  const published = item.status === 'published'
  useEffect(() => {
    request.current = null
    return startBoundedPolling({poll: async () => {
      const next = await cmsApi.listStatementNotifications(item.id)
      setBatches(next)
      return next.some((batch) => batch.status === 'pending')
    }, onError: () => setError(messages.statementOperationError), onTimeout: () => setError(messages.statementOperationError)})
  }, [cmsApi, item.id, item.version, reload, messages.statementOperationError])
  async function send() {
    if (busy || dirty || pending || published || !subject.trim()) return
    request.current ??= {requestId:crypto.randomUUID(),channels:['email','web_push'],subject,body:'哈利路亞家教會已發布最新內容，請至官網閱讀全文。'}
    setBusy(true); setError(''); setConflictId(undefined)
    try {
      onUpdated(await cmsApi.publishContent('news', item.id, item.version, request.current))
      request.current = null; setReload((value) => value + 1)
    } catch (error) {setConflictId(error instanceof CmsApiError ? error.contentId : undefined);setError(error instanceof CmsApiError && error.code === 'statement_window_conflict' ? messages.statementWindowConflict : error instanceof CmsApiError && error.code === 'summary_processing' ? messages.summaryPending : messages.statementOperationError)}
    finally {setBusy(false)}
  }
  async function endPopup() {
    setBusy(true); setError(''); setConflictId(undefined)
    try {onUpdated(await cmsApi.endStatementPopup(item.id, item.version))} catch {setError(messages.statementOperationError)} finally {setBusy(false)}
  }
  return <section className="content-publication-status page-stack">
    {item.kind === 'statement' && item.isPublished ? <a href={`https://www.alive.org.tw/zh-Hant/statements/${item.slug}`} target="_blank" rel="noreferrer">/{'zh-Hant'}/statements/{item.slug}</a> : null}
    {item.kind === 'statement' && canPublish && item.isPublished ? <AlertDialog trigger={<Button type="button" variant="secondary" isDisabled={dirty || pending || busy || !published || !item.publishedPopupEndsAt || clock >= Date.parse(item.publishedPopupEndsAt)}>{messages.statementEndNow}</Button>} title={messages.statementEndNow} description={messages.statementEndHint} confirmLabel={messages.statementEndNow} cancelLabel={messages.cancel} onConfirm={endPopup} /> : null}
    {canSend && canPublish && !published && actionsContainer ? createPortal(<AlertDialog trigger={<span title={messages.publish}><IconButton aria-label={messages.publish} icon={<Send size={16} aria-hidden="true" />} variant="secondary" isDisabled={busy || dirty || pending || !subject.trim()} /></span>} title={messages.publishContentTitle} description={messages.publishContentDescription} confirmLabel={messages.publish} cancelLabel={messages.cancel} onConfirm={send} />, actionsContainer) : null}
    {error ? <p className="form-error" role="alert">{error}{conflictId ? <> · <Link to={`/content/news/${encodeURIComponent(conflictId)}`} target="_blank">{messages.churchStatement}</Link></> : null}</p> : null}
    {batches.length ? <><h3>{messages.statementNotificationHistory}</h3><ul>{batches.map((batch)=><li key={batch.id}>{batch.channel} · {batch.status} · {batch.createdAt}{batch.campaign?.deliverySummary && typeof batch.campaign.deliverySummary === 'object' ? <p>{messages.statementDeliveryProgress}: {(['total', 'pending', 'submitted', 'sent', 'failed', 'suppressed'] as const).map((key) => {const count = (batch.campaign!.deliverySummary as Record<string, unknown>)[key]; return typeof count === 'number' ? count : '—'}).join(' / ')}</p> : null}{batch.campaignId ? <> · <Link to={`/campaigns/${batch.campaignId}`}>{batch.campaignId}</Link></> : null}</li>)}</ul></> : null}
  </section>
}
