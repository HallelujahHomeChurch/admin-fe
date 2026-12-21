import type { InboxQuery, staffMessages } from './display'
import { canReopen } from './retention'
import { useStaffCopy } from '../../preferences/staff-copy'
import type { passwordStaffTransfers, TransferRow } from '@hallelujahhomechurch/operations-client/secure-transfer'
import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Clock, Copy, LockKeyhole, X } from 'lucide-react'
import { SentTime, TransferInbox } from './TransferInbox'
import { usePoll } from './poll'

type Api = ReturnType<typeof passwordStaffTransfers> & Partial<Pick<ReturnType<typeof staffMessages>,'read'|'page'>>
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
  const [query,setQuery] = useState<InboxQuery>({page:0,code:'',unopened:false})
  const focused = useRef<string | undefined>(undefined)
  useLayoutEffect(() => { focused.current = selected?.id },[selected])
  const read = useCallback(async (signal:AbortSignal) => {
    const result = api.page ? await api.page(query,signal) : {rows:await api.inbox(signal),hasMore:false}
    // A row can leave this page after opening or when other messages expire.
    const id = focused.current
    if (api.page && id && !result.rows.some(row => row.id === id)) {
      const check = await api.page({page:0,unopened:false,code:id.slice(0,8).toLowerCase()},signal)
      if (check.rows.some(row => row.id === id)) return {...result,active:id}
    }
    return {...result,active:undefined}
  },[api,query])
  const {data:result,failed} = usePoll(read,15000,true,revision)
  const data = result?.rows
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
    <TransferInbox filtered={api.page ? query.unopened : undefined} searched={!!query.code}
      rows={data ?? []} connected={!!data} loading={!data && !failed} onClaim={id => {
        setNotice('')
        setSelected(data?.find(row => row.id === id && row.expiresAt > Date.now()))
      }}>
      {api.page && <InboxControls query={query} update={setQuery}/>}
    </TransferInbox>
    {api.page && result && (query.page > 0 || result.hasMore) &&
      <InboxPages query={query} update={setQuery} more={result.hasMore}/>}
    {data && selected && <OpenMessage api={api} row={selected} pending={result?.active === selected.id || data.some(row => row.id === selected.id)} finish={finish}/>}
  </div>
}

const unavailable = '訊息已到期、撤回或無法開啟。'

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
    const timeout = window.setTimeout(() => finish(message ? "顯示時間已結束。" : busy ? uncertain : unavailable,true),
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
        setError(status === 422 ? tr("密碼不正確或訊息已無法領取。請先向傳送者確認密碼。") : tr("嘗試次數過多，請稍後再試。"))
      } else if (status === 401 || status === 403) {
        finish(tr("無法確認收件權限，請重新登入或聯絡管理員。"),true)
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
  return <Dialog isOpen title={tr('{0}的訊息',row.name)} onOpenChange={open => { if (!open) close() }} closeLabel={tr("關閉")}>
    <p className="transfer-sent"><SentTime timestamp={row.sentAt}/> {tr('傳送')} · #{row.id.slice(0,8).toUpperCase()}</p>
    {message ? <div className="transfer-reader">
      {error && <p role="status">{tr(error)}</p>}
      <div className="transfer-heading">
        <strong>{tr("訊息內容")}</strong>
        <span role="timer"><Clock size={16} aria-hidden="true"/>{tr("剩餘")} {Math.max(0,Math.ceil((deadline-now)/1000))} {tr("秒")}</span>
      </div>
      {now < deadline && <MessageText text={message.text} deadline={deadline}/>}
      <div className="transfer-actions"><Button onPress={close}>{tr("關閉並清除")}</Button></div>
    </div> : <form className="transfer-unlock" autoComplete="off" onSubmit={event => { event.preventDefault(); void confirm() }}>
      <p className="transfer-warning"><strong>{tr(reusable ? "期限內可用原密碼重複開啟" : "這則訊息只能開啟一次")}</strong>{tr("最多顯示 60 秒。到期、離開分頁或關閉視窗時，內容會立即清除。")}</p>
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

type Controls = {query:InboxQuery;update:(q:InboxQuery)=>void}

function InboxControls({query,update}:Controls) {
  const tr = useStaffCopy()
  const [draft,setDraft] = useState(query.code)
  const code = draft.trim().replace(/^#/,'').toLowerCase()
  const input = useRef<HTMLInputElement>(null)
  const valid = !draft.trim() || /^[0-9a-f]{8}$/.test(code)
  return <div className="transfer-controls">
    <form className="transfer-search" onSubmit={event => {
      event.preventDefault()
      if (valid) update({...query,page:0,code})
    }}>
      <div className="transfer-code">
        <input ref={input} aria-invalid={!valid} aria-describedby={valid ? undefined : 'transfer-code-error'} className="transfer-input" aria-label={tr('訊息短編號')} placeholder={tr('8 碼訊息編號')} autoComplete="off"
          value={draft} onChange={event => setDraft(event.target.value)}/>
        {(draft || query.code) && <Button type="button" variant="ghost" aria-label={tr('清除查詢')} onPress={() => {
          setDraft('')
          if (query.code) update({...query,page:0,code:''})
          input.current?.focus()
        }}><X size={18} aria-hidden/></Button>}
      </div>
      <Button type="submit" isDisabled={!valid}>{tr('查詢')}</Button>
      {!valid && <span id="transfer-code-error">{tr('請輸入 8 碼編號（0–9、A–F）')}</span>}
      {query.code && <span role="status">{tr('查詢')} #{query.code.toUpperCase()}</span>}
    </form>
    <div className="transfer-filters" role="group" aria-label={tr('開啟狀態')}>
      <button type="button" aria-pressed={!query.unopened} onClick={() => update({...query,page:0,unopened:false})}>{tr('全部')}</button>
      <button type="button" aria-pressed={query.unopened} onClick={() => update({...query,page:0,unopened:true})}>{tr('尚無開啟紀錄')}</button>
    </div>
  </div>
}

function InboxPages({query,update,more}:Controls & {more:boolean}) {
  const tr = useStaffCopy()
  return <nav className="transfer-pages" aria-label={tr('訊息分頁')}>
      <Button variant="secondary" isDisabled={!query.page} onPress={() => update({...query,page:query.page-1})}>{tr('上一頁')}</Button>
      <span role="status">{tr('第 {0} 頁',query.page+1)}</span>
      <Button variant="secondary" isDisabled={!more} onPress={() => update({...query,page:query.page+1})}>{tr('下一頁')}</Button>
  </nav>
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
