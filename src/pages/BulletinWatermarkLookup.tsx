import {Button, Select} from '@hallelujahhomechurch/ui'
import {useEffect, useRef, useState} from 'react'
import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import type {BulletinWatermarkInvestigation, BulletinWatermarkVersion} from '../lib/cms-api'
import {startBoundedPolling} from '../lib/bounded-polling'
import {useLocale} from '../preferences/locale-context'

const labels = {
  'zh-Hant': {title: '文件來源查核', version: '版本與語系', revision: '修訂', issuance: '核發版本', choose: '選擇核發版本', file: '截圖', submit: '開始查核', refresh: '重新讀取', loading: '讀取可查核版本…', hint: 'PNG/JPEG，最多 10 MiB、2,000 萬像素；系統會自動比對頁面。', error: '查核暫時無法讀取或建立，請確認權限後重試。', invalidImage: '請選擇可解碼的 PNG/JPEG，最多 10 MiB、2,000 萬像素。', timeout: '已停止自動更新；可重新讀取同一查核，無須再次上傳。', inconclusive: '無法辨識核發來源，請勿猜測帳號。', matched: '找到符合條件的核發紀錄', account: '帳號詳情', issued: '核發時間', status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失敗，未釋出核發來源。', expired: '查核與截圖已到期，請重新上傳。'}},
  'zh-Hans': {title: '文件来源查核', version: '版本与语系', revision: '修订', issuance: '核发版本', choose: '选择核发版本', file: '截图', submit: '开始查核', refresh: '重新读取', loading: '读取可查核版本…', hint: 'PNG/JPEG，最多 10 MiB、2,000 万像素；系统会自动比对页面。', error: '查核暂时无法读取或建立，请确认权限后重试。', invalidImage: '请选择可解码的 PNG/JPEG，最多 10 MiB、2,000 万像素。', timeout: '已停止自动更新；可重新读取同一查核，无须再次上传。', inconclusive: '无法辨识核发来源，请勿猜测账号。', matched: '找到符合条件的核发记录', account: '账号详情', issued: '核发时间', status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失败，未释出核发来源。', expired: '查核与截图已到期，请重新上传。'}},
  en: {title: 'Document issuance investigation', version: 'Version and language', revision: 'Revision', issuance: 'Issuance version', choose: 'Choose an issuance version', file: 'Screenshot', submit: 'Start investigation', refresh: 'Refresh investigation', loading: 'Loading eligible versions…', hint: 'PNG/JPEG, up to 10 MiB and 20 million pixels. The system matches the page automatically.', error: 'The investigation could not be created or read. Check permission and retry.', invalidImage: 'Choose a decodable PNG/JPEG, up to 10 MiB and 20 million pixels.', timeout: 'Automatic updates stopped. Refresh this investigation without uploading again.', inconclusive: 'The issuance source could not be identified. Do not infer an account.', matched: 'An eligible issuance record matched', account: 'Account details', issued: 'Issued at', status: {queued: 'Queued', running: 'Investigating', completed: 'Investigation completed', failed: 'Investigation failed. No issuance source was released.', expired: 'The investigation and screenshot expired. Upload again.'}},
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
  const busy = checking || creating || tracking
  const valid = Boolean(selected && file)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setVersions([]); setVersionKey(''); setJobId(null); setJob(null); setFile(null); setError('')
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
    const scope = {issueId: selected.issueId, locale: selected.locale, revision: selected.revision, sourceAssetId: selected.sourceAssetId, sourceSha256: selected.sourceSha256, rendererVersion: selected.rendererVersion, modelSha256: selected.modelSha256}
    request.current?.abort(); const controller = new AbortController(); request.current = controller
    setCreating(true); setJob(null); setError('')
    retryKey.current ??= crypto.randomUUID()
    try {
      const value = await cmsApi.createBulletinWatermarkInvestigation({scope}, file, retryKey.current, controller.signal)
      if (!controller.signal.aborted) {setJobId(value.id); retryKey.current = null}
    } catch {if (!controller.signal.aborted) setError('error')}
    finally {if (request.current === controller) setCreating(false)}
  }

  const receipt = job?.status === 'completed' && job.result === 'matched' ? job.receipt : undefined
  return <section className="bulletin-editor-section page-stack" aria-label={copy.title}>
    <h2>{copy.title}</h2>
    {loading ? <p role="status">{copy.loading}</p> : null}
    <form onSubmit={event => void submit(event)} className="page-stack">
      <Select label={copy.version} placeholder={copy.choose} isDisabled={busy || !versions.length} selectedKey={versionKey} items={versions.map((value, index) => ({id: String(index), label: `${value.locale} · ${copy.revision} ${value.revision} · ${copy.issuance} ${index + 1}`}))} onSelectionChange={key => {setVersionKey(key); clearResult()}}/>
      <label className="cms-file-field"><span>{copy.file}</span><input ref={fileInput} aria-label={copy.file} type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event => void selectFile(event.target.files?.[0])}/><span className="cms-file-picker">{file?.name ?? copy.file}</span></label>
      <p>{copy.hint}</p><div className="bulletin-investigation-actions"><Button type="submit" isDisabled={busy || !valid}>{copy.submit}</Button></div>
    </form>
    {error ? <p role="alert">{copy[error]}</p> : null}
    {jobId && !tracking && error ? <div className="bulletin-investigation-actions"><Button onPress={() => setPollRevision(value => value + 1)}>{copy.refresh}</Button></div> : null}
    {tracking && !job ? <p role="status">{copy.status.queued}</p> : null}
    {job ? <div role="status" className="page-stack"><p>{copy.status[job.status]}</p>
      {job.status === 'completed' && job.result === 'inconclusive' ? <p>{copy.inconclusive}</p> : null}
      {receipt ? <><p>{copy.matched}</p><code>{receipt.userId}</code><p>{receipt.locale} · {copy.revision} {receipt.revision}</p><p>{copy.issued}: {new Date(receipt.issuedAt).toLocaleString(locale)}</p>{hasPermission(profile, 'users:read') ? <a href={`/users/${encodeURIComponent(receipt.userId)}`}>{copy.account}</a> : null}</> : null}
    </div> : null}
  </section>
}
