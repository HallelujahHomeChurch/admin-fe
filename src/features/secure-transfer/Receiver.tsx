import { useStaffCopy } from '../../preferences/staff-copy'
import type { passwordStaffTransfers, TransferRow } from '@hallelujahhomechurch/operations-client/secure-transfer'
import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Clock, Copy, LockKeyhole } from 'lucide-react'
import { SentTime, TransferInbox } from './TransferInbox'
import { usePoll } from './poll'

type Api = ReturnType<typeof passwordStaffTransfers>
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
  const tr = useStaffCopy()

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
    if (selected && !data) finish("收件中斷，已清除畫面。")
  },[selected,data,finish])

  return <div className="page-stack">
    {notice && <p role="status">{tr(notice)}</p>}
    {failed && <p role="alert">{tr("收件暫時中斷，將自動重試。若持續失敗，請確認帳號的收件權限。")}</p>}
    {!data && !failed && <p role="status">{tr("讀取收件匣中…")}</p>}
    {data && <TransferInbox rows={data} connected onClaim={id => {
      setNotice('')
      setSelected(data.find(row => row.id === id && row.expiresAt > Date.now()))
    }}/>}
    {data && selected && <OpenMessage api={api} row={selected} pending={data.some(row => row.id === selected.id)} finish={finish}/>}
  </div>
}

const unavailable = '訊息已到期、撤回或由其他同工開啟。'
const uncertain = '無法確認開啟結果，訊息可能已被領取。請先核對清單，必要時請傳送者重送。'

function OpenMessage({api,row,pending,finish}: {
  api:Api
  row:TransferRow
  pending:boolean
  finish:(message?:string,refresh?:boolean)=>void
}) {
  const tr = useStaffCopy()

  const [password,setPassword] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState<{text:string;until:number}>()
  const [now,setNow] = useState(Date.now)
  const request = useRef<AbortController | null>(null)
  const deadline = message?.until ?? row.expiresAt
  const valid = password.trim().length > 0 && Array.from(password).length <= 128

  useLayoutEffect(() => () => request.current?.abort(), [])
  useLayoutEffect(() => {
    // Successful pickup removes the row. A poll can beat the claim response.
    if (!pending && !message && !busy) finish(unavailable)
  },[pending,message,busy,finish])
  useLayoutEffect(() => {
    const timeout = window.setTimeout(() => finish(message ? "顯示時間已結束。" : busy ? uncertain : unavailable,true),
      Math.max(0,deadline-Date.now()))
    const tick = window.setInterval(() => setNow(Date.now()),1000)
    return () => {
      window.clearTimeout(timeout)
      window.clearInterval(tick)
    }
  },[deadline,finish,message,busy])

  async function confirm() {
    if (!valid || request.current || document.hidden || Date.now() >= deadline) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setPassword('')
    setError('')
    try {
      const text = await api.claim(row,password,controller.signal)
      if (controller.signal.aborted || document.hidden) return
      const opened = Date.now()
      if (opened >= deadline) return finish(unavailable,true)
      setNow(opened)
      setMessage({text,until:Math.min(opened + 60000,deadline)})
    } catch (cause) {
      if (controller.signal.aborted || document.hidden) return
      const status = (cause as {status?:number} | null)?.status
      if (status === 422 || status === 429) {
        request.current = null
        setBusy(false)
        setError(status === 422 ? tr("密碼不正確或訊息已無法領取。請先向傳送者確認密碼。") : tr("嘗試次數過多，請稍後再試。"))
      } else if (status === 401 || status === 403) {
        finish(tr("無法確認收件權限，請重新登入或聯絡管理員。"),true)
      } else {
        finish(status === 404 || status === 409 || status === 410 ? unavailable : uncertain,true)
      }
    }
  }
  function close() {
    if (message) finish(tr("訊息已清除。"),true)
    else if (request.current) finish(uncertain,true)
    else finish()
  }
  return <Dialog isOpen title={tr('{0}的訊息',row.name)} onOpenChange={open => { if (!open) close() }} closeLabel={tr("關閉")}>
    <p className="transfer-sent"><SentTime timestamp={row.sentAt}/> {tr('傳送')}</p>
    {message ? <div className="transfer-reader">
      <div className="transfer-heading">
        <strong>{tr("訊息內容")}</strong>
        <span role="timer"><Clock size={16} aria-hidden="true"/>{tr("剩餘")} {Math.max(0,Math.ceil((deadline-now)/1000))} {tr("秒")}</span>
      </div>
      {now < deadline && <MessageText text={message.text} deadline={deadline}/>}
      <div className="transfer-actions"><Button onPress={close}>{tr("關閉並清除")}</Button></div>
    </div> : <form className="transfer-unlock" autoComplete="off" onSubmit={event => { event.preventDefault(); void confirm() }}>
      <p className="transfer-warning"><strong>{tr("這則訊息只能開啟一次")}</strong>{tr("最多顯示 60 秒。到期、離開分頁或關閉視窗時，內容會立即清除。")}</p>
      <label>{tr("解密密碼")}<input className="transfer-input" type="password" autoComplete="off" required
        value={password} disabled={busy} onChange={event => setPassword(event.target.value)}/></label>
      {error && <p role="alert">{tr(error)}</p>}
      {password && !valid && <p role="alert">{tr("請輸入 1 至 128 個字元，不能全是空白。")}</p>}
      <div className="transfer-actions">
        <Button variant="secondary" onPress={close}>{tr("取消")}</Button>
        <Button type="submit" isDisabled={busy || !valid}>{busy ? tr("開啟中…") : tr("確認開啟")}</Button>
      </div>
    </form>}
  </Dialog>
}

function MessageText({text, deadline}: {text:string; deadline:number}) {
  const tr = useStaffCopy()

  const [state,setState] = useState<'idle'|'copying'|'copied'|'failed'>('idle')

  async function copy() {
    if (document.hidden || Date.now() >= deadline || state === 'copying') return
    setState('copying')
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
  }

  return <>
    <div className="transfer-text">
      <div className="transfer-copy">
        <Button variant="ghost" size="sm" aria-busy={state === 'copying'} onPress={() => void copy()}>
          {state === 'copied' ? <Check size={16} aria-hidden="true"/> : <Copy size={16} aria-hidden="true"/>}
          {state === 'copied' ? tr("已複製") : tr("複製")}
        </Button>
      </div>
      <pre className="transfer-message" role="region" aria-label={tr("訊息內容")} tabIndex={0}>{text}</pre>
    </div>
    <p className="transfer-help" role="status">
      <LockKeyhole size={16} aria-hidden="true"/>
      {state === 'failed' ? tr("無法複製，請手動選取文字複製。")
        : state === 'copied' ? tr("已複製。關閉訊息不會清除剪貼簿。")
          : tr("切換分頁或關閉後，畫面上的內容立即清除。")}
    </p>
  </>
}
