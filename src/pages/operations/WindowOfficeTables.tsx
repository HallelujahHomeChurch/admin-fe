import '../../features/registration/registration.css'
import type { components } from '@hallelujahhomechurch/operations-client'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { Button, DataTableFrame, PaginationBar, SortableColumnHeader } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import { useAuth } from '../../auth/auth-context'
import { registrationId } from './registration-receipts'
import type { WindowProps } from './RegistrationWindows'

const labels = { roster: '報名總表', tickets: '代訂機票', missing: '待補件' }
type View = keyof typeof labels
type Scope = { eventId: string; eventVersion: string }
type Request = Scope & { proofId: string }
type Table = components['schemas']['RegistrationWindowOfficeTable']
type Target = components['schemas']['RegistrationOfficeTarget']
type CheckResult = components['schemas']['RegistrationWindowOfficeResult']
type Check = components['schemas']['RegistrationWindowOfficeCheck']
// Capability check for the staged operations-client rollout.
export type OfficeApi = {
  officeCheck?: (body: Check, signal?: AbortSignal) => Promise<CheckResult>
  officeView?: (body: Request & { view: View }, signal?: AbortSignal) => Promise<Table>
  officeDownload?: (body: Request, signal?: AbortSignal) => Promise<Blob>
}
const size = 20

