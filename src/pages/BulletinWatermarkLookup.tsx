import {Button, DataTableFrame, Select, StatusBadge} from '@hallelujahhomechurch/ui'
import {UserRound} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import type {BulletinWatermarkInvestigationRow, BulletinWatermarkVersion} from '../lib/cms-api'
import {startBoundedPolling} from '../lib/bounded-polling'
import {useLocale} from '../preferences/locale-context'

const labels = {
  'zh-Hant': {title: '文件來源查核', version: '版本與語系', revision: '修訂', issuance: '核發版本', choose: '選擇核發版本', file: '截圖', submit: '開始查核', refresh: '重新讀取', more: '載入更多', loading: '讀取可查核版本…', hint: 'PNG/JPEG，最多 10 MiB、2,000 萬像素；系統會自動比對頁面。', error: '查核暫時無法讀取或建立，請確認權限後重試。', invalidImage: '請選擇可解碼的 PNG/JPEG，最多 10 MiB、2,000 萬像素。', timeout: '已停止自動更新；可重新讀取同一查核，無須再次上傳。', submitted: '送查時間', scope: '版本', statusLabel: '狀態與結果', operator: '送查人員', matchedAccount: '對應帳號', issued: '核發時間', account: '帳號詳情', noRecords: '尚無查核紀錄', unavailable: '帳號資訊已無法提供', result: {matched: '已對應', inconclusive: '無法辨識'}, status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失敗', expired: '已到期'}},
  'zh-Hans': {title: '文件来源查核', version: '版本与语系', revision: '修订', issuance: '核发版本', choose: '选择核发版本', file: '截图', submit: '开始查核', refresh: '重新读取', more: '加载更多', loading: '读取可查核版本…', hint: 'PNG/JPEG，最多 10 MiB、2,000 万像素；系统会自动比对页面。', error: '查核暂时无法读取或建立，请确认权限后重试。', invalidImage: '请选择可解码的 PNG/JPEG，最多 10 MiB、2,000 万像素。', timeout: '已停止自动更新；可重新读取同一查核，无须再次上传。', submitted: '送查时间', scope: '版本', statusLabel: '状态与结果', operator: '送查人员', matchedAccount: '对应账号', issued: '核发时间', account: '账号详情', noRecords: '暂无查核记录', unavailable: '账号信息已无法提供', result: {matched: '已对应', inconclusive: '无法辨识'}, status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失败', expired: '已到期'}},
  en: {title: 'Document issuance investigation', version: 'Version and language', revision: 'Revision', issuance: 'Issuance version', choose: 'Choose an issuance version', file: 'Screenshot', submit: 'Start investigation', refresh: 'Refresh', more: 'Load more', loading: 'Loading eligible versions…', hint: 'PNG/JPEG, up to 10 MiB and 20 million pixels. The system matches the page automatically.', error: 'The investigation could not be created or read. Check permission and retry.', invalidImage: 'Choose a decodable PNG/JPEG, up to 10 MiB and 20 million pixels.', timeout: 'Automatic updates stopped. Refresh this investigation without uploading again.', submitted: 'Submitted', scope: 'Version', statusLabel: 'Status and result', operator: 'Submitted by', matchedAccount: 'Matched account', issued: 'Issued', account: 'Account details', noRecords: 'No investigations yet', unavailable: 'Account information is unavailable', result: {matched: 'Matched', inconclusive: 'Inconclusive'}, status: {queued: 'Queued', running: 'Investigating', completed: 'Completed', failed: 'Failed', expired: 'Expired'}},
}

export function BulletinWatermarkLookup({issueId}: {issueId: string}) {
  const {profile} = useAuth()
  if (!hasPermission(profile, 'bulletin:trace')) return null
  return <InvestigationForm key={`${issueId}:${profile?.id}:${profile?.permissions?.join(',')}`} issueId={issueId}/>
}

function InvestigationForm({issueId}: {issueId: string}) {
  const {cmsApi} = useAuth()
  const {locale} = useLocale()
  const copy = labels[locale]
  const [versions, setVersions] = useState<BulletinWatermarkVersion[]>([])
  const [rows, setRows] = useState<BulletinWatermarkInvestigationRow[]>([])
  const [nextCursor, setNextCursor] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [versionKey, setVersionKey] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [checking, setChecking] = useState(false)
  const [creating, setCreating] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [pollRevision, setPollRevision] = useState(0)
  const [error, setError] = useState<'' | 'error' | 'invalidImage' | 'timeout'>('')
  const request = useRef<AbortController | null>(null)
  const stopPolling = useRef<(() => void) | null>(null)
  const retryKey = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const selected = versionKey === '' ? undefined : versions[Number(versionKey)]
  const busy = checking || creating || tracking
  const valid = Boolean(selected && file)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setVersions([]); setRows([]); setNextCursor(undefined); setVersionKey(''); setJobId(null); setFile(null); setError('')
    if (fileInput.current) fileInput.current.value = ''
    void Promise.all([
      cmsApi.listBulletinWatermarkVersions(issueId, controller.signal),
      cmsApi.listBulletinWatermarkInvestigations(issueId, {limit: 50, signal: controller.signal}),
    ]).then(([values, page]) => {
      if (!controller.signal.aborted) {setVersions(values); setVersionKey(values.length === 1 ? '0' : ''); setRows(page.items); setNextCursor(page.nextCursor)}
    }).catch(() => {if (!controller.signal.aborted) setError('error')}).finally(() => {if (!controller.signal.aborted) setLoading(false)})
    return () => {controller.abort(); request.current?.abort(); stopPolling.current?.()}
  }, [cmsApi, issueId])

  useEffect(() => {
    if (!jobId) return
    setTracking(true); setError('')
    const stop = startBoundedPolling({
      poll: async signal => {
        const page = await cmsApi.listBulletinWatermarkInvestigations(issueId, {limit: 50, signal})
        if (signal.aborted) return false
        setRows(page.items); setNextCursor(page.nextCursor)
        const job = page.items.find(row => row.id === jobId)
        const active = !job || job.status === 'queued' || job.status === 'running'
        if (!active) {setTracking(false); setJobId(null)}
        return active
      },
      onError: () => {setError('error'); setTracking(false); stopPolling.current?.()},
      onTimeout: () => {setError('timeout'); setTracking(false)},
    })
    stopPolling.current = stop
    return stop
  }, [cmsApi, issueId, jobId, pollRevision])

  function clearPending() {
    stopPolling.current?.(); setJobId(null); setError(''); setTracking(false); retryKey.current = null
  }

  async function selectFile(candidate?: File) {
    clearPending(); request.current?.abort(); setFile(null)
    if (!candidate) {setChecking(false); return}
    const controller = new AbortController(); request.current = controller; setChecking(true)
    try {
      if (!['image/png', 'image/jpeg'].includes(candidate.type) || candidate.size < 1 || candidate.size > 10 * 1024 * 1024) throw new Error('invalid_image')
      const bitmap = await createImageBitmap(candidate)
      const validImage = bitmap.width > 0 && bitmap.height > 0 && bitmap.width * bitmap.height <= 20_000_000
      bitmap.close()
      if (!validImage) throw new Error('invalid_image')
      if (!controller.signal.aborted) setFile(candidate)
    } catch {if (!controller.signal.aborted) setError('invalidImage')}
    finally {if (request.current === controller) setChecking(false)}
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy || !valid || !selected || !file) return
    const scope = {issueId: selected.issueId, locale: selected.locale, revision: selected.revision, sourceAssetId: selected.sourceAssetId, sourceSha256: selected.sourceSha256, rendererVersion: selected.rendererVersion, modelSha256: selected.modelSha256}
    request.current?.abort(); const controller = new AbortController(); request.current = controller
    setCreating(true); setError('')
    retryKey.current ??= crypto.randomUUID()
    try {
      const value = await cmsApi.createBulletinWatermarkInvestigation({scope}, file, retryKey.current, controller.signal)
      if (!controller.signal.aborted) {setJobId(value.id); retryKey.current = null}
    } catch {if (!controller.signal.aborted) setError('error')}
    finally {if (request.current === controller) setCreating(false)}
  }

  async function loadMore() {
    if (!nextCursor) return
    const controller = new AbortController(); request.current = controller
    try {
      const page = await cmsApi.listBulletinWatermarkInvestigations(issueId, {cursor: nextCursor, limit: 50, signal: controller.signal})
      if (!controller.signal.aborted) {setRows(current => [...current, ...page.items]); setNextCursor(page.nextCursor)}
    } catch {if (!controller.signal.aborted) setError('error')}
  }

  return <section className="bulletin-editor-section page-stack" aria-label={copy.title}>
    <h2>{copy.title}</h2>
    {loading ? <p role="status">{copy.loading}</p> : null}
    <form onSubmit={event => void submit(event)} className="page-stack">
      <Select label={copy.version} placeholder={copy.choose} isDisabled={busy || !versions.length} selectedKey={versionKey} items={versions.map((value, index) => ({id: String(index), label: `${value.locale} · ${copy.revision} ${value.revision} · ${copy.issuance} ${index + 1}`}))} onSelectionChange={key => {setVersionKey(key); clearPending()}}/>
      <label className="cms-file-field"><span>{copy.file}</span><input ref={fileInput} aria-label={copy.file} type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event => void selectFile(event.target.files?.[0])}/><span className="cms-file-picker">{file?.name ?? copy.file}</span></label>
      <p>{copy.hint}</p><div className="bulletin-investigation-actions"><Button type="submit" isDisabled={busy || !valid}>{copy.submit}</Button></div>
    </form>
    {error ? <p role="alert">{copy[error]}</p> : null}
    {jobId && !tracking && error ? <div className="bulletin-investigation-actions"><Button onPress={() => setPollRevision(value => value + 1)}>{copy.refresh}</Button></div> : null}
    <DataTableFrame className="cms-list-frame" footer={nextCursor ? <Button size="sm" variant="ghost" onPress={() => void loadMore()}>{copy.more}</Button> : undefined}>
      <table className="data-table" aria-busy={loading || tracking}><thead><tr><th>{copy.submitted}</th><th>{copy.scope}</th><th>{copy.statusLabel}</th><th data-column-kind="primary">{copy.operator}</th><th data-column-kind="primary">{copy.matchedAccount}</th><th>{copy.issued}</th><th className="data-table-actions"><span className="sr-only">{copy.account}</span></th></tr></thead>
        <tbody>{rows.map(row => <InvestigationRow key={row.id} row={row} copy={copy} locale={locale}/>)}{!loading && rows.length === 0 ? <tr><td className="empty-table-cell" colSpan={7}>{copy.noRecords}</td></tr> : null}</tbody>
      </table>
    </DataTableFrame>
  </section>
}

