import '../../features/registration/registration.css'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { Button, DataTableFrame, PaginationBar, SortableColumnHeader } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { AdminSectionCard } from '../../components/patterns'
import { registrationId } from './registration-receipts'
import type { WindowProps } from './RegistrationWindows'

const labels = { roster: '報名總表', tickets: '代訂機票', missing: '待補件' }
type View = keyof typeof labels
type Scope = { eventId: string; eventVersion: string }
type Request = Scope & { proofId: string }
type Table = Scope & { view: View; headers: string[]; rows: string[][]; until: string }
// Capability check for the staged operations-client rollout.
export type OfficeApi = {
  officeView?: (body: Request & { view: View }, signal?: AbortSignal) => Promise<Table>
  officeDownload?: (body: Request, signal?: AbortSignal) => Promise<Blob>
}
const size = 20

export function WindowOfficeTables({ api, grants, eventId, eventVersion }: Scope & {
  api: OfficeApi; grants: WindowProps['grants']
}) {
  const [proofId, proof] = useState('')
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
    working(false); setSort(null); show(undefined); filter(''); go(1); proof(''); tell('')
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
    if (!table) return
    const timer = setTimeout(() => {
      clear(); tell('檢視已到期，請重新驗證。')
    }, Math.min(300000, Date.parse(table.until) - Date.now()))
    return () => clearTimeout(timer)
  }, [table])
  const disabled = busy || !registrationId(proofId)
  async function run(action: View | 'download') {
    if (disabled || current.current || !grants.logistics || !api.officeView ||
        (action === 'tickets' && !grants.documents) || document.hidden) return
    clear()
    working(true)
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    const body = { eventId, eventVersion, proofId }
    try {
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
  const filtered = table?.rows.filter(row => row.some(value => value.toLowerCase().includes(search.trim().toLowerCase()))) ?? []
  const matches = sort ? sortTableRows(filtered, row => row[Number(sort.key)], sort.direction, 'zh-TW') : filtered
  return <AdminSectionCard title="正式報名表格" description="每次查詢或下載需重新驗證。切換瀏覽器分頁或最晚五分鐘後，表格會自動清除。">
    <div className="registration-office sentry-block" data-sentry-block="">
      <label className="operations-field">一次性驗證碼<input type="password" autoComplete="off" disabled={busy} maxLength={36}
        value={proofId} onChange={e => proof(e.target.value.trim())} /></label>
      <div className="toolbar-actions">
        {(['roster', 'tickets', 'missing'] as const).map(view => (view !== 'tickets' || grants.documents) &&
          <Button key={view} isDisabled={disabled} onPress={() => run(view)}>{labels[view]}</Button>)}
        {download && <Button isDisabled={disabled} onPress={() => run('download')}>下載完整 Excel（含護照）</Button>}
        {(table || busy) && <Button onPress={clear}>清除表格</Button>}
      </div>
      {(busy || notice) && <p role="status">{busy ? '核對中…' : notice}</p>}
      {table && <>
        <h3>{labels[table.view]}</h3>
        <label className="operations-field">搜尋本表<input type="search" autoComplete="off" value={search} onChange={e => { filter(e.target.value); go(1) }} /></label>
        <DataTableFrame className="cms-list-frame" footer={<PaginationBar page={page} totalPages={Math.max(1, Math.ceil(matches.length / size))}
          countLabel={matches.length + ' 筆'} labels={{ previous: '上一頁', next: '下一頁' }} onPageChange={go} />}>
          <table className="data-table" aria-label={labels[table.view]}>
            <thead><tr>{table.headers.map((value, i) => <SortableColumnHeader key={i}
              direction={sort?.key === String(i) ? sort.direction : undefined}
              onSort={() => { setSort(current => nextSort(current, String(i))); go(1) }}>{value}</SortableColumnHeader>)}</tr></thead>
            <tbody>{matches.slice((page - 1) * size, page * size).map((row, i) =>
              <tr key={i}>{row.map((value, col) => <td key={col}>{value}</td>)}</tr>)}
              {!matches.length && <tr><td colSpan={table.headers.length}>沒有符合的資料</td></tr>}</tbody>
          </table>
        </DataTableFrame>
      </>}
    </div>
  </AdminSectionCard>
}
