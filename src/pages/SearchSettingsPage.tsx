import { Button, Card, Form, Input, Label, SortableColumnHeader, Switch, TextField } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { ApiError } from '../lib/api'
import { createSearchSettingsApi, type SearchSettings, type SearchSettingsHistory } from '../lib/search-settings-api'
import { useUnsavedChanges } from '../lib/use-unsaved-changes'
import { useLocale } from '../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '小哈搜尋設定', description: '只限制公開搜尋。一般聊天、寫作與修改不扣額度。', enabled: '開放公開搜尋', direct: '每人私聊每日上限', group: '每群組每日共享上限', help: '台灣時間每天午夜重設。群組成員共用額度，不扣個人私聊額度。0 代表停用該類搜尋；可設定 0–10,000 次。', changes: '儲存後新請求使用新設定，不會重置今日用量；已開始的請求可能沿用原設定。', save: '儲存設定', reload: '重新載入', loading: '載入中…', history: '最近 50 筆變更', empty: '尚無變更紀錄。', actor: '管理員帳號', conflict: '設定已被其他管理員修改。請重新載入並核對後再儲存。', failed: '無法確認設定狀態。請重新載入後核對，勿重複儲存。', forbidden: '目前沒有管理搜尋設定的權限。', saved: '設定已儲存。', time: '時間', limits: '私聊／群組每日上限', status: '搜尋狀態', on: '開放', off: '關閉' },
  'zh-Hans': { title: '小哈搜索设置', description: '只限制公开搜索。一般聊天、写作与修改不扣额度。', enabled: '开放公开搜索', direct: '每人私聊每日上限', group: '每群组每日共享上限', help: '台湾时间每天午夜重置。群组成员共用额度，不扣个人私聊额度。0 表示停用该类搜索；可设置 0–10,000 次。', changes: '保存后新请求使用新设置，不会重置今日用量；已开始的请求可能沿用原设置。', save: '保存设置', reload: '重新载入', loading: '载入中…', history: '最近 50 条变更', empty: '暂无变更记录。', actor: '管理员账号', conflict: '设置已被其他管理员修改。请重新载入并核对后再保存。', failed: '无法确认设置状态。请重新载入后核对，勿重复保存。', forbidden: '当前没有管理搜索设置的权限。', saved: '设置已保存。', time: '时间', limits: '私聊／群组每日上限', status: '搜索状态', on: '开放', off: '关闭' },
  en: { title: 'Helper search settings', description: 'Only public searches use this quota. Conversation, writing and editing do not.', enabled: 'Enable public search', direct: 'Daily limit per direct user', group: 'Daily shared limit per group', help: 'Resets at midnight in Taiwan. Group members share a quota separate from direct chats. Set 0 to disable that source type; allowed range: 0–10,000.', changes: 'New requests use saved settings without resetting today’s usage. Requests already in progress may use the previous settings.', save: 'Save settings', reload: 'Reload', loading: 'Loading…', history: 'Latest 50 changes', empty: 'No changes yet.', actor: 'Administrator account', conflict: 'Another administrator changed these settings. Reload and review before saving.', failed: 'The settings state could not be confirmed. Reload and review before saving again.', forbidden: 'You no longer have permission to manage search settings.', saved: 'Settings saved.', time: 'Time', limits: 'Daily direct / group limits', status: 'Search status', on: 'Enabled', off: 'Disabled' },
}

