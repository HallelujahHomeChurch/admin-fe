import { Button, PaginationBar } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { Client, Scope, registrationGrants } from './registration-finance'
import { registrationId } from './registration-receipts'
import { taipei } from './registration-time'

type Props = { retries: HandoffAttempts; client: Client; scope: Scope; back: () => void; grants: ReturnType<typeof registrationGrants> }
import { HandoffDesk, type HandoffAttempts } from './HandoffDesk'
type Input = Parameters<Client['registrationReportPreview']>[1] & {
  kind: keyof typeof kinds
  columns: (keyof typeof columns)[]
  purpose?: 'emergency'
}
type Page = Awaited<ReturnType<Client['registrationReportPreview']>>
type Summary = Awaited<ReturnType<Client['registrationReportSummary']>>
type Snapshot = { input: Input; page: Page; deadline: number }
const kinds = { roster: '報名名冊', checkin: '報到', payments: '繳費', rooms: '住宿', groups: '分組', transport: '接駁', emergency: '緊急聯絡人' }
const columns = { label: '報名識別碼', state: '報名狀態', checkedIn: '報到狀態', balance: '未收餘額', assignment: '已公布安排', emergencyName: '聯絡人姓名', emergencyPhone: '聯絡電話' }
const extra = { roster: 'state', checkin: 'checkedIn', payments: 'balance', rooms: 'assignment', groups: 'assignment', transport: 'assignment' } as const
const prefixes = { rooms: 'room:', groups: 'group:', transport: 'shuttle_' }
const size = 20

