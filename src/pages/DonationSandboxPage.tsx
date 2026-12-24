import {createSandboxDonationClient, DonationApiError, safeHostedCheckoutUrl, type DonationOrder, type DonationRequeryStatus} from '@hallelujahhomechurch/donation-client'
import {DonationForm, type DonationFormLabels} from '@hallelujahhomechurch/donation-ui'
import {holdReleaseRefresh} from '../lib/release-refresh'
import {useReleaseHold} from '../lib/use-release-hold'
import {Button, Input, Label, TextField} from '@hallelujahhomechurch/ui'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {Navigate, useLocation, useSearchParams} from 'react-router-dom'
import {useAuth} from '../auth/auth-context'
import {readRuntimeConfig} from '../auth/runtime-config'
import {hasPermission} from '../lib/access-control'
import {useLocale} from '../preferences/locale-context'
import {ForbiddenPage} from './ForbiddenPage'

const bankOrigin = 'https://sandbox.sinopac.com'
const copy = {
  'zh-Hant': {
    title: '奉獻付款 Sandbox', banner: '僅供銀行 Sandbox 測試。請勿使用真實信用卡；不會開立正式收據。',
    disabled: 'Sandbox 尚未啟用。', pending: '銀行返回已收到，正在等待驗證。', unknown: '尚未驗證付款結果',
    recovery: '原付款 ID', recover: '查詢原付款', refresh: '重新查詢', bank: '前往銀行測試付款',
    expired: '返回識別已失效或無法使用。請使用原付款 ID 查詢。', generic: '無法確認付款。請稍後查詢原付款。',
    forbidden: '沒有付款測試權限。', login: '登入已失效。請重新登入後查詢原付款。', stopped: '自動查詢已停止。請稍後重新查詢原付款。',
    receipt: '正式收據與報稅尚未啟用。', authorization: '信用卡授權', capture: '請款', settlement: '銀行入帳',
    success: '已驗證成功', failed: '已驗證失敗', unverified: '尚未確認', state: '付款建立狀態',
    unsafe: '銀行付款連結無法使用。請查詢原付款。', amount: '金額',
    queryCheck: '檢查背景查詢', queryRetry: '重新排入銀行查詢', queryQueued: '已排入原訂單查詢；尚未確認付款。', queryClosed: '目前不可人工重排查詢；仍在處理、已完成，或需要維護者確認。',
  },
  en: {
    title: 'Donation payment sandbox', banner: 'Bank Sandbox testing only. Do not use a real credit card. No official receipt is issued.',
    disabled: 'Sandbox is not enabled.', pending: 'Bank return received. Verification is pending.', unknown: 'Payment result is not verified',
    recovery: 'Original order ID', recover: 'Recover original order', refresh: 'Refresh status', bank: 'Continue to bank test payment',
    expired: 'Return reference expired or unavailable. Recover using the original order ID.', generic: 'Payment could not be confirmed. Query the original order later.',
    forbidden: 'Payment test permission is required.', login: 'Your session expired. Sign in again to query the original order.', stopped: 'Automatic queries stopped. Query the original order later.',
    receipt: 'Official receipts and tax reporting are not enabled.', authorization: 'Card authorization', capture: 'Capture', settlement: 'Bank settlement',
    success: 'Verified success', failed: 'Verified failure', unverified: 'Not confirmed', state: 'Checkout creation state',
    unsafe: 'Bank checkout link is unavailable. Query the original order.', amount: 'Amount',
    queryCheck: 'Check background query', queryRetry: 'Queue another bank query', queryQueued: 'Original-order query queued; payment is not confirmed.', queryClosed: 'Manual retry is unavailable: processing, completed, or requires maintainer review.',
  },
}
type Copy = typeof copy.en
const englishForm: DonationFormLabels = {
  amount: 'Amount (TWD)', create: 'Create payment', retry: 'Retry same payment', created: 'Payment created',
  invalid: 'Enter TWD 0.01–9,999,999.99 with at most two decimal places.',
  unavailable: 'Bank service is unavailable. Retry the same payment; do not create another.',
  error: 'Payment is not confirmed. Retry the same payment; the amount is locked.',
  forbidden: 'Payment test permission is required.', login: 'Your session expired. Sign in again to query the original payment.',
  conflict: 'The payment identity does not match its amount. Query the original payment.',
  blocked: 'Original payment retry metadata expired or is unavailable. Ask a maintainer to recover it; do not create another payment.',
  storage: 'Original payment retry metadata could not be stored. Restore browser storage and retry.',
}

