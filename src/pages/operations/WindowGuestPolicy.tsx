import { useStaffCopy } from '../../preferences/staff-copy'
import { useSettingsRequest } from './settings-busy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import { OperationsApiError, type RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { GuestPolicyApi, GuestPolicyResult as Policy, RegistrationGuestType as Guest } from './registration-guest-policy'
import { AdminSectionCard } from '../../components/patterns'
import { registrationId } from './registration-receipts'
import { useDeskAccess } from './useOfficeAccess'

const languages = { 'zh-Hant': '繁體中文', 'zh-Hans': '簡體中文', en: '英文', ja: '日文', ko: '韓文' }
const spouseNotice = '配偶限成年，每筆最多 1 位。即使關閉提醒，仍須確認配偶尚無會員帳號、尚未報名，並已取得本人同意。'
const rules = { adultOnly: '限成年', ageBased: '依年齡需照顧' }
const normalize = (name: string) => name.replace(/\s/g, '').toLowerCase()
const reserved = new Set(['配偶', 'spouse', '配偶者', '배우자'])

function invalid(types: Guest[]) {
  const names = new Set<string>()
  for (const type of types) {
    if (!Number.isInteger(type.sortOrder) || type.sortOrder < 0 || type.sortOrder > 999) return '順序請填 0 到 999 的整數。'
    if (!Number.isInteger(type.maxPerEntry) || type.maxPerEntry < 0 || type.maxPerEntry > 99) return '每筆上限請填 0 到 99 的整數。'
    for (const lang of Object.keys(languages)) {
      const name = type.labels[lang] ?? type.labels['zh-Hant']
      if (!name?.trim() || name !== name.trim() || [...name].length > 32) return '請填寫繁體中文名稱。各語言最多 32 字，前後請勿留空格。'
      const key = lang + '/' + normalize(name)
      if (type.typeId !== 'spouse' && reserved.has(normalize(name))) return '配偶為保留名稱，請改用其他名稱。'
      if (names.has(key)) return '同一語言的類型名稱不可重複，未填的語言會沿用繁體中文。'
      names.add(key)
    }
  }
  return ''
}

function checkResult(result: Policy, event: RegistrationWindowSummary) {
  if (result.eventId !== event.eventId || result.eventVersion !== event.eventVersion ||
    !registrationId(result.revision) || !Number.isInteger(result.liveCount) || result.liveCount < 0) throw Error()
  const ids = new Set(result.types.map(t => t.typeId))
  if (ids.size !== result.types.length || !ids.has('child') || !ids.has('elder') || invalid(result.types)) throw Error()
  for (const t of result.types) {
    if (typeof t.enabled !== 'boolean' || typeof t.remindMembership !== 'boolean' ||
      !['adultOnly','ageBased'].includes(t.rule) || Object.keys(t.labels).some(k => !Object.hasOwn(languages, k))) throw Error()
    if (t.typeId === 'child') {
      if (t.rule !== 'ageBased') throw Error()
    } else if (t.typeId === 'elder') {
      if (t.rule !== 'adultOnly') throw Error()
    } else if (t.typeId === 'spouse') {
      if (t.rule !== 'adultOnly' || t.maxPerEntry !== 1) throw Error()
    } else if (!registrationId(t.typeId)) throw Error()
  }
}

function differences(tr: (text:string)=>string, next: Guest, previous?: Guest) {
  const toggle = (on: boolean) => tr(on ? '開' : '關')
  const limit = (n: number) => n ? n + ' ' + tr('人') : tr('不限')
  const values = (t: Guest): Record<string, string> => ({
    ...Object.fromEntries(Object.entries(languages).map(([lang, label]) => [label, t.labels[lang] ? '「' + t.labels[lang] + '」' : tr('沿用繁體中文')])),
    順序: String(t.sortOrder), 允許代報: toggle(t.enabled), 行為規則: tr(rules[t.rule]),
    每筆上限: limit(t.maxPerEntry), 提醒辦會員: toggle(t.remindMembership),
  })
  const before = previous && values(previous)
  return Object.entries(values(next)).flatMap(([key, value]) => before?.[key] === value ? [] :
    [tr(key) + tr('：') + (before ? before[key] + ' → ' : '') + value])
}