function InvestigationRow({row, copy, locale}: {row: BulletinWatermarkInvestigationRow; copy: (typeof labels)[keyof typeof labels]; locale: keyof typeof labels}) {
  const account = row.matchedAccount
  return <tr>
    <td>{new Date(row.createdAt).toLocaleString(locale)}</td>
    <td>{row.locale} · {copy.revision} {row.revision}</td>
    <td><StatusBadge tone={row.status === 'completed' && row.result === 'matched' ? 'success' : row.status === 'failed' ? 'danger' : row.status === 'queued' || row.status === 'running' ? 'warning' : 'neutral'}>{copy.status[row.status]}{row.result ? ` · ${copy.result[row.result]}` : ''}</StatusBadge></td>
    <td data-column-kind="primary"><Identity identity={row.submittedBy} unavailable={copy.unavailable}/></td>
    <td data-column-kind="primary">{account ? <Identity identity={account} unavailable={copy.unavailable}/> : '—'}</td>
    <td>{row.issuedAt ? new Date(row.issuedAt).toLocaleString(locale) : '—'}</td>
    <td className="data-table-actions">{account?.canNavigate ? <Link className="table-icon-action" to={`/users/${encodeURIComponent(account.id)}`} aria-label={copy.account}><UserRound size={16} aria-hidden="true"/></Link> : null}</td>
  </tr>
}

function Identity({identity, unavailable}: {identity: BulletinWatermarkInvestigationRow['submittedBy']; unavailable: string}) {
  if (!identity.available) return <span className="bulletin-trace-identity"><span>{unavailable}</span><code>{identity.id}</code></span>
  return <span className="bulletin-trace-identity"><strong>{identity.displayName || identity.email || identity.id}</strong>{identity.email && identity.displayName ? <span>{identity.email}</span> : null}<code>{identity.id}</code></span>
}
