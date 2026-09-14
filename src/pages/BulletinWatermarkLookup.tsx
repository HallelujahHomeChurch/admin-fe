import {Button, DataTableFrame, Select, StatusBadge} from '@hallelujahhomechurch/ui'
import {UserRound} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {useAuth} from '../auth/auth-context'
import {hasConsoleAccess, hasPermission} from '../lib/access-control'
import type {BulletinWatermarkInvestigationRow} from '../lib/cms-api'
import {startBoundedPolling} from '../lib/bounded-polling'
import {useLocale} from '../preferences/locale-context'
import {localeMetadata} from '../preferences/preferences'

const labels = {
  'zh-Hant': {title: '文件來源查核', language: '語系', choose: '選擇語系', file: '查核檔案', files: (n: number) => `已選擇 ${n} 個檔案`, submit: '開始查核', refresh: '重新讀取', more: '載入更多', loading: '讀取可查核語系…', hint: '可同時選擇最多 10 個 PNG、JPEG 或 PDF，合計不超過 10 MiB。', error: '查核暫時無法讀取或建立，請確認權限後重試。', invalidImage: '檔案必須是 PNG、JPEG 或 PDF；圖片最多 2,000 萬像素，全部檔案合計不超過 10 MiB。', timeout: '已停止自動更新；可重新讀取同一查核，無須再次上傳。', submitted: '送查時間', scope: '語系', statusLabel: '狀態與結果', operator: '送查人員', matchedAccount: '對應帳號', issued: '核發時間', account: '帳號詳情', noRecords: '尚無查核紀錄', unavailable: '帳號資訊已無法提供', result: {matched: '已對應', inconclusive: '無法辨識', conflict: '結果衝突'}, status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失敗', expired: '已到期'}},
  'zh-Hans': {title: '文件来源查核', language: '语系', choose: '选择语系', file: '查核文件', files: (n: number) => `已选择 ${n} 个文件`, submit: '开始查核', refresh: '重新读取', more: '加载更多', loading: '读取可查核语系…', hint: '可同时选择最多 10 个 PNG、JPEG 或 PDF，合计不超过 10 MiB。', error: '查核暂时无法读取或建立，请确认权限后重试。', invalidImage: '文件必须是 PNG、JPEG 或 PDF；图片最多 2,000 万像素，全部文件合计不超过 10 MiB。', timeout: '已停止自动更新；可重新读取同一查核，无须再次上传。', submitted: '送查时间', scope: '语系', statusLabel: '状态与结果', operator: '送查人员', matchedAccount: '对应账号', issued: '核发时间', account: '账号详情', noRecords: '暂无查核记录', unavailable: '账号信息已无法提供', result: {matched: '已对应', inconclusive: '无法辨识', conflict: '结果冲突'}, status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失败', expired: '已到期'}},
  en: {title: 'Document issuance investigation', language: 'Language', choose: 'Choose a language', file: 'Investigation files', files: (n: number) => `${n} files selected`, submit: 'Start investigation', refresh: 'Refresh', more: 'Load more', loading: 'Loading eligible languages…', hint: 'Select up to 10 PNG, JPEG, or PDF files totaling no more than 10 MiB.', error: 'The investigation could not be created or read. Check permission and retry.', invalidImage: 'Files must be PNG, JPEG, or PDF. Images are limited to 20 million pixels and all files to 10 MiB.', timeout: 'Automatic updates stopped. Refresh this investigation without uploading again.', submitted: 'Submitted', scope: 'Language', statusLabel: 'Status and result', operator: 'Submitted by', matchedAccount: 'Matched account', issued: 'Issued', account: 'Account details', noRecords: 'No investigations yet', unavailable: 'Account information is unavailable', result: {matched: 'Matched', inconclusive: 'Inconclusive', conflict: 'Conflicting matches'}, status: {queued: 'Queued', running: 'Investigating', completed: 'Completed', failed: 'Failed', expired: 'Expired'}},
}

const failureReasons = {
  'zh-Hant': {permission_unavailable: '權限確認失敗', candidate_set_unavailable: '沒有可用的核發資料', source_unavailable: '週報來源暫時無法讀取', processing_failed: '檔案無法完成辨識', retry_exhausted: '重試次數已用完', job_timeout: '查核逾時', candidate_limit: '可比對資料超過限制', candidate_set_changed: '查核期間核發資料已變更', candidate_result_mismatch: '查核結果無法驗證', processing_restricted: '此帳號目前限制處理'},
  'zh-Hans': {permission_unavailable: '权限确认失败', candidate_set_unavailable: '没有可用的核发资料', source_unavailable: '周报来源暂时无法读取', processing_failed: '文件无法完成辨识', retry_exhausted: '重试次数已用完', job_timeout: '查核超时', candidate_limit: '可比对资料超过限制', candidate_set_changed: '查核期间核发资料已变更', candidate_result_mismatch: '查核结果无法验证', processing_restricted: '此账号目前限制处理'},
  en: {permission_unavailable: 'Permission verification failed', candidate_set_unavailable: 'No eligible issuance data is available', source_unavailable: 'The bulletin source is temporarily unavailable', processing_failed: 'The files could not be analyzed', retry_exhausted: 'The retry limit was reached', job_timeout: 'The investigation timed out', candidate_limit: 'There are too many issuance candidates', candidate_set_changed: 'Issuance data changed during the investigation', candidate_result_mismatch: 'The result could not be verified', processing_restricted: 'Processing is restricted for this account'},
} as const

export function BulletinWatermarkLookup({issueId}: {issueId: string}) {
  const {profile} = useAuth()
  if (!hasConsoleAccess(profile) && !hasPermission(profile, 'bulletin:trace')) return null
  return <InvestigationForm key={`${issueId}:${profile?.id}:${profile?.permissions?.join(',')}`} issueId={issueId}/>
}

function InvestigationForm({issueId}: {issueId: string}) {
  const {cmsApi} = useAuth()
  const {locale} = useLocale()
  const copy = labels[locale]
  const [locales, setLocales] = useState<string[]>([])
  const [rows, setRows] = useState<BulletinWatermarkInvestigationRow[]>([])
  const [nextCursor, setNextCursor] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [selectedLocale, setSelectedLocale] = useState('')
  const [files, setFiles] = useState<File[]>([])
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
  const busy = checking || creating || tracking
  const valid = Boolean(selectedLocale && files.length)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setLocales([]); setRows([]); setNextCursor(undefined); setSelectedLocale(''); setJobId(null); setFiles([]); setError('')
    if (fileInput.current) fileInput.current.value = ''
    void Promise.all([
      cmsApi.listBulletinWatermarkVersions(issueId, controller.signal),
      cmsApi.listBulletinWatermarkInvestigations(issueId, {limit: 50, signal: controller.signal}),
    ]).then(([values, page]) => {
      if (!controller.signal.aborted) {
        const available = [...new Set(values.map(value => value.locale))]
        setLocales(available); setSelectedLocale(available.includes('zh-Hant') ? 'zh-Hant' : available[0] ?? ''); setRows(page.items); setNextCursor(page.nextCursor)
      }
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

  async function selectFiles(candidates: File[]) {
    clearPending(); request.current?.abort(); setFiles([])
    if (!candidates.length) {setChecking(false); return}
    const controller = new AbortController(); request.current = controller; setChecking(true)
    try {
      if (candidates.length > 10 || candidates.some(file => file.size < 1) || candidates.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) throw new Error('invalid_image')
      for (const candidate of candidates) {
        if (candidate.type === 'application/pdf') continue
        if (!['image/png', 'image/jpeg'].includes(candidate.type)) throw new Error('invalid_image')
        const bitmap = await createImageBitmap(candidate)
        const validImage = bitmap.width > 0 && bitmap.height > 0 && bitmap.width * bitmap.height <= 20_000_000
        bitmap.close()
        if (!validImage) throw new Error('invalid_image')
      }
      if (!controller.signal.aborted) setFiles(candidates)
    } catch {if (!controller.signal.aborted) setError('invalidImage')}
    finally {if (request.current === controller) setChecking(false)}
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy || !valid) return
    request.current?.abort(); const controller = new AbortController(); request.current = controller
    setCreating(true); setError('')
    retryKey.current ??= crypto.randomUUID()
    try {
      const value = await cmsApi.createBulletinWatermarkInvestigation({issueId, locale: selectedLocale as 'zh-Hant' | 'zh-Hans' | 'en'}, files, retryKey.current, controller.signal)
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
      <Select label={copy.language} placeholder={copy.choose} isDisabled={busy || !locales.length} selectedKey={selectedLocale} items={locales.map(value => ({id: value, label: localeMetadata.find(item => item.code === value)?.nativeLabel ?? value}))} onSelectionChange={key => {setSelectedLocale(key); clearPending()}}/>
      <label className="cms-file-field"><span>{copy.file}</span><input ref={fileInput} aria-label={copy.file} type="file" accept="image/png,image/jpeg,application/pdf" multiple disabled={busy} onChange={event => void selectFiles(Array.from(event.target.files ?? []))}/><span className="cms-file-picker">{files.length ? copy.files(files.length) : copy.file}</span></label>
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
    <td>{row.locale}</td>
    <td><StatusBadge tone={row.status === 'completed' && row.result === 'matched' ? 'success' : row.status === 'failed' ? 'danger' : row.status === 'queued' || row.status === 'running' ? 'warning' : 'neutral'}>{copy.status[row.status]}{row.result ? ` · ${copy.result[row.result]}` : ''}</StatusBadge>{row.status === 'failed' ? <div>{failureReasons[locale][row.errorCode as keyof typeof failureReasons[typeof locale]] ?? copy.error}</div> : null}</td>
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
