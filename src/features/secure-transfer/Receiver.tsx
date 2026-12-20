import type { staffMessages } from './display'
import { canReopen } from './retention'
import type { passwordStaffTransfers, TransferRow } from '@hallelujahhomechurch/operations-client/secure-transfer'
import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Clock, LockKeyhole } from 'lucide-react'
import { SentTime, TransferInbox } from './TransferInbox'
import { usePoll } from './poll'

type Api = ReturnType<typeof passwordStaffTransfers> & Partial<Pick<ReturnType<typeof staffMessages>,'read'>>
export function Receiver({api}: {api:Api}) {
  const [visible, setVisible] = useState(() => !document.hidden)
  useLayoutEffect(() => {
    const hide = () => flushSync(() => setVisible(false))
    const show = () => document.hidden ? hide() : setVisible(true)
    document.addEventListener('visibilitychange',show)
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',show)
    return () => {
      document.removeEventListener('visibilitychange',show)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',show)
    }
  }, [])
  return visible ? <Workspace api={api}/> : null
}

function Workspace({api}: {api:Api}) {
  const [selected,setSelected] = useState<TransferRow>()
  const [notice,setNotice] = useState('')
  const [revision,setRevision] = useState(0)
  const {data,failed} = usePoll(api.inbox,15000,true,revision)
  const finish = useCallback((message = '', refresh = false) => {
    setSelected(undefined)
    setNotice(message)
    if (refresh) setRevision(value => value + 1)
  },[])
  useLayoutEffect(() => {
    if (selected && !data) finish('收件中斷，已清除畫面。')
  },[selected,data,finish])

  return <div className="page-stack">
    {notice && <p role="status">{notice}</p>}
    {failed && <p role="alert">收件暫時中斷，將自動重試。若持續失敗，請確認帳號的收件權限。</p>}
    {!data && !failed && <p role="status">讀取收件匣中…</p>}
    {data && <TransferInbox rows={data} connected onClaim={id => {
      setNotice('')
      setSelected(data.find(row => row.id === id && row.expiresAt > Date.now()))
    }}/>}
    {data && selected && <OpenMessage api={api} row={selected} pending={data.some(row => row.id === selected.id)} finish={finish}/>}
  </div>
}

const unavailable = '訊息已到期、撤回或無法開啟。'

function OpenMessage({api,row,pending,finish}: {
  api:Api
  row:TransferRow
  pending:boolean
  finish:(message?:string,refresh?:boolean)=>void
}) {
  const [password,setPassword] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState<{text:string;until:number;report?:()=>Promise<unknown>}>()
  useEffect(() => {
    if (!message?.report) return
    const {report,until} = message
    // Wait for the visible reader to paint. No report on decrypt failure or early close.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (!document.hidden && Date.now() < until && !request.current?.signal.aborted) {
          void report().catch(() => {
            if (!request.current?.signal.aborted) setError('開啟紀錄未能更新，訊息仍可閱讀。')
          })
        }
      })
    })
    return () => cancelAnimationFrame(frame)
  },[message])
  const [now,setNow] = useState(Date.now)
  const request = useRef<AbortController | null>(null)
  const reusable = canReopen(row)
  const uncertain = reusable ? '開啟中斷，請重新輸入密碼。' : '無法確認開啟結果，訊息可能已被領取。請先核對清單，必要時請傳送者重送。'
  const deadline = message?.until ?? row.expiresAt
  const valid = password.trim().length > 0 && Array.from(password).length <= 128

  useLayoutEffect(() => () => request.current?.abort(), [])
  useLayoutEffect(() => {
    // Successful pickup removes the row. A poll can beat the claim response.
    if (!pending && (reusable || (!message && !busy))) finish(unavailable)
  },[pending,message,busy,finish,reusable])
  useLayoutEffect(() => {
    const timeout = window.setTimeout(() => finish(message ? '顯示時間已結束。' : busy ? uncertain : unavailable,true),
      Math.max(0,deadline-Date.now()))
    const tick = window.setInterval(() => setNow(Date.now()),1000)
    return () => {
      window.clearTimeout(timeout)
      window.clearInterval(tick)
    }
  },[deadline,finish,message,busy,uncertain])

  async function confirm() {
    if (!valid || request.current || document.hidden || Date.now() >= deadline) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setPassword('')
    setError('')
    try {
      const result = api.read ? await api.read(row,password,controller.signal)
        : {text:await api.claim(row,password,controller.signal)}
      if (controller.signal.aborted || document.hidden) return
      const opened = Date.now()
      if (opened >= deadline) return finish(unavailable,true)
      setNow(opened)
      setMessage({...result,until:Math.min(opened + 60000,deadline)})
    } catch (cause) {
      if (controller.signal.aborted || document.hidden) return
      const status = (cause as {status?:number} | null)?.status
      if (status === 422 || status === 429) {
        request.current = null
        setBusy(false)
        setError(status === 422 ? '密碼不正確或訊息已無法領取。請先向傳送者確認密碼。' : '嘗試次數過多，請稍後再試。')
      } else if (status === 401 || status === 403) {
        finish('無法確認收件權限，請重新登入或聯絡管理員。',true)
      } else {
        finish(status === 404 || status === 409 || status === 410 ? unavailable : uncertain,true)
      }
    }
  }
  function close() {
    if (message) finish(reusable ? '已清除畫面，期限內可重新開啟。' : '訊息已清除。',true)
    else if (request.current) finish(uncertain,true)
    else finish()
  }
  return <Dialog isOpen title={row.name+'的訊息'} onOpenChange={open => { if (!open) close() }} closeLabel="關閉">
    <p className="transfer-sent"><SentTime timestamp={row.sentAt}/> 傳送 · #{row.id.slice(0,8).toUpperCase()}</p>
    {message ? <div className="transfer-reader">
      {error && <p role="status">{error}</p>}
      <div className="transfer-heading">
        <strong>訊息內容</strong>
        <span role="timer"><Clock size={16} aria-hidden="true"/>剩餘 {Math.max(0,Math.ceil((deadline-now)/1000))} 秒</span>
      </div>
      {now < deadline && <pre className="transfer-message" role="region" aria-label="訊息內容" tabIndex={0}>{message.text}</pre>}
      <p className="transfer-help"><LockKeyhole size={16} aria-hidden="true"/>切換分頁或關閉後，內容立即清除</p>
      <div className="transfer-actions"><Button onPress={close}>關閉並清除</Button></div>
    </div> : <form className="transfer-unlock" autoComplete="off" onSubmit={event => { event.preventDefault(); void confirm() }}>
      <p className="transfer-warning"><strong>{reusable ? '期限內可用原密碼重複開啟' : '這則訊息只能開啟一次'}</strong>最多顯示 60 秒。到期、離開分頁或關閉視窗時，內容會立即清除。</p>
      <label>解密密碼<input className="transfer-input" type="password" autoComplete="off" required
        value={password} disabled={busy} onChange={event => setPassword(event.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
      {password && !valid && <p role="alert">請輸入 1 至 128 個字元，不能全是空白。</p>}
      <div className="transfer-actions">
        <Button variant="secondary" onPress={close}>取消</Button>
        <Button type="submit" isDisabled={busy || !valid}>{busy ? '開啟中…' : '確認開啟'}</Button>
      </div>
    </form>}
  </Dialog>
}
