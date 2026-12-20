import { WorkspaceReturn } from './NotFoundPage'
import {Button, Input, Label, TextField} from '@hallelujahhomechurch/ui'
import {ArrowLeft, Search} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'
import {Link, useNavigate, useSearchParams} from 'react-router-dom'
import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import {displayAccountName} from '../lib/account-display'
import type {AdminUserDetail} from '../lib/api'
import type {RecordingWatermarkLookup as LookupResult} from '../lib/cms-api'
import {useLocale} from '../preferences/locale-context'

const labels = {
  'zh-Hant': {title:'錄影查核',back:'返回影音專區',recording:'錄影 ID',hint:'由錄影清單進入可自動帶入 ID；影片已刪除時仍可用原 ID 查核。',code:'浮水印碼',lookup:'查核',intro:'輸入同一支影片截圖中的完整 10 碼，不支援模糊比對。',legacy:'舊版八碼沒有可追溯核發紀錄，無法用於此查核。',invalid:'請輸入有效的錄影 ID 與完整 10 碼。',missing:'查無有效核發紀錄。請確認影片與完整碼是否正確。',denied:'無法執行查核，請確認權限或處理限制。',limited:'查核過於頻繁，請一分鐘後重試。',unavailable:'查核暫時無法使用，請稍後重試。',account:'此碼發給的會員帳號',warning:'核發紀錄不等同外流者證明。',issued:'核發時間',expires:'核發紀錄保留至',details:'帳號詳情',identityUnavailable:'目前無法讀取帳號詳細資訊。'},
  'zh-Hans': {title:'录像查核',back:'返回影音专区',recording:'录像 ID',hint:'从录像列表进入可自动填入 ID；视频删除后仍可用原 ID 查核。',code:'水印码',lookup:'查核',intro:'输入同一视频截图中的完整 10 码，不支持模糊比对。',legacy:'旧版八码没有可追溯核发记录，无法用于此查核。',invalid:'请输入有效的录像 ID 与完整 10 码。',missing:'查无有效核发记录。请确认视频与完整码。',denied:'无法查核，请确认权限或处理限制。',limited:'查核过于频繁，请一分钟后重试。',unavailable:'查核暂时无法使用，请稍后重试。',account:'此码发给的会员账号',warning:'核发记录不等同外流者证明。',issued:'核发时间',expires:'核发记录保留至',details:'账号详情',identityUnavailable:'目前无法读取账号详细信息。'},
  en: {title:'Recording investigation',back:'Back to recordings',recording:'Recording ID',hint:'Open from the recordings list to prefill the ID. The original ID also works after a recording is deleted.',code:'Watermark code',lookup:'Look up',intro:'Enter all 10 characters from a screenshot of this recording. No fuzzy matching.',legacy:'Legacy eight-character codes have no traceable issuance receipt.',invalid:'Enter a valid recording ID and all 10 code characters.',missing:'No valid issuance receipt found. Check the recording and full code.',denied:'Lookup denied. Check permissions or processing restrictions.',limited:'Too many lookups. Retry in one minute.',unavailable:'Lookup is temporarily unavailable. Retry later.',account:'Account issued this code',warning:'A record of who received a copy does not prove who shared it.',issued:'Issued',expires:'Receipt retained until',details:'Account details',identityUnavailable:'Account details are currently unavailable.'},
} as const

export function RecordingWatermarkLookup() {
  const {profile} = useAuth()
  const scope = `${profile?.id ?? ''}:${hasPermission(profile,'cms:recordings:investigate')}:${hasPermission(profile,'users:read')}`
  return <ScopedRecordingWatermarkLookup key={scope}/>
}

