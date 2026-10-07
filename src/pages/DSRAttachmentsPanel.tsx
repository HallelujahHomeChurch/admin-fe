import { Button, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AdminApi, DSRAttachment, DSRRequest } from '../lib/api'
import { dsrText, dsrChecklistText } from './dsr-guidance'

type AttachmentApi = Pick<AdminApi, 'listDSRAttachments' | 'uploadDSRAttachment' | 'approveDSRAttachment' | 'discardDSRAttachment'>
type Mutate = (action: () => Promise<unknown>) => Promise<boolean>

export function DSRAttachmentsPanel({ api, request, locale, canManage, mutate, onApprovedChange, onDirtyChange }: { onDirtyChange?: (key: string, dirty: boolean) => void; onApprovedChange?: (approved: boolean) => void; api: AttachmentApi; request: DSRRequest; locale: string; canManage: boolean; mutate: Mutate }) {
  const t = dsrText(locale)
  const [attachments, setAttachments] = useState<DSRAttachment[]>([])
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => { onDirtyChange?.('upload', file !== null) }, [file, onDirtyChange])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const canEdit = canManage && request.status === 'processing' && !request.information_requested && request.executions?.some(execution => execution.owner === 'website_manual' && execution.action === 'export' && execution.status === 'manual')
  const load = useCallback(async (signal?: AbortSignal) => {
    const value = await api.listDSRAttachments(request.id, signal)
    if (!signal?.aborted) { setAttachments(value); onApprovedChange?.(value.some(item => item.status === 'approved' && item.scan_status === 'clean' && Date.parse(item.expires_at) > Date.now())) }
  }, [api, request.id, onApprovedChange])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch(() => { if (!controller.signal.aborted) setError(t.attachmentLoadFailed) })
    return () => controller.abort()
  }, [load, request, t.attachmentLoadFailed])

  async function update(action: () => Promise<unknown>, afterSuccess?: () => void) {
    if (busy) return
    setBusy(true); setError('')
    try {
      if (await mutate(action)) { afterSuccess?.(); await load() }
    } catch { setError(t.attachmentFailed) }
    finally { setBusy(false) }
  }

  return <section className="dsr-attachments" aria-label={t.attachments}>
    <header><h3>{t.attachments}</h3><Button size="sm" variant="ghost" isPending={busy} onPress={() => { setError(''); void load().catch(() => setError(t.attachmentLoadFailed)) }}>{t.refreshAttachments}</Button></header>
    {error ? <p role="alert" className="error-notice">{error}</p> : null}
    {canEdit ? <form className="form-stack" onSubmit={event => {
      event.preventDefault()
      if (!file || busy || attachments.length >= 4) return
      void update(() => api.uploadDSRAttachment(request.id, request.version, file), () => { setFile(null); if (fileInput.current) fileInput.current.value = '' })
    }}>
      <p>{t.uploadHelp}</p>
      <label>{t.zip}<input ref={fileInput} type="file" accept=".zip,application/zip" disabled={busy || attachments.length >= 4} onChange={event => {
        const next = event.target.files?.[0] ?? null
        if (next && (!/\.zip$/i.test(next.name) || next.size === 0 || next.size > 10 * 1024 * 1024)) { setFile(null); setError(t.invalidZip); return }
        setFile(next); setError('')
      }} /></label>
      {attachments.length >= 4 ? <p>{t.attachmentLimit}</p> : null}
      <Button type="submit" isPending={busy} isDisabled={!file || attachments.length >= 4}>{t.uploadZip}</Button>
    </form> : null}
    {!attachments.length ? <p>{t.noAttachments}</p> : <ul>{attachments.map(attachment => <AttachmentReview onDirtyChange={dirty => onDirtyChange?.(attachment.id, dirty)} key={attachment.id} attachment={attachment} request={request} locale={locale} canEdit={Boolean(canEdit)} busy={busy} approve={scope => update(() => api.approveDSRAttachment(request.id, attachment.id, request.version, scope))} discard={() => update(() => api.discardDSRAttachment(request.id, attachment.id, request.version))} />)}</ul>}
  </section>
}

function AttachmentReview({ attachment, locale, canEdit, busy, approve, discard, onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void; attachment: DSRAttachment; request: DSRRequest; locale: string; canEdit: boolean; busy: boolean; approve: (scope: string) => Promise<void>; discard: () => Promise<void> }) {
  const listener = useRef(onDirtyChange)
  useEffect(() => { listener.current = onDirtyChange }, [onDirtyChange])
  useEffect(() => () => listener.current?.(false), [])
  const t = dsrText(locale)
  const [scope, setScope] = useState(attachment.review_scope ?? '')
  const [reviewed, setReviewed] = useState(false)
  const dirty = attachment.status === 'uploaded' && (scope !== (attachment.review_scope ?? '') || reviewed)
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  const expired = Date.parse(attachment.expires_at) <= Date.now()
  const clean = attachment.scan_status === 'clean'
  const scanLabel = clean ? t.scanClean : !attachment.scan_status ? t.scanUnknown : ['pending', 'queued', 'scanning'].includes(attachment.scan_status) ? t.scanPending : t.scanBlocked
  return <li>
    <StatusBadge tone={attachment.status === 'approved' && !expired ? 'success' : 'warning'}>{t.attachmentStatuses[attachment.status as keyof typeof t.attachmentStatuses] ?? t.otherReason}</StatusBadge>
    <p>{scanLabel}</p>
    <dl className="data-request-facts"><div><dt>{t.uploader}</dt><dd>{attachment.uploader_id ?? t.unavailable}</dd></div><div><dt>{t.expires}</dt><dd><time dateTime={attachment.expires_at}>{new Date(attachment.expires_at).toLocaleString(locale)}</time></dd></div><div className="dsr-checksum"><dt>{t.checksum}</dt><dd><code>{attachment.checksum}</code></dd></div>{attachment.reviewer_id ? <div><dt>{t.reviewer}</dt><dd>{attachment.reviewer_id}</dd></div> : null}</dl>
    {attachment.status === 'approved' && clean && !expired ? <label>{dsrChecklistText(locale).evidence}<input readOnly value={`supplements/${attachment.id}.zip`} onFocus={event => event.currentTarget.select()} /></label> : null}
    {attachment.review_scope ? <p>{t.scope}: {attachment.review_scope}</p> : null}
    {expired ? <p className="error-notice">{t.attachmentExpired}</p> : null}
    {canEdit ? <>
      {attachment.status === 'uploaded' && !expired ? <form className="form-stack" onSubmit={event => { event.preventDefault(); if (clean && reviewed && scope.trim() && !busy) void approve(scope.trim()) }}>
        <label>{t.scope}<textarea value={scope} maxLength={4000} rows={3} required onChange={event => setScope(event.target.value)} /></label>
        <label className="dsr-review-attestation"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />{t.originalReviewed}</label>
        <Button type="submit" isPending={busy} isDisabled={!clean || !reviewed || !scope.trim()}>{t.approveAttachment}</Button>
      </form> : null}
      <Button variant="danger" size="sm" isPending={busy} onPress={() => void discard()}>{t.discardAttachment}</Button>
    </> : null}
  </li>
}