export function DonationSandboxPage({enabled = readRuntimeConfig().donationSandboxEnabled === true}: {enabled?: boolean}) {
  const {profile} = useAuth()
  const {locale} = useLocale()
  const location = useLocation()
  const labels = locale === 'zh-Hant' ? copy['zh-Hant'] : copy.en
  if (!enabled) return <section className="page-stack"><h1>{labels.title}</h1><p>{labels.disabled}</p></section>
  if (!profile) return <Navigate to="/login" replace state={{from: location}} />
  if (!hasPermission(profile, 'donations:sandbox:test')) return <ForbiddenPage />
  return <SandboxWorkspace key={profile.id} userId={profile.id} labels={labels} formLabels={locale === 'zh-Hant' ? undefined : englishForm} />
}

function SandboxWorkspace({userId, labels, formLabels}: {userId: string; labels: Copy; formLabels?: DonationFormLabels}) {
  const {getAccessToken, refreshAccessToken} = useAuth()
  const [params] = useSearchParams()
  const location = useLocation()
  const isReturn = location.pathname.endsWith('/result')
  const reference = params.get('ref') ?? ''
  const storageKey = `hhc:donation:sandbox:order:${userId}`
  const intentStorageKey = `hhc:donation:sandbox:intent:${userId}`
  const [order, setOrder] = useState<DonationOrder>()
  const [orderId, setOrderId] = useState(() => {try {return sessionStorage.getItem(storageKey) ?? ''} catch {return ''}})
  const [recoveryId, setRecoveryId] = useState(orderId)
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(isReturn)
  const [stopped, setStopped] = useState(false)
  const [queryRevision, setQueryRevision] = useState(0)
  const [recoverOriginal, setRecoverOriginal] = useState(false)
  const client = useMemo(() => createSandboxDonationClient({getAccessToken: async () => getAccessToken(), refreshAfterUnauthorized: refreshAccessToken}), [getAccessToken, refreshAccessToken])
  const acceptOrder = useCallback((value: DonationOrder, correlatedCreate = false) => {
    if (value.environment !== 'sandbox' || value.currency !== 'TWD') throw new DonationApiError(502, 'invalid_response')
    setOrder(value)
    setOrderId(value.id)
    setRecoveryId(value.id)
    setPending(false)
    try {
      if (correlatedCreate) sessionStorage.removeItem(intentStorageKey)
      else if (sessionStorage.getItem(intentStorageKey) !== null) sessionStorage.setItem(intentStorageKey, JSON.stringify({blocked: true}))
      sessionStorage.setItem(storageKey, value.id)
    } catch { /* Recovery remains available by ID when browser storage is disabled. */ }
  }, [intentStorageKey, storageKey])

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    setStopped(false)
    setError(undefined)
    async function query() {
      try {
        const value = isReturn && !recoverOriginal ? await client.resolveReturn(reference, controller.signal) : orderId ? await client.getOrder(orderId, controller.signal) : null
        if (controller.signal.aborted || !value) return
        attempts++
        if ('state' in value) setPending(true)
        else acceptOrder(value)
        const unresolved = 'state' in value || value.outcomes.length === 0 && (value.creation_state === 'reserved' || value.creation_state === 'create_unknown' || isReturn)
        if (unresolved && attempts < 60) timer = setTimeout(() => void query(), 5000)
        else if (unresolved) setStopped(true)
      } catch (failure) {
        if (controller.signal.aborted) return
        setPending(false)
        setOrder(undefined)
        setError(failure instanceof DonationApiError ? failure.status === 404 || failure.status === 400 ? labels.expired : failure.status === 403 ? labels.forbidden : failure.status === 401 ? labels.login : labels.generic : labels.generic)
      }
    }
    if (orderId || isReturn) void query()
    return () => {controller.abort(); clearTimeout(timer)}
  }, [acceptOrder, client, isReturn, labels, orderId, queryRevision, recoverOriginal, reference])

  const checkout = order?.creation_state === 'checkout_ready' ? safeHostedCheckoutUrl(order.checkout_url, bankOrigin) : null
  useReleaseHold(pending && !stopped || Boolean(checkout && !order?.outcomes.length))
  const createTransport = useMemo(() => ({...client, async createCheckout(...args: Parameters<typeof client.createCheckout>) {
    const release = holdReleaseRefresh()
    try { return await client.createCheckout(...args) } finally { release() }
  }}), [client])
  return <section className="page-stack">
    <header className="page-header"><h1>{labels.title}</h1></header>
    <div className="notice" role="note">{labels.banner}</div>
    {error ? <p role="alert">{error}</p> : null}
    {pending ? <p role="status">{labels.pending}</p> : null}
    {stopped ? <p role="status">{labels.stopped}</p> : null}
    {!isReturn && !orderId ? <DonationForm transport={createTransport} onOrder={(value) => acceptOrder(value, true)} labels={formLabels} intentStorageKey={intentStorageKey} /> : null}
    {order ? <div className="panel page-stack">
      <p>{order.id}</p><p>{labels.amount}: {new Intl.NumberFormat(undefined, {style: 'currency', currency: 'TWD', minimumFractionDigits: 2}).format(order.amount_minor / 100)}</p>
      <p>{labels.state}: {order.creation_state}</p>
      {order.outcomes.length === 0 ? <p>{labels.unknown}</p> : null}
      {(['authorization', 'capture', 'settlement'] as const).map((kind) => {
        const outcome = order.outcomes.find((value) => value.kind === kind)
        return <p key={kind}>{labels[kind]}：{outcome ? outcome.success ? labels.success : labels.failed : labels.unverified}</p>
      })}
      {checkout && order.outcomes.length === 0 ? <a className="text-link" href={checkout} rel="noreferrer">{labels.bank}</a> : null}
      {order.checkout_url && !checkout ? <p role="alert">{labels.unsafe}</p> : null}
      <RequeryControl key={order.id} client={client} orderId={order.id} labels={labels} />
    </div> : null}
    {isReturn || orderId ? <Button onPress={() => setQueryRevision((value) => value + 1)}>{labels.refresh}</Button> : null}
    <form className="page-stack" onSubmit={(event) => {event.preventDefault(); setOrder(undefined); setPending(false); setRecoverOriginal(true); setOrderId(recoveryId.trim()); setQueryRevision((value) => value + 1)}}>
      <TextField value={recoveryId} onChange={setRecoveryId}><Label>{labels.recovery}</Label><Input autoComplete="off" /></TextField>
      <Button type="submit" variant="secondary" isDisabled={!recoveryId.trim()}>{labels.recover}</Button>
    </form>
    <p>{labels.receipt}</p>
  </section>
}