function ScopedRecordingWatermarkLookup() {
  const {cmsApi, api, profile} = useAuth()
  const {locale} = useLocale(), copy = labels[locale]
  const navigate = useNavigate(), [params] = useSearchParams()
  const [recordingId, setRecordingId] = useState(params.get('recordingId') ?? '')
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [result, setResult] = useState<LookupResult | null>(null)
  const [account, setAccount] = useState<AdminUserDetail | null>(null)
  const controller = useRef<AbortController | null>(null)
  const canLookup = hasPermission(profile,'cms:recordings:investigate'), canReadAccount = hasPermission(profile,'users:read')
  useEffect(() => () => controller.current?.abort(), [])
  function change(setter: (value:string)=>void, value:string) {
    controller.current?.abort();setBusy(false);setResult(null);setAccount(null);setError('');setter(value)
  }
  async function submit() {
    if (!canLookup || busy) return
    setResult(null);setAccount(null);setError('')
    const normalized = code.trim().toUpperCase(), id = recordingId.trim()
    if (/^[0-9A-F]{8}$/.test(normalized)) {setError(copy.legacy);return}
    if (!/^[0-9A-HJKMNP-TV-Z]{5}-?[0-9A-HJKMNP-TV-Z]{5}$/.test(normalized) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {setError(copy.invalid);return}
    controller.current?.abort()
    const request = new AbortController();controller.current = request;setBusy(true)
    try {
      const value = await cmsApi.lookupRecordingWatermark({recordingId:id,code:normalized},request.signal)
      if (request.signal.aborted) return
      setResult(value)
      if (canReadAccount) {
        try {const identity = await api.getUser(value.userId,request.signal);if (!request.signal.aborted) setAccount(identity)} catch { /* Keep only the receipt UUID; never guess a name. */ }
      }
    } catch (reason) {
      if (!request.signal.aborted) {
        const status = reason && typeof reason === 'object' && 'status' in reason ? reason.status : 0
        setError(status===404 ? copy.missing : status===429 ? copy.limited : status===403 ? copy.denied : status===400 ? copy.invalid : copy.unavailable)
      }
    } finally {if (!request.signal.aborted) setBusy(false)}
  }
  if (!canLookup) return <p role="alert">{copy.denied}</p>
  return <section className="page-stack">
    <header className="editor-page-header">{hasPermission(profile, 'cms:recordings:read') ? <Button variant="ghost" onPress={() => navigate('/content/recordings')}><ArrowLeft size={17} aria-hidden="true"/>{copy.back}</Button> : <WorkspaceReturn exclude="/content/recordings/investigations" />}<div className="editor-title-group"><h1>{copy.title}</h1></div></header>
    <form className="bulletin-editor-section" onSubmit={event => {event.preventDefault();void submit()}}>
      <p>{copy.intro}</p>
      <TextField value={recordingId} onChange={value => change(setRecordingId,value)} isRequired><Label>{copy.recording}</Label><Input autoComplete="off" maxLength={36} aria-describedby="recording-id-hint"/></TextField>
      <p id="recording-id-hint" className="muted">{copy.hint}</p>
      <TextField value={code} onChange={value => change(setCode,value)} isRequired><Label>{copy.code}</Label><Input autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} placeholder="XXXXX-XXXXX"/></TextField>
      <div><Button type="submit" isPending={busy}><Search size={17} aria-hidden="true"/>{copy.lookup}</Button></div>
      {error ? <p className="error-notice" role="alert">{error}</p> : null}
    </form>
    {result ? <section className="bulletin-editor-section" role="status" aria-labelledby="recording-lookup-result"><h2 id="recording-lookup-result">{copy.account}</h2>
      {account ? <p><strong>{displayAccountName(account)}</strong></p> : null}
      <p className="recording-lookup-id">{result.userId}</p>
      {canReadAccount && !account && !busy ? <p>{copy.identityUnavailable}</p> : null}
      {canReadAccount && account ? <Link className="table-row-action" to={`/users/${encodeURIComponent(result.userId)}`}>{copy.details}</Link> : null}
      <dl className="recording-summary"><div><dt>{copy.issued}</dt><dd>{new Date(result.issuedAt).toLocaleString(locale)}</dd></div><div><dt>{copy.expires}</dt><dd>{new Date(result.expiresAt).toLocaleString(locale)}</dd></div></dl>
      <p>{copy.warning}</p>
    </section> : null}
  </section>
}