export function SearchSettingsPage() {
  const { getAccessToken, refreshAccessToken, profile } = useAuth()
  const { locale } = useLocale()
  const text = copy[locale]
  const api = useMemo(() => createSearchSettingsApi({ getAccessToken, refreshAccessToken }), [getAccessToken, refreshAccessToken])
  const [settings, setSettings] = useState<SearchSettings | null>(null)
  const [history, setHistory] = useState<SearchSettingsHistory[]>([])
  const [direct, setDirect] = useState('')
  const [group, setGroup] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [newestFirst, setNewestFirst] = useState(true)
  const generation = useRef(0)
  const writing = useRef(false)
  const dirty = settings !== null && (direct !== String(settings.directDailyLimit) || group !== String(settings.groupDailyLimit) || enabled !== settings.enabled)
  const unsaved = useUnsavedChanges(dirty)
  const valid = [direct, group].every(value => /^\d+$/.test(value) && Number(value) <= 10000)
  const load = useCallback(async () => {
    const current = ++generation.current
    setBusy(true); setError(null); setSaved(false)
    try {
      const result = await api.get()
      if (current !== generation.current) return
      setSettings(result.settings); setHistory(result.history)
      setDirect(String(result.settings.directDailyLimit)); setGroup(String(result.settings.groupDailyLimit)); setEnabled(result.settings.enabled)
    } catch (e) {
      if (current === generation.current) { setSettings(null); setHistory([]); setError(e instanceof ApiError && [401,403].includes(e.status) ? 'forbidden' : 'failed') }
    } finally { if (current === generation.current) setBusy(false) }
  }, [api])
  useEffect(() => {
    const lifecycle = generation
    setSettings(null); setHistory([]); void load()
    return () => { lifecycle.current++ }
  }, [load, profile?.id])
  async function save() {
    if (!settings || !valid || writing.current || busy || error) return
    writing.current = true; setBusy(true); setSaved(false)
    const current = generation.current
    try {
      const result = await api.save({ enabled, directDailyLimit: Number(direct), groupDailyLimit: Number(group), revision: settings.revision })
      if (current !== generation.current) return
      setHistory(rows => [{ revision: result.settings.revision, changedAt: result.settings.updatedAt, changedBy: result.settings.updatedBy!, before: settings, after: result.settings }, ...rows].slice(0,50))
      setSettings(result.settings); setDirect(String(result.settings.directDailyLimit)); setGroup(String(result.settings.groupDailyLimit)); setEnabled(result.settings.enabled); setSaved(true)
    } catch (e) {
      if (current === generation.current) {
        const forbidden = e instanceof ApiError && [401,403].includes(e.status)
        setError(forbidden ? 'forbidden' : e instanceof ApiError && e.status === 409 ? 'conflict' : 'failed')
        if (forbidden) { setSettings(null); setHistory([]) }
      }
    } finally { writing.current = false; if (current === generation.current) setBusy(false) }
  }
  return <section className="page-stack">
    <div className="editor-page-header"><div><h1>{text.title}</h1><p>{text.description}</p></div></div>
    <Card><Card.Content><Form className="page-stack" onSubmit={event => { event.preventDefault(); void save() }}>
      {error && <p role="alert">{text[error as 'failed' | 'forbidden' | 'conflict']}</p>}
      {saved && <p role="status">{text.saved}</p>}
      {busy && !settings && <p role="status">{text.loading}</p>}
      {settings && <>
        <Switch label={text.enabled} isSelected={enabled} onChange={setEnabled} isDisabled={busy || Boolean(error)} />
        <TextField isRequired isDisabled={busy || Boolean(error)} value={direct} onChange={setDirect}><Label>{text.direct}</Label><Input type="number" min={0} max={10000} step={1} /></TextField>
        <TextField isRequired isDisabled={busy || Boolean(error)} value={group} onChange={setGroup}><Label>{text.group}</Label><Input type="number" min={0} max={10000} step={1} /></TextField>
        <p>{text.help}</p><p>{text.changes}</p>
        <Button type="submit" isDisabled={!valid || !dirty || busy || Boolean(error)}>{text.save}</Button>
      </>}
      <Button type="button" variant="secondary" isDisabled={busy} onPress={() => { if (dirty) unsaved.confirmDiscard(() => void load()); else void load() }}>{text.reload}</Button>
    </Form></Card.Content></Card>
    {settings && <Card><Card.Header><Card.Title>{text.history}</Card.Title></Card.Header><Card.Content>{!history.length ? <p>{text.empty}</p> : <div className="table-scroll"><table className="data-table"><thead><tr><SortableColumnHeader direction={newestFirst ? 'desc' : 'asc'} onSort={() => setNewestFirst(value => !value)}>{text.time}</SortableColumnHeader><th data-sort-excluded="detail">{text.actor}</th><th data-sort-excluded="detail">{text.status}</th><th data-sort-excluded="detail">{text.limits}</th></tr></thead><tbody>{(newestFirst ? history : [...history].reverse()).map(row => <tr key={row.revision}><td>{new Date(row.changedAt).toLocaleString(locale, { timeZone: 'Asia/Taipei' })}</td><td>{row.changedBy === profile?.id ? profile.email : row.changedBy}</td><td>{row.before.enabled ? text.on : text.off} → {row.after.enabled ? text.on : text.off}</td><td>{row.before.directDailyLimit} / {row.before.groupDailyLimit} → {row.after.directDailyLimit} / {row.after.groupDailyLimit}</td></tr>)}</tbody></table></div>}</Card.Content></Card>}
    {unsaved.dialog}
  </section>
}