function RequeryControl({client,orderId,labels}:{client:ReturnType<typeof createSandboxDonationClient>;orderId:string;labels:Copy}) {
  const [status,setStatus]=useState<DonationRequeryStatus>()
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const running=useRef(false)
  const controller=useRef<AbortController | null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  async function run(retry:boolean) {
    if(running.current) return
    running.current=true;setBusy(true);setMessage('')
    const active=new AbortController();controller.current=active
    try {
      if(retry && status?.can_retry) {
        await client.retryReconciliation(orderId,status.retry_version,active.signal)
        if(!active.signal.aborted) {setStatus(undefined);setMessage(labels.queryQueued)}
      } else {
        const result=await client.getReconciliation(orderId,active.signal)
        if(!active.signal.aborted) {setStatus(result);if(!result.can_retry)setMessage(labels.queryClosed)}
      }
    } catch {
      if(!active.signal.aborted) {setStatus(undefined);setMessage(labels.generic)}
    } finally {running.current=false;if(!active.signal.aborted)setBusy(false)}
  }
  return <div>
    <Button variant="secondary" isDisabled={busy} onPress={()=>void run(false)}>{labels.queryCheck}</Button>
    {status?.can_retry ? <Button isDisabled={busy} onPress={()=>void run(true)}>{labels.queryRetry}</Button> : null}
    {message ? <p role="status">{message}</p> : null}
  </div>
}
