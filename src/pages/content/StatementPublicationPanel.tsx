import {AlertDialog, Button, Field} from '@hallelujahhomechurch/ui'
import {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import type {StatementNotificationBatch, StatementNotificationRequest} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {CmsApiError, type ContentItem} from '../../lib/cms-api'
import {startBoundedPolling} from '../../lib/bounded-polling'
import {useLocale} from '../../preferences/locale-context'
import {taipeiInput} from './statement-time'

export function StatementPublicationPanel({item, dirty, onUpdated}: {item: ContentItem; dirty: boolean; onUpdated: (item: ContentItem) => void}) {
  const {cmsApi, profile} = useAuth()
  const {messages} = useLocale()
  const canSend = hasPermission(profile, 'campaigns:send') || hasPermission(profile, 'cms:write')
  const canPublish = hasPermission(profile, 'cms:publish')
  const [subject, setSubject] = useState('哈利路亞家教會聲明')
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
    if (dirty || pending || !subject.trim()) return
    request.current ??= {requestId:crypto.randomUUID(),channels:['email','web_push'],subject,body:'哈利路亞家教會已發布正式聲明，請至官網閱讀全文。'}
    setBusy(true); setError(''); setConflictId(undefined)
    try {
      if (published) await cmsApi.requestStatementNotification(item.id, item.version, item.publishedVersion ?? item.version, request.current)
      else onUpdated(await cmsApi.publishContent('news', item.id, item.version, request.current))
      request.current = null; setReload((value) => value + 1)
    } catch (error) {setConflictId(error instanceof CmsApiError ? error.contentId : undefined);setError(error instanceof CmsApiError && error.code === 'statement_window_conflict' ? messages.statementWindowConflict : messages.statementOperationError)}
    finally {setBusy(false)}
  }
  async function endPopup() {
    setBusy(true); setError(''); setConflictId(undefined)
    try {onUpdated(await cmsApi.endStatementPopup(item.id, item.version))} catch {setError(messages.statementOperationError)} finally {setBusy(false)}
  }
  const livePeriod = item.publishedPopupStartsAt && item.publishedPopupEndsAt ? `${taipeiInput(item.publishedPopupStartsAt)} — ${taipeiInput(item.publishedPopupEndsAt, true)} (Asia/Taipei)` : messages.statementNoPeriod
  const windowStatus = !item.isPublished || !item.publishedPopupStartsAt || !item.publishedPopupEndsAt ? messages.statementNoPeriod : clock < Date.parse(item.publishedPopupStartsAt) ? messages.statementScheduled : clock < Date.parse(item.publishedPopupEndsAt) ? messages.statementActive : messages.statementExpired
  return <section className="editor-section page-stack">
    <h2>{messages.churchStatement}</h2>
    <p>{messages.statementPublishedPeriod}: {livePeriod}{windowStatus !== messages.statementNoPeriod ? ` · ${windowStatus}` : ''}</p>
    {item.isPublished ? <a href={`https://www.alive.org.tw/zh-Hant/statements/${item.slug}`} target="_blank" rel="noreferrer">/{'zh-Hant'}/statements/{item.slug}</a> : null}
    {canPublish && item.isPublished ? <AlertDialog trigger={<Button type="button" variant="secondary" isDisabled={dirty || pending || busy || !published || !item.publishedPopupEndsAt || clock >= Date.parse(item.publishedPopupEndsAt)}>{messages.statementEndNow}</Button>} title={messages.statementEndNow} description={messages.statementEndHint} confirmLabel={messages.statementEndNow} cancelLabel={messages.cancel} onConfirm={endPopup} /> : null}
    <h3>{messages.statementNotifications}</h3><p className="form-hint">{messages.statementNotifyHint}</p>
    {!canSend ? <p>{messages.statementSendUnavailable}</p> : <fieldset disabled={busy || dirty || pending} className="page-stack">
      <Field label={messages.statementSubject} value={subject} onChange={(value) => {request.current = null;setSubject(value)}} />
      <AlertDialog trigger={<Button type="button" isDisabled={!subject.trim() || (!published && !canPublish)}>{published ? messages.statementSend : messages.statementPublishNotify}</Button>} title={published ? messages.statementSend : messages.statementPublishNotify} description={<><p>{subject}</p><p>{messages.statementNotifyHint}</p></>} confirmLabel={published ? messages.statementSend : messages.statementPublishNotify} cancelLabel={messages.cancel} onConfirm={send} />
    </fieldset>}
    {error ? <p className="form-error" role="alert">{error}{conflictId ? <> · <Link to={`/content/news/${encodeURIComponent(conflictId)}`} target="_blank">{messages.churchStatement}</Link></> : null}</p> : null}
    {batches.length ? <><h3>{messages.statementNotificationHistory}</h3><ul>{batches.map((batch)=><li key={batch.id}>{batch.channel} · {batch.status} · {batch.createdAt}{batch.campaign?.deliverySummary && typeof batch.campaign.deliverySummary === 'object' ? <p>{messages.statementDeliveryProgress}: {(['total', 'pending', 'submitted', 'sent', 'failed', 'suppressed'] as const).map((key) => {const count = (batch.campaign!.deliverySummary as Record<string, unknown>)[key]; return typeof count === 'number' ? count : '—'}).join(' / ')}</p> : null}{batch.campaignId ? <> · <Link to={`/campaigns/${batch.campaignId}`}>{batch.campaignId}</Link></> : null}</li>)}</ul></> : null}
  </section>
}
