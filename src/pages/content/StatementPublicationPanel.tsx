import {createPortal} from 'react-dom'
import {Eye, Send} from 'lucide-react'
import {AlertDialog, Button} from '@hallelujahhomechurch/ui'
import {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import type {StatementNotificationRequest} from '@hallelujahhomechurch/hhc-web-client'
import {useAuth} from '../../auth/auth-context'
import {hasPermission} from '../../lib/access-control'
import {CmsApiError, type ContentItem} from '../../lib/cms-api'
import {useLocale} from '../../preferences/locale-context'

export function StatementPublicationPanel({item, dirty, onUpdated, actionsContainer}: {actionsContainer?: HTMLElement | null; item: ContentItem; dirty: boolean; onUpdated: (item: ContentItem) => void}) {
  const {cmsApi, profile} = useAuth()
  const {messages} = useLocale()
  const canSend = hasPermission(profile, 'campaigns:send') || hasPermission(profile, 'cms:news:write')
  const canPublish = hasPermission(profile, 'cms:news:publish')
  const subject = item.translations.find((translation) => translation.locale === 'zh-Hant')?.title ?? item.translations[0]?.title ?? ''
  const request = useRef<StatementNotificationRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflictId, setConflictId] = useState<string>()
  const pending = item.status === 'publishing' || item.status === 'unpublishing'
  const published = item.status === 'published'
  useEffect(() => {
    request.current = null
  }, [item.id, item.version])
  async function send() {
    if (busy || dirty || pending || published || !subject.trim()) return
    request.current ??= {requestId:crypto.randomUUID(),channels:['email','web_push'],subject,body:'哈利路亞家教會已發布最新內容，請至官網閱讀全文。'}
    setBusy(true); setError(''); setConflictId(undefined)
    try {
      onUpdated(await cmsApi.publishContent('news', item.id, item.version, request.current))
      request.current = null
    } catch (error) {setConflictId(error instanceof CmsApiError ? error.contentId : undefined);setError(error instanceof CmsApiError && error.code === 'statement_window_conflict' ? messages.statementWindowConflict : error instanceof CmsApiError && error.code === 'summary_processing' ? messages.summaryPending : messages.statementOperationError)}
    finally {setBusy(false)}
  }
  return <section className="content-publication-status page-stack">
    {item.kind === 'statement' && item.isPublished ? <a href={`https://www.alive.org.tw/zh-Hant/statements/${item.slug}`} target="_blank" rel="noreferrer" className="hhc-button hhc-button--secondary hhc-button--md w-fit"><Eye size={16} aria-hidden="true" />{messages.frontSite}</a> : null}
    {canSend && canPublish && !published && actionsContainer ? createPortal(<AlertDialog trigger={<Button aria-label={messages.publish} className="mobile-icon-action" variant="secondary" isDisabled={busy || dirty || pending || !subject.trim()}><Send size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.publish}</span></Button>} title={messages.publishContentTitle} description={messages.publishContentDescription} confirmLabel={messages.publish} cancelLabel={messages.cancel} onConfirm={send} />, actionsContainer) : null}
    {error ? <p className="form-error" role="alert">{error}{conflictId ? <> · <Link to={`/content/news/${encodeURIComponent(conflictId)}`} target="_blank">{messages.churchStatement}</Link></> : null}</p> : null}
  </section>
}
