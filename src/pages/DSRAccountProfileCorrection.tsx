import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { DSRAccountProfileCorrectionInput, DSRRequest } from '../lib/api'
import { tw2s } from '../lib/zh-hans'
import { dsrText } from './dsr-guidance'

const english = { title: 'Apply Account name correction', help: 'Apply only the Account name explicitly requested in this case. This does not change email, credentials, roles or provider profiles. Other Account review work stays open; record fresh actual evidence before completing it.', original: 'Captured Account name', first: 'Requested first name', last: 'Requested last name', purpose: 'This case explicitly requests this Account name change.', confirm: 'Apply this name change?', apply: 'Apply name change' }
const traditional = { title: '套用帳號姓名更正', help: '只套用此案明確要求的帳號姓名；不變更電子郵件、憑證、角色或外部平台資料。其他帳號查核仍保持待處理，請保存更新後的實際證據再完成。', original: '已讀取的帳號姓名', first: '希望更正的名字', last: '希望更正的姓氏', purpose: '此案件明確要求這項帳號姓名更正。', confirm: '套用這項姓名更正？', apply: '套用姓名變更' }

export function DSRAccountProfileCorrection({ request, locale, onCorrect, onReload, onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void; request: DSRRequest; locale: string; onCorrect: (input: DSRAccountProfileCorrectionInput) => Promise<boolean>; onReload: () => Promise<boolean> }) {
 const listener = useRef(onDirtyChange)
 useEffect(() => { listener.current = onDirtyChange }, [onDirtyChange])
 useEffect(() => () => listener.current?.(false), [])
 const profile = request.account_correction_profile
 const nicknameMode = profile?.nickname_write_enabled === true
 const base = locale === 'en' ? english : traditional
 const t = !nicknameMode ? base : locale === 'en' ? { ...base, title: 'Apply Account nickname correction', help: 'Apply only the Account nickname explicitly requested in this case. Other review work stays open; record fresh evidence before completing it.', original: 'Captured Account nickname', purpose: 'This case explicitly requests this Account nickname change.', confirm: 'Apply this nickname change?', apply: 'Apply nickname change' } : { ...base, title: '套用帳號暱稱更正', help: '只套用此案明確要求的帳號暱稱；其他查核仍保持待處理，請保存更新後的實際證據再完成。', original: '已讀取的帳號暱稱', purpose: '此案件明確要求這項帳號暱稱更正。', confirm: '套用這項暱稱更正？', apply: '套用暱稱變更' }
 const common = dsrText(locale)
 const label = (value: string) => locale === 'zh-Hans' ? tw2s(value) : value
 const empty = () => ({ nickname_mode: nicknameMode, nickname: '', expected_nickname: profile?.nickname ?? '', version: request.version, expected_first_name: profile?.first_name ?? '', expected_last_name: profile?.last_name ?? '', expected_updated_at: profile?.updated_at ?? '', first_name: '', last_name: '', purpose: false })
 const [draft, setDraft] = useState(empty)
 const [saving, setSaving] = useState(false), [blocked, setBlocked] = useState(false)
 const dirty = Boolean(draft.nickname || draft.first_name || draft.last_name || draft.purpose)
 useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
 useEffect(() => { if (!dirty) setDraft(previous => ({ ...previous, nickname_mode: nicknameMode, expected_nickname: profile?.nickname ?? '', version: request.version, expected_first_name: profile?.first_name ?? '', expected_last_name: profile?.last_name ?? '', expected_updated_at: profile?.updated_at ?? '' })) }, [dirty, nicknameMode, request.version, profile?.nickname, profile?.first_name, profile?.last_name, profile?.updated_at])
 const changed = blocked || draft.nickname_mode !== nicknameMode || draft.expected_nickname !== (profile?.nickname ?? '') || (nicknameMode && profile?.nickname == null) || draft.version !== request.version || draft.expected_updated_at !== profile?.updated_at || draft.expected_first_name !== profile?.first_name || draft.expected_last_name !== profile?.last_name
 const valid = draft.purpose && (draft.nickname_mode ? Boolean(draft.nickname.trim()) && draft.nickname.trim() !== draft.expected_nickname : draft.first_name.trim() && draft.last_name.trim() && (draft.first_name.trim() !== draft.expected_first_name || draft.last_name.trim() !== draft.expected_last_name))
 async function reload() { setSaving(true); try { if (await onReload()) { setDraft(empty()); setBlocked(false) } } finally { setSaving(false) } }
 async function correct() {
  if (saving || changed || !valid) return
  setSaving(true)
  try {
   const success = await onCorrect(draft.nickname_mode ? { version: draft.version, expected_updated_at: draft.expected_updated_at, expected_nickname: draft.expected_nickname, nickname: draft.nickname.trim(), purpose_confirmed: true } : { version: draft.version, expected_first_name: draft.expected_first_name, expected_last_name: draft.expected_last_name, expected_updated_at: draft.expected_updated_at, first_name: draft.first_name.trim(), last_name: draft.last_name.trim(), purpose_confirmed: true })
   if (success) setDraft(empty()); else setBlocked(true)
  } finally { setSaving(false) }
 }
 if (!profile && !dirty) return null
 const displayed = profile ?? { nickname: draft.expected_nickname, first_name: draft.expected_first_name, last_name: draft.expected_last_name, updated_at: draft.expected_updated_at }
 return <section className="form-stack"><h3>{label(t.title)}</h3><p>{label(t.help)}</p><p>{label(t.original)}: {draft.nickname_mode ? displayed.nickname : `${displayed.first_name} ${displayed.last_name}`}  <time dateTime={displayed.updated_at}>{new Date(displayed.updated_at).toLocaleString(locale)}</time></p>
  {!profile ? <p role="status">{common.profileUnavailable}</p> : null}
  {draft.nickname_mode ? <label>{label(locale === 'en' ? 'Requested nickname' : '希望更正的暱稱')}<input maxLength={511} value={draft.nickname} onChange={e => setDraft(previous => ({ ...previous, nickname: e.target.value }))} /></label> : <><label>{label(t.first)}<input maxLength={255} value={draft.first_name} onChange={e => setDraft(previous => ({ ...previous, first_name: e.target.value }))} /></label>
  <label>{label(t.last)}<input maxLength={255} value={draft.last_name} onChange={e => setDraft(previous => ({ ...previous, last_name: e.target.value }))} /></label></>}
  <label><input type="checkbox" checked={draft.purpose} onChange={e => setDraft(previous => ({ ...previous, purpose: e.target.checked }))} />{label(t.purpose)}</label>
  {changed ? <div><p role="status">{common.draftChanged}</p><Button variant="secondary" isPending={saving} onPress={reload}>{common.reloadDraft}</Button></div> : null}
  <AlertDialog trigger={<Button isDisabled={saving || changed || !valid}>{label(t.title)}</Button>} title={label(t.confirm)} description={`${label(t.help)} ${draft.nickname_mode ? draft.expected_nickname : `${draft.expected_first_name} ${draft.expected_last_name}`} → ${draft.nickname_mode ? draft.nickname.trim() : `${draft.first_name.trim()} ${draft.last_name.trim()}`}`} confirmLabel={label(t.apply)} cancelLabel={common.cancel} onConfirm={correct} />
 </section>
}