export function ReportDesk({ client, scope, back, grants, retries }: Props) {
  const [kind, choose] = useState<Input['kind']>('roster')
  const [proofId, proof] = useState('')
  const [search, setSearch] = useState('')
  const [status, filter] = useState<Input['status']>('all')
  const [arrived, check] = useState(false)
  const [fields, select] = useState<(keyof typeof columns)[]>(['label', 'state'])
  const [plan, assign] = useState('')
  const [catalog, load] = useState<Awaited<ReturnType<Client['listRegistrationGroups']>>>()
  const [summary, count] = useState<Summary>()
  const [snapshot, show] = useState<Snapshot>()
  const [error, fail] = useState('')
  const [done, finish] = useState(false)
  const [busy, setBusy] = useState(false)
  const work = useRef<AbortController | null>(null)
  const { event, version: eventVersion } = scope
  useLayoutEffect(() => {
    const c = new AbortController()
    if (grants.logistics && grants.export) client.listRegistrationGroups(event, { eventVersion }, c.signal)
      .then(result => { if (!c.signal.aborted && Array.isArray(result.scopes)) load(result) })
      .catch(() => { if (!c.signal.aborted) fail('目前無法取得分組項目。') })
    return () => { c.abort(); work.current?.abort() }
  }, [client, event, eventVersion, grants.logistics, grants.export])
  useLayoutEffect(() => {
    if (!snapshot?.page.total) return
    const timer = setTimeout(() => { show(undefined); fail('預覽已到期，請重新預覽。') }, Math.max(0, snapshot.deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [snapshot])
  const available = kind === 'emergency' ? ['label', 'emergencyName', 'emergencyPhone'] as const : ['label', extra[kind]] as const
  const blocked = kind === 'emergency' && (!grants.documents || !registrationId(proofId) || !fields.includes('label') || !fields.some(f => f !== 'label'))
  const prefix = prefixes[kind as keyof typeof prefixes]
  const plans = catalog?.scopes.filter(id => id.startsWith(prefix)) ?? []
  function reset() { show(undefined); count(undefined); fail(''); finish(false) }

  async function run(action: 'summary' | 'preview' | 'download', page = 1) {
    if (work.current || (action !== 'summary' && (!grants.export || blocked))) return
    const c = new AbortController()
    work.current = c
    const signal = AbortSignal.any([c.signal, AbortSignal.timeout(30000)])
    setBusy(true)
    reset()
    const query = { eventVersion, contextVersion: crypto.randomUUID(), search: search.trim(), status }
    try {
      if (action === 'summary') {
        const result = await client.registrationReportSummary(event, {
          ...query, includeFinance: grants.finance, includeLogistics: grants.logistics,
        }, signal)
        signal.throwIfAborted()
        if (!Number.isSafeInteger(result.people) || result.people < 0 || !Number.isFinite(Date.parse(result.asOf))) throw Error()
        count(result)
      } else if (action === 'download') {
        if (!snapshot?.page.total || Date.now() >= snapshot.deadline) throw Error()
        const blob = await client.registrationReportDownload(event, {
          ...snapshot.input, reportVersion: snapshot.page.reportVersion,
        }, signal)
        signal.throwIfAborted()
        const url = URL.createObjectURL(blob)
        try {
          const link = document.createElement('a')
          link.href = url
          link.download = kinds[kind] + '-' + event.slice(0, 8) + '.xlsx'
          link.click()
          finish(true)
        } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
      } else {
        const previous = snapshot?.page.total ? snapshot : undefined
        const input: Input = previous ? { ...previous.input, page, reportVersion: previous.page.reportVersion }
          : { ...query, kind, page, pageSize: size, columns: fields, arrivedOnly: arrived, ...(prefix && { scope: plan }),
              ...(kind === 'emergency' && {purpose: 'emergency' as const, proofId}) }
        const start = Date.now()
        const result = await client.registrationReportPreview(event, input, signal)
        signal.throwIfAborted()
        const deadline = Math.min(previous?.deadline ?? Infinity, start + Date.parse(result.expiresAt) - Date.parse(result.asOf))
        if (!Number.isSafeInteger(result.total) || result.total < 0 ||
            result.rows.length !== Math.min(size, Math.max(0, result.total - size * (page - 1))) ||
            result.rows.some(r => !registrationId(r.id) || !r.label.trim()) ||
            (result.total && (!registrationId(result.reportVersion) || !Number.isFinite(deadline) || deadline <= Date.now())) ||
            (previous && (result.reportVersion !== previous.page.reportVersion || result.total !== previous.page.total ||
              result.expiresAt !== previous.page.expiresAt))) throw Error()
        show({ input, page: result, deadline })
      }
    } catch {
      if (!c.signal.aborted) fail(action === 'download' ? '下載結果不明，請檢查下載資料夾。若仍需要檔案，請重新預覽。' : '資料或權限可能已變更，請重新查詢。')
    } finally { if (work.current === c) { work.current = null; if (!c.signal.aborted) setBusy(false) } }
  }

  return <AdminEditorPageLayout title="報表與統計" description={scope.title} className="registration-roster"
    actions={<Button variant="ghost" onPress={back}>返回活動總覽</Button>}>
    <AdminSectionCard title="名冊範圍">
      <fieldset disabled={busy} className="operations-form-grid" onChange={reset}>
        <label className="operations-field">搜尋報名識別碼<input maxLength={100} value={search} onChange={e => setSearch(e.target.value)} /></label>
        {grants.finance && <label className="operations-field">繳費狀態<select value={status} onChange={e => filter(e.target.value as Input['status'])}>
          <option value="all">全部</option><option value="outstanding">未繳清</option><option value="settled">已繳清</option>
        </select></label>}
      </fieldset>
      <Button isDisabled={busy} onPress={() => run('summary')}>查詢統計</Button>
      {summary && <>
        <p>{taipei(summary.asOf)} · 共 {summary.people} 人</p>
        {summary.confirmed !== undefined && <p>已確認 {summary.confirmed} 人</p>}
        {summary.checkedIn !== undefined && <p>已報到 {summary.checkedIn} 人</p>}
        {grants.finance && summary.outstanding && <p>未繳清 {summary.outstanding.people} 人 · NT$ {summary.outstanding.balance.toLocaleString('zh-TW')}</p>}
        {grants.logistics && summary.outbound !== undefined && <p>去程接駁已列入計畫 {summary.outbound} 人</p>}
        {grants.logistics && summary.inbound !== undefined && <p>回程接駁已列入計畫 {summary.inbound} 人</p>}
      </>}
    </AdminSectionCard>
    {grants.export && <AdminSectionCard title="選擇匯出欄位" description="下載後請妥善保管，僅供本次活動使用。">
      <p>特殊需求尚未開放。緊急聯絡人需另行授權。團體訂票請使用旅行社交接。</p>
      <fieldset disabled={busy} onChange={reset} className="operations-form-grid">
        <label className="operations-field">報表種類<select value={kind} onChange={e => {
          const next = e.target.value as Input['kind']
          if (!Object.hasOwn(kinds, next)) return
          proof(''); choose(next); select(next === 'emergency' ? ['label', 'emergencyName', 'emergencyPhone'] : ['label', extra[next]]); check(false); assign('')
        }}>
          {Object.entries(kinds).filter(([id]) => id === 'emergency' ? grants.documents : id === 'payments' ? grants.finance : !(id in prefixes) || grants.logistics)
            .map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>
        {kind === 'emergency' && <label className="operations-field" data-sentry-block data-sentry-mask>報表驗證碼<input
          type="password" autoComplete="off" maxLength={36} value={proofId} onChange={e => proof(e.target.value.trim())} /></label>}
        {prefix && <label className="operations-field">安排項目<select value={plan} onChange={e => assign(e.target.value)}>
          <option value="">{plans.length ? '請選擇' : '尚無可用安排'}</option>
          {plans.map(id => <option value={id} key={id}>{id === 'shuttle_out' ? '去程' : id === 'shuttle_back' ? '回程' :
            id.startsWith('room:') ? id.slice(5) : catalog?.categories[id] + ' · ' + id.slice(6, 14)}</option>)}
        </select></label>}
        {kind === 'checkin' && <label><input type="checkbox" checked={arrived} onChange={e => check(e.target.checked)} />只列已報到</label>}
        {available.map(col => <label key={col}><input type="checkbox" disabled={kind === 'emergency' && col === 'label'} checked={fields.includes(col)}
          onChange={e => select(e.target.checked ? [...fields, col] : fields.filter(c => c !== col))} />{columns[col]}</label>)}
      </fieldset>
      {!snapshot?.page.total && <Button isDisabled={busy || blocked || !fields.length || (!!prefix && !plans.includes(plan))} onPress={() => run('preview')}>預覽報表</Button>}
    </AdminSectionCard>}
    {busy && <p role="status">正在處理…</p>}
    {error && <p role="alert">{error}</p>}
    {done && <p role="status">已交給瀏覽器下載。此預覽已失效。</p>}
    {snapshot && (snapshot.page.total === 0 ? <p>沒有符合條件的人員。</p> :
      <AdminSectionCard title={kinds[kind] + ' · ' + snapshot.page.total + ' 人'} description={`一份 Excel 檔案包含全部 ${snapshot.page.total} 人。預覽只列報名識別碼供核對。`}>
        <p>檔案欄位為 {fields.map(c => columns[c]).join('、')}。預覽於 {taipei(snapshot.page.expiresAt)} 到期。</p>
        <ul>{snapshot.page.rows.map(row => <li key={row.id}>{row.label}</li>)}</ul>
        {snapshot.page.total > size && <PaginationBar page={snapshot.input.page} totalPages={Math.ceil(snapshot.page.total / size)}
          labels={{ previous: '上一頁', next: '下一頁' }} onPageChange={page => run('preview', page)} countLabel={snapshot.page.total + ' 人'} />}
        <Button onPress={() => run('download')}>下載一次 XLSX</Button>
      </AdminSectionCard>)}
    {grants.documents && grants.export && grants.logistics && <HandoffDesk retries={retries} client={client} scope={scope} />}
  </AdminEditorPageLayout>
}