// Only new draft rows may receive an ID. Operations returns the list sorted by display order.
function matches(types: Guest[], proposed: Guest[]) {
  const sorted = [...proposed].sort((a,b) => a.sortOrder - b.sortOrder)
  return types.length === sorted.length && types.every((t,i) => {
    const draft = sorted[i]
    return (draft.typeId ? t.typeId === draft.typeId : registrationId(t.typeId)) && !differences(text => text, t, draft).length
  })
}

function GuestEditor({ type, onChange, remove }: {
  type: Guest; onChange: (patch: Partial<Guest>) => void; remove: () => void
}) {
  const tr = useStaffCopy()

  function rename(lang: string, value: string) {
    const labels = { ...type.labels }
    if (value) labels[lang] = value
    else delete labels[lang]
    onChange({ labels })
  }
  const label = (lang: keyof typeof languages) =>
    <label className="operations-field" key={lang}>{tr(languages[lang])}
      <input value={type.labels[lang] ?? ''} required={lang === 'zh-Hant'} onChange={e => rename(lang, e.target.value)} />
    </label>
  return <fieldset className="operations-editor-card">
    <legend>{type.labels['zh-Hant'] || tr("新類型")}</legend>
    {type.typeId === 'spouse' && <p className="annual-rule-hint">{tr(spouseNotice)}</p>}
    <div className="toolbar-actions">
      <label><input type="checkbox" checked={type.enabled} onChange={e => onChange({ enabled:e.target.checked })} /> {tr("允許代報")}</label>
      <label><input type="checkbox" checked={type.remindMembership} onChange={e => onChange({ remindMembership:e.target.checked })} /> {tr("提醒辦會員")}</label>
      {!type.typeId && <Button variant="ghost" onPress={remove}>{tr("移除新類型")}</Button>}
    </div>
    <div className="operations-form-grid">
      {label('zh-Hant')}
      <label className="operations-field">{tr("行為規則")}
        <select disabled={!!type.typeId} value={type.rule} onChange={e => onChange({ rule:e.target.value as Guest['rule'] })}>
          {Object.entries(rules).map(([key,value]) => <option key={key} value={key}>{tr(value)}</option>)}
        </select>
      </label>
      <label className="operations-field">{tr("順序")}
        <input type="number" min={0} max={999} value={Number.isNaN(type.sortOrder) ? '' : type.sortOrder}
          onChange={e => onChange({sortOrder:e.target.valueAsNumber})}/>
      </label>
      <label className="operations-field">{tr("每筆上限")}
        <input type="number" disabled={type.typeId === 'spouse'} min={0} max={99} value={Number.isNaN(type.maxPerEntry) ? '' : type.maxPerEntry}
          onChange={e => onChange({maxPerEntry:e.target.valueAsNumber})}/>
      </label>
      {type.typeId!=='spouse'&&<small>{tr('0 = 不另設限')}</small>}
    </div>
    <details><summary>{tr("其他語言名稱（選填）")}</summary>
      <div className="operations-form-grid">{label('zh-Hans')}{label('en')}{label('ja')}{label('ko')}</div>
    </details>
  </fieldset>
}

