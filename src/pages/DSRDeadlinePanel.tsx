import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type {
  DSRRequest,
  DSRDeadlinePreview,
  DSRDeadlineConfirmation,
  DSRDeadlineExtensionInput,
} from '../lib/api'
import { tw2s } from '../lib/zh-hans'

const en = {
  title: 'Decision deadline',
  review: 'Review receipt and deadline',
  off: 'Deadline automation is not enabled. Receipt and policy approval still need review.',
  help: 'Use the actual receipt evidence. This records a deadline, not a decision or completed work.',
  receipt: 'Actual receipt (your local time)',
  source: 'Receipt source',
  choose: 'Choose a source',
  email: 'Email',
  offline: 'Paper or other offline receipt',
  evidence: 'Private receipt evidence reference',
  preview: 'Preview deadline',
  confirm: 'I verified the receipt evidence and preview.',
  save: 'Save verified deadline',
  dialog: 'Confirm deadline',
  cancel: 'Cancel',
  stale: 'The case changed. Preview again before confirming; your draft is preserved.',
  error: 'Preview unavailable. Check the receipt and policy; no deadline was changed.',
  original: 'Original deadline',
  maximum: 'Maximum extension deadline',
  extend: 'Extend decision deadline',
  newDue: 'New deadline (your local time)',
  reason: 'Public extension reason',
  external: 'Written notice evidence reference',
  notice:
    'One extension only. Portal cases queue a notice and publish the reason in the authenticated case history. External cases require evidence of written notice. This does not complete the request.',
  approveExtension: 'I reviewed the reason, deadline and notification consequences.',
  extendDialog: 'Confirm extension',
  saved: 'Recorded extension',
  policy: 'Policy',
  failed: 'The operation did not complete. Reload the latest case before trying again.',
}
const zh = {
  title: '准駁期限',
  review: '核對收件與期限',
  off: '期限自動化尚未啟用，仍需核對收件證據與核定政策。',
  help: '請以實際收件證據為準。這只記錄期限，不表示已作成決定或完成處理。',
  receipt: '實際收件時間（目前裝置時區）',
  source: '收件來源',
  choose: '請選擇來源',
  email: '電子郵件',
  offline: '紙本或其他離線收件',
  evidence: '收件證據的受限參照',
  preview: '預覽期限',
  confirm: '我已核對實際收件證據與預覽結果。',
  save: '保存核對後期限',
  dialog: '確認期限',
  cancel: '取消',
  stale: '案件已變更，請重新預覽再確認；草稿已保留。',
  error: '無法預覽，請核對收件時間與政策；尚未變更期限。',
  original: '原准駁期限',
  maximum: '最晚可展延至',
  extend: '展延准駁期限',
  newDue: '新期限（目前裝置時區）',
  reason: '向本人說明的展延理由',
  external: '已書面通知的證據參照',
  notice:
    '每案限展延一次。帳號案件會排入通知，並在登入後的案件歷程公開理由；外部案件需留存書面通知證據。這不代表完成申請。',
  approveExtension: '我已核對公開理由、新期限與通知方式。',
  extendDialog: '確認展延',
  saved: '已記錄展延',
  policy: '政策版本',
  failed: '操作尚未完成。請重新載入最新案件後再試。',
}
function deadlineText(locale: string) {
  return locale === 'en'
    ? en
    : locale === 'zh-Hans'
      ? (Object.fromEntries(Object.entries(zh).map(([k, v]) => [k, tw2s(v)])) as typeof zh)
      : zh
}
function localInput(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function DSRDeadlinePanel({
  request,
  locale,
  canManage,
  onPreview,
  onConfirm,
  onExtend,
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void
  request: DSRRequest
  locale: string
  canManage: boolean
  onPreview: (version: number, received?: string) => Promise<DSRDeadlinePreview>
  onConfirm: (input: DSRDeadlineConfirmation) => Promise<boolean>
  onExtend: (input: DSRDeadlineExtensionInput) => Promise<boolean>
}) {
  const listener = useRef(onDirtyChange)
  useEffect(() => { listener.current = onDirtyChange }, [onDirtyChange])
  useEffect(() => () => listener.current?.(false), [])
  const t = deadlineText(locale),
    format = (v: string) => new Date(v).toLocaleString(locale)
  const [receipt, setReceipt] = useState(''),
    [source, setSource] = useState(''),
    [evidence, setEvidence] = useState(''),
    [preview, setPreview] = useState<DSRDeadlinePreview | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [newDue, setNewDue] = useState(localInput(request.deadline?.maximum_due_at)),
    [reason, setReason] = useState(''),
    [external, setExternal] = useState(''),
    [extensionVersion, setExtensionVersion] = useState<number | null>(null)
  const maximumDue = localInput(request.deadline?.maximum_due_at)
  const dueBaseline = useRef(maximumDue)
  const [dueEdited, setDueEdited] = useState(false)
  useEffect(() => {
    dueBaseline.current = maximumDue
    if (!dueEdited) setNewDue(maximumDue)
  }, [maximumDue, dueEdited])
  const dirty = Boolean(receipt || source || evidence || confirmed || reason || external || extensionVersion !== null || dueEdited && newDue !== maximumDue)
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  const generation = useRef(0)
  useEffect(
    () => () => {
      generation.current++
    },
    [request.id, request.version],
  )
  const editable =
    canManage &&
    request.deadline_policy_enabled &&
    !request.decision_at &&
    !['completed', 'rejected', 'cancelled'].includes(request.status)
  const stale =
    preview !== null && (preview.version !== request.version || preview.request_id !== request.id)
  const inputSource = request.received_at ? request.received_source : source
  const receiptValid =
    !!request.received_at ||
    (Number.isFinite(new Date(receipt).getTime()) && ['email', 'offline'].includes(source))
  const valid = editable && preview && !stale && confirmed && !!evidence.trim() && !!inputSource
  function invalidate() {
    generation.current++
    setPreview(null)
    setConfirmed(false)
  }
  async function load() {
    if (!receiptValid || busy) return
    const attempt = ++generation.current
    setBusy(true)
    setError('')
    setPreview(null)
    setConfirmed(false)
    try {
      const value = await onPreview(
        request.version,
        request.received_at ? undefined : new Date(receipt).toISOString(),
      )
      if (attempt === generation.current) setPreview(value)
    } catch {
      if (attempt === generation.current) setError(t.error)
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    if (!valid || !preview || busy) return
    setBusy(true)
    setError('')
    try {
      const ok = await onConfirm({
        preview,
        received_source: inputSource as DSRDeadlineConfirmation['received_source'],
        receipt_evidence_ref: evidence.trim(),
        confirmed: true,
      })
      setPreview(null)
      setConfirmed(false)
      if (ok) { setEvidence(''); setReceipt(''); setSource('') }
      else setError(t.stale)
    } catch {
      setError(t.failed)
      setPreview(null)
      setConfirmed(false)
    } finally {
      setBusy(false)
    }
  }
  const dueMS = new Date(newDue).getTime(),
    maxMS = new Date(request.deadline?.maximum_due_at ?? '').getTime(),
    oldMS = new Date(request.decision_due_at ?? '').getTime()
  const extensionValid =
    editable &&
    !request.deadline?.extension &&
    Date.now() < oldMS &&
    dueMS > oldMS &&
    dueMS <= maxMS &&
    reason.trim().length > 0 &&
    (!request.external_intake || external.trim().length > 0) &&
    extensionVersion === request.version
  async function extend() {
    if (!extensionValid || busy) return
    setBusy(true)
    setError('')
    try {
      const ok = await onExtend({
        version: request.version,
        new_due_at: new Date(newDue).toISOString(),
        public_reason: reason.trim(),
        ...(request.external_intake ? { external_notice_ref: external.trim() } : {}),
        confirmed: true,
      })
      setExtensionVersion(null)
      if (!ok) setError(t.stale)
      else { setReason(''); setExternal(''); setDueEdited(false); setNewDue(maximumDue) }
    } catch {
      setError(t.failed)
      setExtensionVersion(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="form-stack" aria-label={t.title}>
      {!request.deadline_policy_enabled ? <p>{t.off}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {request.deadline ? (
        <>
          <details>
            <summary>{t.review}</summary>
            <p>
              {t.policy}: {request.policy_version}
            </p>
            <p>
              {t.original}: {format(request.deadline.original_due_at)}
            </p>
            <p>
              {t.maximum}: {format(request.deadline.maximum_due_at)}
            </p>
            {request.deadline.receipt_evidence_ref ? (
              <p>
                {t.evidence}: {request.deadline.receipt_evidence_ref}
              </p>
            ) : null}
          </details>
          {request.deadline.extension ? (
            <div>
              <strong>{t.saved}</strong>
              <p>{format(request.deadline.extension.new_due_at)}</p>
              <p>{request.deadline.extension.public_reason}</p>
              {request.deadline.extension.external_notice_ref ? (
                <p>{request.deadline.extension.external_notice_ref}</p>
              ) : null}
            </div>
          ) : editable && Date.now() < oldMS && maxMS > oldMS ? (
            <details>
              <summary>{t.extend}</summary>
              <div className="form-stack">
                <p>{t.notice}</p>
                <p>
                  {t.maximum}: {format(request.deadline.maximum_due_at)}
                </p>
                <label>
                  {t.newDue}
                  <input
                    type="datetime-local"
                    max={localInput(request.deadline.maximum_due_at)}
                    value={newDue}
                    disabled={busy}
                    onChange={(e) => {
                      setNewDue(e.target.value)
                      setDueEdited(e.target.value !== dueBaseline.current)
                      setExtensionVersion(null)
                    }}
                  />
                </label>
                <label>
                  {t.reason}
                  <textarea
                    maxLength={3000}
                    value={reason}
                    disabled={busy}
                    onChange={(e) => {
                      setReason(e.target.value)
                      setExtensionVersion(null)
                    }}
                  />
                </label>
                {request.external_intake ? (
                  <label>
                    {t.external}
                    <input
                      maxLength={500}
                      value={external}
                      disabled={busy}
                      onChange={(e) => {
                        setExternal(e.target.value)
                        setExtensionVersion(null)
                      }}
                    />
                  </label>
                ) : null}
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={extensionVersion === request.version}
                    onChange={(e) => setExtensionVersion(e.target.checked ? request.version : null)}
                  />
                  {t.approveExtension}
                </label>
                <AlertDialog
                  trigger={<Button isDisabled={busy || !extensionValid}>{t.extend}</Button>}
                  title={t.extendDialog}
                  description={`${t.notice} ${format(new Date(dueMS || 0).toISOString())} — ${reason}`}
                  confirmLabel={t.extendDialog}
                  cancelLabel={t.cancel}
                  onConfirm={extend}
                />
              </div>
            </details>
          ) : null}
        </>
      ) : editable && request.deadline_state !== 'confirmed' ? (
        <details>
          <summary>{t.review}</summary>
          <div className="form-stack">
            <p>{t.help}</p>
            {!request.received_at ? (
              <>
                <label>
                  {t.receipt}
                  <input
                    type="datetime-local"
                    disabled={busy}
                    value={receipt}
                    onChange={(e) => {
                      setReceipt(e.target.value)
                      invalidate()
                    }}
                  />
                </label>
                <label>
                  {t.source}
                  <select
                    disabled={busy}
                    value={source}
                    onChange={(e) => {
                      setSource(e.target.value)
                      invalidate()
                    }}
                  >
                    <option value="">{t.choose}</option>
                    <option value="email">{t.email}</option>
                    <option value="offline">{t.offline}</option>
                  </select>
                </label>
              </>
            ) : (
              <p>
                {t.receipt}: {format(request.received_at)}
              </p>
            )}
            <label>
              {t.evidence}
              <input
                maxLength={500}
                disabled={busy}
                value={evidence}
                onChange={(e) => {
                  setEvidence(e.target.value)
                  setConfirmed(false)
                }}
              />
            </label>
            <Button variant="secondary" isDisabled={busy || !receiptValid} onPress={load}>
              {t.preview}
            </Button>
            {preview ? (
              <div>
                <p>
                  {t.policy}: {preview.policy_version}
                </p>
                <p>
                  {t.original}: {format(preview.original_due_at)}
                </p>
                <p>
                  {t.maximum}: {format(preview.maximum_due_at)}
                </p>
              </div>
            ) : null}
            {stale ? <p role="status">{t.stale}</p> : null}
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy || !preview || stale}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t.confirm}
            </label>
            <AlertDialog
              trigger={<Button isDisabled={busy || !valid}>{t.save}</Button>}
              title={t.dialog}
              description={t.help}
              confirmLabel={t.dialog}
              cancelLabel={t.cancel}
              onConfirm={save}
            />
          </div>
        </details>
      ) : null}
    </section>
  )
}
