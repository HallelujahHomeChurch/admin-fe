import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import type { DSRExternalIntakeInput, DSRRequest } from '../lib/api'
import { tw2s } from '../lib/zh-hans'

const english = { title: 'Register external request', help: 'Register the actual email or offline receipt. This does not verify identity, bind an account, perform work or send mail. Keep source references restricted; do not paste identity documents.', source: 'Receipt source', email: 'Email', offline: 'Offline', received: 'Actual receipt time', kind: 'Requester kind', self: 'Self', proxy: 'Authorized proxy', label: 'Requester label', evidence: 'Restricted original source reference', type: 'Request type', types: ['Access / export', 'Correction', 'Restrict processing', 'Erasure'], description: 'Request description', current: 'Current value', requested: 'Requested value', submit: 'Register case', retry: 'Retry same registration', close: 'Close', error: 'Registration result is unconfirmed. Check the case list or retry the same registration; do not create a second request. The original draft stays unchanged.' }
const traditional = { title: '登錄外部申請', help: '登錄實際收到的電子郵件或線下申請；此操作不會驗證身分、綁定帳號、執行資料處理或寄信。請填受限來源參照，不要貼上身分文件。', source: '收件管道', email: '電子郵件', offline: '線下', received: '實際收件時間', kind: '申請人類型', self: '本人', proxy: '授權代理人', label: '申請人標示', evidence: '受限的原始來源參照', type: '申請類型', types: ['查閱／匯出', '更正', '限制處理', '刪除'], description: '具體申請內容', current: '目前內容', requested: '希望更正的內容', submit: '登錄案件', retry: '重試同一筆登錄', close: '關閉', error: '登錄結果尚未確認。請核對案件清單或重試同一筆登錄，不要重建另一筆申請；原始草稿會保持不變。' }
const requestTypes = ['access_export', 'correction', 'restrict_processing', 'erasure'] as const

export function DSRExternalIntakeDialog({ locale, create, onCreated, onDirtyChange, confirmDiscard }: { onDirtyChange?: (dirty: boolean) => void; confirmDiscard?: (action: () => void, dirty?: boolean) => void; locale: string; create: (input: DSRExternalIntakeInput) => Promise<DSRRequest>; onCreated: (request: DSRRequest) => void }) {
 const t = locale === 'en' ? english : traditional
 const label = (value: string) => locale === 'zh-Hans' ? tw2s(value) : value
 const empty = () => ({ request_type: 'access_export' as DSRExternalIntakeInput['request_type'], source: 'email' as DSRExternalIntakeInput['source'], requester_kind: 'self' as DSRExternalIntakeInput['requester_kind'], received_at: '', requester_label: '', evidence_ref: '', description: '', current_value: '', requested_value: '' })
 const [draft, setDraft] = useState(empty)
 const [attempt, setAttempt] = useState<DSRExternalIntakeInput | null>(null)
 const [saving, setSaving] = useState(false), [failed, setFailed] = useState(false)
 const [open, setOpen] = useState(false)
 const dirty = open && (JSON.stringify(draft) !== JSON.stringify(empty()) || attempt !== null)
 useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
 const closeDraft = () => { const close = () => { setOpen(false); if (!attempt) { setDraft(empty()); setFailed(false) } }; if(confirmDiscard) confirmDiscard(close,dirty); else close() }
 const receipt = Date.parse(draft.received_at)
 const valid = Number.isFinite(receipt) && receipt <= Date.now() && draft.requester_label.trim() && draft.evidence_ref.trim() && !Object.values(draft).some(value => value.includes('\u0000')) && (draft.request_type !== 'correction' || (draft.description.trim() && draft.current_value.trim() && draft.requested_value.trim()))
 async function submit(close: () => void) {
  if (saving || (!attempt && !valid)) return
  const input = attempt ?? { creation_key: crypto.randomUUID(), request_type: draft.request_type, source: draft.source, requester_kind: draft.requester_kind, received_at: new Date(receipt).toISOString(), requester_label: draft.requester_label.trim(), evidence_ref: draft.evidence_ref.trim(), description: draft.description.trim(), ...(draft.request_type === 'correction' ? { current_value: draft.current_value.trim(), requested_value: draft.requested_value.trim() } : {}) }
  setAttempt(input); setSaving(true); setFailed(false)
  try {
   const result = await create(input)
   setAttempt(null); setDraft(empty()); setOpen(false); onDirtyChange?.(false); close(); onCreated(result)
  } catch { setFailed(true) } finally { setSaving(false) }
 }
 return <Dialog isOpen={open} onOpenChange={value => value ? setOpen(true) : closeDraft()} trigger={<Button variant="outline">{label(t.title)}</Button>} title={label(t.title)}>{close => <form className="data-request-dialog" onSubmit={e => { e.preventDefault(); void submit(close) }}>
  <p>{label(t.help)}</p>
  <fieldset disabled={saving || Boolean(attempt)} className="form-stack">
   <label>{label(t.source)}<select value={draft.source} onChange={e => setDraft({ ...draft, source: e.target.value as typeof draft.source })}><option value="email">{label(t.email)}</option><option value="offline">{label(t.offline)}</option></select></label>
   <label>{label(t.received)}<input type="datetime-local" required value={draft.received_at} onChange={e => setDraft({ ...draft, received_at: e.target.value })} /></label>
   <label>{label(t.kind)}<select value={draft.requester_kind} onChange={e => setDraft({ ...draft, requester_kind: e.target.value as typeof draft.requester_kind })}><option value="self">{label(t.self)}</option><option value="proxy">{label(t.proxy)}</option></select></label>
   <label>{label(t.label)}<input required maxLength={200} value={draft.requester_label} onChange={e => setDraft({ ...draft, requester_label: e.target.value })} /></label>
   <label>{label(t.evidence)}<input required maxLength={500} value={draft.evidence_ref} onChange={e => setDraft({ ...draft, evidence_ref: e.target.value })} /></label>
   <label>{label(t.type)}<select value={draft.request_type} onChange={e => setDraft({ ...draft, request_type: e.target.value as typeof draft.request_type })}>{requestTypes.map((type, index) => <option key={type} value={type}>{label(t.types[index])}</option>)}</select></label>
   <label>{label(t.description)}<textarea maxLength={4000} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
   {draft.request_type === 'correction' ? <><label>{label(t.current)}<textarea maxLength={4000} value={draft.current_value} onChange={e => setDraft({ ...draft, current_value: e.target.value })} /></label><label>{label(t.requested)}<textarea maxLength={4000} value={draft.requested_value} onChange={e => setDraft({ ...draft, requested_value: e.target.value })} /></label></> : null}
  </fieldset>
  {failed ? <p role="alert">{label(t.error)}</p> : null}
  <div className="hhc-dialog__actions"><Button variant="secondary" isDisabled={saving} onPress={closeDraft}>{label(t.close)}</Button><Button type="submit" isPending={saving} isDisabled={!attempt && !valid}>{label(attempt ? t.retry : t.submit)}</Button></div>
 </form>}</Dialog>
}