export function WindowGuestPolicy({ api, event, discard, monitor }: {
  api: GuestPolicyApi; event: RegistrationWindowSummary; discard: (hidden:boolean) => void; monitor: boolean
}) {
  const tr = useStaffCopy()

  const [current, setCurrent] = useState<Policy>()
  const [draft, setDraft] = useState<Guest[]>([])
  const [preview, setPreview] = useState<Policy>()
  const [notice, notify] = useState('')
  const [busy, setBusy] = useState(false)
  useSettingsRequest(busy)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  // The basic desk already watches authority. The office table and a paused desk may not be watching.
  useDeskAccess(api, monitor && (busy || current) ? event : undefined, discard)
  const validation = invalid(draft)
  const changed = current && !validation && !matches(current.types, draft)
  function reset(policy?: Policy, message = '') {
    setCurrent(policy)
    setDraft(policy?.types ?? [])
    setPreview(undefined)
    notify(message)
  }
  async function run(action: 'query' | 'preview' | 'apply') {
    const { eventId, eventVersion, authorityId } = event
    if (!authorityId || busy || document.hidden) return
    const scope = { eventId, eventVersion, authorityId }
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setBusy(true)
    notify('')
    async function read(message = '') {
      const result = await api.guestPolicy({ ...scope, action:'query' }, signal)
      signal.throwIfAborted()
      checkResult(result, event)
      reset(result, message)
    }
    try {
      if (action === 'query') return await read()
      if (!current || !changed) return
      const base = { ...scope, expectedPolicyRevision:current.revision }
      if (action === 'preview') {
        const result = await api.guestPolicy({ ...base, action, types:draft }, signal)
        signal.throwIfAborted()
        checkResult(result, event)
        if (result.revision !== current.revision || !registrationId(result.previewId) || !matches(result.types, draft)) throw Error()
        setPreview(result)
      } else if (preview?.previewId) {
        const result = await api.guestPolicy({ ...base, action, types:preview.types, previewId:preview.previewId }, signal)
        signal.throwIfAborted()
        checkResult(result, event)
        if (result.revision === current.revision || !matches(result.types, preview.types)) throw Error()
        reset(result, '已更新本場家屬代報設定。')
      }
    } catch (error) {
      if (signal.aborted) return
      if (denied(error)) return discard(false)
      const conflict = error instanceof OperationsApiError && error.status === 409
      if (conflict || action === 'apply') {
        reset()
        try {
          const reason = conflict ? '設定或報名狀態已變更。' : '無法確認套用結果。'
          await read(reason + '已重新查詢本場設定，請核對後再操作。')
        } catch (readError) {
          if (signal.aborted) return
          if (denied(readError)) return discard(false)
          reset(undefined, '無法核對最新設定，請重新開啟家屬代報設定。')
        }
      } else notify(action === 'query' ? tr("無法讀取本場設定，請重新開啟。") : tr("無法核對預覽，請檢查設定後再試。"))
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }
  function add() {
    setDraft([...draft, { typeId:'', labels:{}, enabled:false, remindMembership:false, rule:'adultOnly',
      maxPerEntry:0, sortOrder:Math.min(999, Math.max(...draft.map(t => t.sortOrder || 0)) + 1) }])
  }
  return <div className="sentry-block" data-sentry-block="">
    <Button variant="secondary" isDisabled={busy} aria-expanded={!!current} onPress={() => current ? reset() : run('query')}>
      {current ? tr("收起家屬設定") : tr("家屬代報設定")}
    </Button>
    {busy && <p role="status">{tr("正在核對本場設定…")}</p>}
    {notice && <p role="status">{tr(notice)}</p>}
    {current && <AdminSectionCard title={preview ? tr("預覽家屬設定") : tr("家屬代報設定")}
      description={tr("僅適用「") + event.title + tr("」 · 已報名人數（含待審）") + (preview ?? current).liveCount + ' ' + tr("人")}>
      {preview ? <>
        <p>{tr("僅影響本場新報名與追加的家屬，不影響既有報名、原稱謂與授權。報名排程維持不變。")}</p>
        {preview.types.map(t => {
          const before = current.types.find(old => old.typeId === t.typeId)
          const changes = differences(tr, t, before)
          return changes.length > 0 && <div key={t.typeId}>
            <h3>{!before && tr("新增 ·") + ' '}{t.labels['zh-Hant']}</h3>
            {t.typeId === 'spouse' && <p className="annual-rule-hint">{tr(spouseNotice)}</p>}
            <ul>{changes.map(text => <li key={text}>{text}</li>)}</ul>
          </div>
        })}
        <div className="toolbar-actions">
          <Button variant="secondary" isDisabled={busy} onPress={() => setPreview(undefined)}>{tr("返回修改")}</Button>
          <Button isDisabled={busy} onPress={() => run('apply')}>{tr("確認套用家屬設定")}</Button>
        </div>
      </> : <>
        <p className="annual-rule-hint">{tr("順序由小到大。上限填 0 表示不另設限，仍受每筆總人數與活動容量限制。類型儲存後可停用，行為規則無法變更。")}</p>
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          {draft.map((type, i) => <GuestEditor key={type.typeId || i} type={type}
            onChange={patch => { notify(''); setDraft(draft.map((t,j) => i === j ? {...t,...patch} : t)) }}
            remove={() => setDraft(draft.filter((_,j) => j !== i))} />)}
        </fieldset>
        {validation && <p role="alert">{tr(validation)}</p>}
        <div className="toolbar-actions">
          <Button variant="secondary" isDisabled={busy || draft.length >= 32} onPress={add}>{tr("新增類型")}</Button>
          <Button isDisabled={busy || !changed} onPress={() => run('preview')}>{tr("預覽家屬設定")}</Button>
        </div>
      </>}
    </AdminSectionCard>}
  </div>
}

function denied(error: unknown) {
  return error instanceof OperationsApiError && (error.status === 401 || error.status === 403)
}