export function WindowOfficeTables({ api, grants, eventId, eventVersion }: Scope & {
  api: OfficeApi; grants: WindowProps['grants']
}) {
  const { api: account } = useAuth()
  const issuer = account && 'registrationOffice' in account ? account.registrationOffice : undefined
  const [code, setCode] = useState('')
  const [selected, select] = useState<{label:string; target:Target; result?:CheckResult}>()
  const [table, show] = useState<Table>()
  const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(null)
  const [search, filter] = useState('')
  const [page, go] = useState(1)
  const [notice, tell] = useState('')
  const [busy, working] = useState(false)
  const current = useRef<AbortController | null>(null)
  const download = grants.documents && grants.export && api.officeDownload
  function clear() {
    current.current?.abort()
    current.current = null
    select(undefined); working(false); setSort(null); show(undefined); filter(''); go(1); setCode(''); tell('')
  }
  useEffect(() => {
    function hide() { if (document.hidden) clear() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', clear)
    return () => {
      current.current?.abort()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', clear)
    }
  }, [])
  useEffect(() => {
    const until = selected?.result?.Until ?? table?.until
    if (!until) return
    const timer = setTimeout(() => {
      clear(); tell('檢視已到期，請重新驗證。')
    }, Math.min(300000, Date.parse(until) - Date.now()))
    return () => clearTimeout(timer)
  }, [table, selected])
  const disabled = busy || !issuer || !/^\d{6}$/.test(code)
  async function run(action: View | 'download') {
    if (!issuer || disabled || current.current || !grants.logistics || !api.officeView ||
        (action === 'tickets' && !grants.documents) || document.hidden) return
    clear()
    working(true)
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    try {
      const proofId = await issuer.challenge({eventId, eventVersion, action, code}, signal)
      signal.throwIfAborted()
      if (!registrationId(proofId) || document.hidden) throw Error()
      const body = { eventId, eventVersion, proofId }
      if (action === 'download') {
        if (!download) return
        const file = await download(body, signal)
        signal.throwIfAborted()
        const link = document.createElement('a')
        const url = URL.createObjectURL(file)
        try {
          link.href = url
          link.download = '年會報名與代訂機票-' + eventId.slice(0, 8) + '.xlsx'
          link.click()
          tell('已送出下載，檔案含證件資料，請妥善保管。')
        } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
        return
      }
      const result = await api.officeView({ ...body, view: action }, signal)
      signal.throwIfAborted()
      if (result.view !== action || result.eventId !== eventId || result.eventVersion !== eventVersion ||
          !(Date.parse(result.until) > Date.now()) || !Array.isArray(result.headers) ||
          result.headers.length !== { roster: 14, tickets: 13, missing: 7 }[action] ||
          !result.headers.every(h => typeof h === 'string') || !Array.isArray(result.rows) ||
          !result.rows.every(row => Array.isArray(row) && row.length === result.headers.length && row.every(v => typeof v === 'string'))) throw Error()
      show(result)
    } catch {
      if (!signal.aborted) tell('無法確認資料或權限，請重新驗證。')
    } finally {
      if (!signal.aborted) { working(false); current.current = null }
    }
  }
  async function inspect() {
    if (disabled || !issuer || current.current || !grants.logistics || !grants.documents ||
        !selected || !api.officeCheck || document.hidden) return
    const {target, result: previous} = selected
    const until = previous?.Until ?? table?.until
    if (!until || !(Date.parse(until) > Date.now())) return clear()
    const {entryId, subjectId, snapshotId} = target
    if (![entryId,subjectId,snapshotId].every(registrationId)) return clear()
    const action = previous ? {action:'confirm' as const, inspectionId:previous.Proof} : {action:'inspect' as const}
    const scope = {eventId, eventVersion, entryId, subjectId, snapshotId, ...action}
    const controller = new AbortController()
    const { signal } = controller
    current.current = controller
    setCode(''); working(true); tell('')
    try {
      const proofId = await issuer.challenge({...scope, code}, signal)
      signal.throwIfAborted()
      if (document.hidden || !registrationId(proofId) || Date.parse(until) <= Date.now()) throw Error()
      const result = await api.officeCheck({...scope, proofId},signal)
      signal.throwIfAborted()
      if (document.hidden || result.Event !== eventId || result.Version !== eventVersion || result.Entry !== entryId ||
          result.Subject !== subjectId || result.Snapshot !== snapshotId || result.Proof !== proofId ||
          !(Date.parse(result.Until) > Date.now()) || Date.parse(result.Until) > Date.now()+120000 ||
          result.Checked !== !!previous) throw Error()
      if (previous) {
        if (result.Document !== null) throw Error()
        clear(); tell('已核對這份護照。請重新查詢代訂機票表確認名單。')
      } else {
        const doc = result.Document
        if (!doc || doc.Revision !== snapshotId || !doc.Passport ||
            ![doc.Name,doc.Birthday,doc.Gender,doc.Passport.Family,doc.Passport.Given,doc.Passport.Number,
              doc.Passport.Expiry,doc.Passport.IssuingCountry,doc.Passport.Nationality].every(v=>typeof v==='string' && v.trim())) throw Error()
        show(undefined); select({...selected,result})
      }
    } catch {
      if (!signal.aborted) { clear(); tell('無法確認核對結果，請重新查詢待補件表。') }
    } finally {
      if (!signal.aborted) { working(false); current.current=null }
    }
  }
  const doc=selected?.result?.Document
  const allowReview = !!(api.officeCheck && grants.documents && table?.view==='missing' && table.targets)
  const filtered = table?.rows.filter(row => row.some(value => value.toLowerCase().includes(search.trim().toLowerCase()))) ?? []
  const matches = sort ? sortTableRows(filtered, row => row[Number(sort.key)], sort.direction, 'zh-TW') : filtered
  return <AdminSectionCard title="正式報名表格" description="每次查詢或下載請輸入驗證器的新六位數驗證碼。切換瀏覽器分頁或最晚五分鐘後，表格會自動清除。">
    <div className="registration-office sentry-block" data-sentry-block="">
      {selected && <div className="grid gap-2" role="region" aria-label="核對本場護照">
        <h3>核對本場護照 · {selected.label}</h3>
        {doc ? <>
          <p>{doc.Name} · {doc.Birthday} · {doc.Gender}</p>
          <p>護照英文姓 {doc.Passport.Family}　英文名 {doc.Passport.Given}</p>
          <p>國籍 {doc.Passport.Nationality}　核發國 {doc.Passport.IssuingCountry}</p>
          <p>護照號碼 {doc.Passport.Number}　效期 {doc.Passport.Expiry}</p>
          <p>請逐項核對。確認正確後，輸入新一期驗證碼完成核對。</p>
        </> : <p>請輸入新一期驗證碼查驗這位參加者的護照。</p>}
      </div>}
      <label className="operations-field">一次性驗證碼<input type="password" autoComplete="off" disabled={busy} inputMode="numeric" maxLength={6}
        value={code} onChange={e => setCode(e.target.value.trim())} /></label>
      <div className="toolbar-actions">
        {selected ? <>
          <Button isDisabled={disabled} onPress={inspect}>{doc?'確認核對無誤':'查驗本場護照'}</Button>
          <Button onPress={clear}>取消核對並清除</Button>
        </> : <>
        {(['roster', 'tickets', 'missing'] as const).map(view => (view !== 'tickets' || grants.documents) &&
          <Button key={view} isDisabled={disabled} onPress={() => run(view)}>{labels[view]}</Button>)}
        {download && <Button isDisabled={disabled} onPress={() => run('download')}>下載完整 Excel（含護照）</Button>}
        {(table || busy) && <Button onPress={clear}>清除表格</Button>}</>}
      </div>
      {(busy || notice) && <p role="status">{busy ? '核對中…' : notice}</p>}
      {table && !selected && <>
        <h3>{labels[table.view]}</h3>
        <label className="operations-field">搜尋本表<input type="search" autoComplete="off" value={search} onChange={e => { filter(e.target.value); go(1) }} /></label>
        <DataTableFrame className="cms-list-frame" footer={<PaginationBar page={page} totalPages={Math.max(1, Math.ceil(matches.length / size))}
          countLabel={matches.length + ' 筆'} labels={{ previous: '上一頁', next: '下一頁' }} onPageChange={go} />}>
          <table className="data-table" aria-label={labels[table.view]}>
            <thead><tr>{table.headers.map((value, i) => <SortableColumnHeader key={i}
              direction={sort?.key === String(i) ? sort.direction : undefined}
              onSort={() => { setSort(current => nextSort(current, String(i))); go(1) }}>{value}</SortableColumnHeader>)}{allowReview && <th scope="col" data-sort-excluded="action">證件核對</th>}</tr></thead>
            <tbody>{matches.slice((page - 1) * size, page * size).map((row, i) =>
              <tr key={i}>{row.map((value, col) => <td key={col}>{value}</td>)}{allowReview && <td>
                {table.targets?.[row[0]] && <Button onPress={() => {
                  setCode(''); tell(''); select({target:table.targets![row[0]],label:row[0]+' · '+row[1]})
                }}>核對護照</Button>}
              </td>}</tr>)}
              {!matches.length && <tr><td colSpan={table.headers.length + Number(allowReview)}>沒有符合的資料</td></tr>}</tbody>
          </table>
        </DataTableFrame>
      </>}
    </div>
  </AdminSectionCard>
}
