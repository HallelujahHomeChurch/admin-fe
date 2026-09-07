import {AlertDialog, Button, Field} from '@hallelujahhomechurch/ui'
import {useEffect, useState} from 'react'
import {Link} from 'react-router-dom'
import type {StatementNotificationBatch, StatementNotificationPreview, StatementNotificationRequest} from '@hallelujahhomechurch/hhc-web-client'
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
  const [preview, setPreview] = useState<{value: StatementNotificationPreview; request: StatementNotificationRequest} | null>(null)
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
    setPreview(null)
    return startBoundedPolling({poll: async () => {
      const next = await cmsApi.listStatementNotifications(item.id)
      setBatches(next)
      return next.some((batch) => batch.status === 'pending')
    }, onError: () => setError(messages.statementOperationError), onTimeout: () => setError(messages.statementOperationError)})
  }, [cmsApi, item.id, item.version, reload, messages.statementOperationError])
  function edit(action: () => void) {setPreview(null); action()}
  async function prepare() {
    setBusy(true);setError('')
    const request: StatementNotificationRequest = {requestId: crypto.randomUUID(), channels:['email','web_push'], subject, body:'哈利路亞家教會已發布正式聲明，請至官網閱讀全文。'}
    try {setPreview({value: await cmsApi.previewStatementNotification(item.id, request), request})}
    catch {setError(messages.statementOperationError)} finally {setBusy(false)}
  }
  async function send() {
    if (!preview || dirty || pending) return
    setBusy(true); setError(''); setConflictId(undefined)
    try {
      if (published) await cmsApi.requestStatementNotification(item.id, item.version, item.publishedVersion ?? item.version, preview.request)
      else onUpdated(await cmsApi.publishContent('news', item.id, item.version, preview.request))
      setPreview(null); setReload((value) => value + 1)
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
      <Field label={messages.statementSubject} value={subject} onChange={(value) => edit(() => setSubject(value))} />
      <Button type="button" variant="secondary" isDisabled={!subject.trim()} onPress={prepare}>{messages.statementPreview}</Button>
      {preview ? <div className="page-stack"><strong>{preview.value.subject}</strong><p style={{whiteSpace:'pre-wrap'}}>{preview.value.body}</p><p>{preview.value.href}</p><p>{item.translations.map((translation) => translation.locale).join(', ')}</p><p>{taipeiInput(item.popupStartsAt)} — {taipeiInput(item.popupEndsAt, true)} (Asia/Taipei)</p>{Object.entries(preview.value.eligibleCounts).map(([channel,count])=><p key={channel}>{channel}: {messages.statementPendingCount} {count}</p>)}<AlertDialog trigger={<Button type="button" isDisabled={!published && !canPublish}>{published ? messages.statementSend : messages.statementPublishNotify}</Button>} title={published ? messages.statementSend : messages.statementPublishNotify} description={messages.statementNotifyHint} confirmLabel={messages.statementSend} cancelLabel={messages.cancel} onConfirm={send} /></div> : <p className="form-hint">{messages.statementPreviewRequired}</p>}
    </fieldset>}
    {error ? <p className="form-error" role="alert">{error}{conflictId ? <> · <Link to={`/content/news/${encodeURIComponent(conflictId)}`} target="_blank">{messages.churchStatement}</Link></> : null}</p> : null}
    {batches.length ? <><h3>{messages.statementNotificationHistory}</h3><ul>{batches.map((batch)=><li key={batch.id}>{batch.channel} · {batch.status} · {batch.createdAt}{batch.campaign?.deliverySummary && typeof batch.campaign.deliverySummary === 'object' ? <p>{messages.statementDeliveryProgress}: {(['total', 'pending', 'submitted', 'sent', 'failed', 'suppressed'] as const).map((key) => {const count = (batch.campaign!.deliverySummary as Record<string, unknown>)[key]; return typeof count === 'number' ? count : '—'}).join(' / ')}</p> : null}{batch.campaignId ? <> · <Link to={`/campaigns/${batch.campaignId}`}>{batch.campaignId}</Link></> : null}</li>)}</ul></> : null}
  </section>
}
