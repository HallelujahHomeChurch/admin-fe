import {Button, Input, Label, Select, TextField} from '@hallelujahhomechurch/ui'
import {useEffect, useRef, useState} from 'react'
import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import type {BulletinWatermarkInvestigation, BulletinWatermarkVersion} from '../lib/cms-api'
import {startBoundedPolling} from '../lib/bounded-polling'
import {useLocale} from '../preferences/locale-context'

const labels = {
  'zh-Hant': {title: '文件來源查核', version: '版本與語系', revision: '修訂', issuance: '核發版本', choose: '選擇核發版本', page: 'PDF 頁碼', file: '截圖', reason: '查核理由', submit: '開始查核', refresh: '重新讀取', loading: '讀取可查核版本…', empty: '目前沒有可重建的有效核發版本。', hint: 'PNG/JPEG，最多 10 MiB、2,000 萬像素；請選擇截圖所屬的原始 PDF 頁碼。', notice: '核發紀錄只能證明文件曾核發至該帳號，不能單獨證明帳號本人外流。', error: '查核暫時無法讀取或建立，請確認權限後重試。', invalidImage: '請選擇可解碼的 PNG/JPEG，最多 10 MiB、2,000 萬像素。', timeout: '已停止自動更新；可重新讀取同一查核，無須再次上傳。', inconclusive: '無法辨識核發來源，請勿猜測帳號。', matched: '找到符合條件的核發紀錄', account: '帳號詳情', issued: '核發時間', status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失敗，未釋出核發來源。', expired: '查核與截圖已到期，請重新上傳。'}},
  'zh-Hans': {title: '文件来源查核', version: '版本与语系', revision: '修订', issuance: '核发版本', choose: '选择核发版本', page: 'PDF 页码', file: '截图', reason: '查核理由', submit: '开始查核', refresh: '重新读取', loading: '读取可查核版本…', empty: '目前没有可重建的有效核发版本。', hint: 'PNG/JPEG，最多 10 MiB、2,000 万像素；请选择截图所属的原始 PDF 页码。', notice: '核发记录只能证明文件曾核发至该账号，不能单独证明账号本人外流。', error: '查核暂时无法读取或建立，请确认权限后重试。', invalidImage: '请选择可解码的 PNG/JPEG，最多 10 MiB、2,000 万像素。', timeout: '已停止自动更新；可重新读取同一查核，无须再次上传。', inconclusive: '无法辨识核发来源，请勿猜测账号。', matched: '找到符合条件的核发记录', account: '账号详情', issued: '核发时间', status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失败，未释出核发来源。', expired: '查核与截图已到期，请重新上传。'}},
  en: {title: 'Document issuance investigation', version: 'Version and language', revision: 'Revision', issuance: 'Issuance version', choose: 'Choose an issuance version', page: 'PDF page number', file: 'Screenshot', reason: 'Investigation reason', submit: 'Start investigation', refresh: 'Refresh investigation', loading: 'Loading eligible versions…', empty: 'No eligible reconstructable issuance versions.', hint: 'PNG/JPEG, up to 10 MiB and 20 million pixels. Select the original PDF page shown in the screenshot.', notice: 'An issuance record shows a document was issued to an account. It does not prove that the account holder shared it.', error: 'The investigation could not be created or read. Check permission and retry.', invalidImage: 'Choose a decodable PNG/JPEG, up to 10 MiB and 20 million pixels.', timeout: 'Automatic updates stopped. Refresh this investigation without uploading again.', inconclusive: 'The issuance source could not be identified. Do not infer an account.', matched: 'An eligible issuance record matched', account: 'Account details', issued: 'Issued at', status: {queued: 'Queued', running: 'Investigating', completed: 'Investigation completed', failed: 'Investigation failed. No issuance source was released.', expired: 'The investigation and screenshot expired. Upload again.'}},
}

export function BulletinWatermarkLookup({issueId}: {issueId: string}) {
  const {profile} = useAuth()
  if (!hasPermission(profile, 'bulletin:trace')) return null
  return <InvestigationForm key={`${issueId}:${profile?.id}:${profile?.permissions?.join(',')}`} issueId={issueId}/>
}

function InvestigationForm({issueId}: {issueId: string}) {
  const {cmsApi, profile} = useAuth()
  const {locale} = useLocale()
  const copy = labels[locale]
  const [versions, setVersions] = useState<BulletinWatermarkVersion[]>([])
  const [loading, setLoading] = useState(true)
  const [versionKey, setVersionKey] = useState('')
  const [page, setPage] = useState('1')
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [checking, setChecking] = useState(false)
  const [creating, setCreating] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [job, setJob] = useState<BulletinWatermarkInvestigation | null>(null)
  const [pollRevision, setPollRevision] = useState(0)
  const [error, setError] = useState<'' | 'error' | 'invalidImage' | 'timeout'>('')
  const request = useRef<AbortController | null>(null)
  const stopPolling = useRef<(() => void) | null>(null)
  const retryKey = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const selected = versionKey === '' ? undefined : versions[Number(versionKey)]
  const reasonLength = Array.from(reason.trim()).length
  const busy = checking || creating || tracking
  const pageNumber = Number(page)
  const valid = Boolean(selected && Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= selected.pageCount && reasonLength >= 10 && reasonLength <= 300 && file)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setVersions([]); setVersionKey(''); setJobId(null); setJob(null); setReason(''); setFile(null); setError('')
    if (fileInput.current) fileInput.current.value = ''
    void cmsApi.listBulletinWatermarkVersions(issueId, controller.signal).then(values => {
      if (!controller.signal.aborted) {setVersions(values); setVersionKey(values.length === 1 ? '0' : '')}
    }).catch(() => {if (!controller.signal.aborted) setError('error')}).finally(() => {if (!controller.signal.aborted) setLoading(false)})
    return () => {controller.abort(); request.current?.abort(); stopPolling.current?.()}
  }, [cmsApi, issueId])

  useEffect(() => {
    if (!jobId) return
    setTracking(true); setError('')
    const stop = startBoundedPolling({
      poll: async signal => {
        const value = await cmsApi.getBulletinWatermarkInvestigation(jobId, signal)
        if (signal.aborted) return false
        setJob(value)
        const active = value.status === 'queued' || value.status === 'running'
        if (!active) setTracking(false)
        return active
      },
      onError: () => {setJob(null); setError('error'); setTracking(false); stopPolling.current?.()},
      onTimeout: () => {setError('timeout'); setTracking(false)},
    })
    stopPolling.current = stop
    return stop
  }, [cmsApi, jobId, pollRevision])

  function clearResult() {
    stopPolling.current?.(); setJobId(null); setJob(null); setError(''); setTracking(false); retryKey.current = null
  }

  async function selectFile(candidate?: File) {
    clearResult(); request.current?.abort(); setFile(null)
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
    const {pageCount, ...scope} = selected
    if (pageNumber > pageCount) return
    request.current?.abort(); const controller = new AbortController(); request.current = controller
    setCreating(true); setJob(null); setError('')
    retryKey.current ??= crypto.randomUUID()
    try {
      const value = await cmsApi.createBulletinWatermarkInvestigation({scope, page: pageNumber, reason: reason.trim()}, file, retryKey.current, controller.signal)
      if (!controller.signal.aborted) {setJobId(value.id); retryKey.current = null}
    } catch {if (!controller.signal.aborted) setError('error')}
    finally {if (request.current === controller) setCreating(false)}
  }

  const receipt = job?.status === 'completed' && job.result === 'matched' ? job.receipt : undefined
  return <section className="bulletin-editor-section page-stack" aria-label={copy.title}>
    <h2>{copy.title}</h2><p>{copy.notice}</p>
    {loading ? <p role="status">{copy.loading}</p> : !versions.length ? <p>{copy.empty}</p> : null}
    <form onSubmit={event => void submit(event)} className="page-stack">
      <Select label={copy.version} placeholder={copy.choose} isDisabled={busy || !versions.length} selectedKey={versionKey} items={versions.map((value, index) => ({id: String(index), label: `${value.locale} · ${copy.revision} ${value.revision} · ${copy.issuance} ${index + 1}`}))} onSelectionChange={key => {setVersionKey(key); setPage('1'); clearResult()}}/>
      <TextField isDisabled={busy} value={page} onChange={value => {setPage(value); clearResult()}} isRequired><Label>{copy.page}</Label><Input type="number" min={1} max={selected?.pageCount ?? 60} step={1}/></TextField>
      <TextField isDisabled={busy} value={reason} onChange={value => {setReason(value); clearResult()}} isRequired><Label>{copy.reason}</Label><Input maxLength={600} autoComplete="off"/></TextField>
      <label className="cms-file-field"><span>{copy.file}</span><input ref={fileInput} aria-label={copy.file} type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event => void selectFile(event.target.files?.[0])}/><span className="cms-file-picker">{file?.name ?? copy.file}</span></label>
      <p>{copy.hint}</p><Button type="submit" isDisabled={busy || !valid}>{copy.submit}</Button>
    </form>
    {error ? <p role="alert">{copy[error]}</p> : null}
    {jobId && !tracking && error ? <Button onPress={() => setPollRevision(value => value + 1)}>{copy.refresh}</Button> : null}
    {tracking && !job ? <p role="status">{copy.status.queued}</p> : null}
    {job ? <div role="status" className="page-stack"><p>{copy.status[job.status]}</p>
      {job.status === 'completed' && job.result === 'inconclusive' ? <p>{copy.inconclusive}</p> : null}
      {receipt ? <><p>{copy.matched}</p><code>{receipt.userId}</code><p>{receipt.locale} · {copy.revision} {receipt.revision}</p><p>{copy.issued}: {new Date(receipt.issuedAt).toLocaleString(locale)}</p>{hasPermission(profile, 'users:read') ? <a href={`/users/${encodeURIComponent(receipt.userId)}`}>{copy.account}</a> : null}</> : null}
    </div> : null}
  </section>
}
