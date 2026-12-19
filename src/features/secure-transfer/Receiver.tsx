import type { staffTransfers, TransferRow } from '@hallelujahhomechurch/operations-client/secure-transfer'
import { Button } from '@hallelujahhomechurch/ui'
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AdminSectionCard } from '../../components/patterns'
import { TransferInbox } from './TransferInbox'
import { usePoll } from './poll'

type Api = ReturnType<typeof staffTransfers>
type Packet = Awaited<ReturnType<Api['claim']>>
type Action = {kind:'register'} | {kind:'approve'|'revoke';deviceId:string} | {kind:'claim';row:TransferRow;deviceId:string}
type Pending = {kind:'register'} | {kind:'approve'|'revoke';deviceId:string} | {kind:'claim';deviceId:string;id:string}
type Devices = Awaited<ReturnType<Api['devices']>>

function resume(intent:Pending, {devices,localId,rows}:Devices & {rows:TransferRow[]}):Action | undefined {
  const local = devices.find(device => device.deviceId === localId)
  switch (intent.kind) {
    case 'register': return !local ? {kind:'register'} : undefined
    case 'approve': return local && !local.active && local.deviceId === intent.deviceId ? {kind:'approve',deviceId:intent.deviceId} : undefined
    case 'revoke': return devices.some(device => device.deviceId === intent.deviceId)
      ? {kind:'revoke', deviceId:intent.deviceId} : undefined
    case 'claim': {
      const row = rows.find(item => item.id === intent.id)
      return local?.active && local.deviceId === intent.deviceId && row && row.expiresAt > Date.now()
        ? {kind:'claim',row,deviceId:intent.deviceId} : undefined
    }
  }
}

const verbs = { register:'登記此裝置', approve:'核准此裝置', revoke:'撤銷裝置', claim:'領取' }

export function Receiver({api}: {api:Api}) {
  // SecurePage keys this component by account. Only opaque IDs survive a hidden tab.
  const pending = useRef<Pending | null>(null)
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
  return visible ? <Workspace api={api} pending={pending}/> : null
}

function Workspace({api,pending}: {api:Api;pending:RefObject<Pending | null>}) {
  const [action,setAction] = useState<Action>()
  const [notice,setNotice] = useState('')
  // Reuse the device list only across uninterrupted foreground inbox polls.
  // New sessions, foreground, device actions and failed polls require a new check.
  const known = useRef<Devices | null>(null)
  const read = useCallback(async (signal:AbortSignal, repeat:boolean) => {
    if (action) throw Error()
    if (!repeat || !known.current) {
      const value = await api.devices(signal)
      signal.throwIfAborted()
      known.current = value
    }
    const {devices,localId} = known.current
    const local = devices.find(device => device.deviceId === localId)
    const rows = local?.active ? await api.inbox(signal) : []
    return {devices,localId,local,rows}
  },[api,action])
  const {data,failed,last} = usePoll(read,15000,!action)
  useLayoutEffect(() => {
    if (action || !pending.current || (!data && !failed)) return
    const next = data && resume(pending.current,data)
    if (next) setAction(next)
    else {
      pending.current = null
      setNotice('操作已取消，請確認收件裝置和最新清單。')
    }
  },[action,data,failed,pending])
  function begin(intent:Pending) {
    const next = data && resume(intent,data)
    if (!next) return
    pending.current = intent
    setAction(next)
  }
  const finish = useCallback((message = '') => {
    pending.current = null
    setAction(undefined)
    setNotice(message)
  },[pending])
  if (action) return <Verification api={api} pending={pending} action={action} finish={finish}/>
  return <div className="page-stack">
    {notice && <p role="status">{notice}</p>}
    {last && <p>上次更新 {last.toLocaleTimeString()}</p>}
    {failed && <p role="alert">收件暫時中斷，將自動重試。若持續失敗，請確認裝置是否已撤銷及帳號的收件權限。</p>}
    {!data && !failed && <p role="status">確認收件裝置中…</p>}
    {data && <>
      {data.local?.active && <TransferInbox rows={data.rows} connected onClaim={id => {
        if (data.local) begin({kind:'claim',deviceId:data.local.deviceId,id})
      }}/>}
      <AdminSectionCard title="收件裝置" description="具收件權限的同工可在已核准的裝置查看傳送者姓名。請只在自己的裝置登記。">
        {!data.local && <Button onPress={() => begin({kind:'register'})}>登記此裝置</Button>}
        {data.local && !data.local.active && <Button onPress={() => data.local && begin({kind:'approve',deviceId:data.local.deviceId})}>核准此裝置</Button>}
        {data.devices.map(device => <div key={device.deviceId} className="transfer-device">
          <strong>{device === data.local ? '此裝置' : '其他裝置'} · {device.active ? '已核准' : '待核准'}</strong>
          <span>{new Date(device.createdAt).toLocaleString()} · {device.deviceId.slice(-8)}</span>
          <Button variant="secondary" onPress={() => begin({kind:'revoke', deviceId:device.deviceId})}>撤銷裝置</Button>
        </div>)}
      </AdminSectionCard>

    </>}
  </div>
}

function Verification({api,action,finish,pending}: {api:Api;pending:RefObject<Pending | null>;action:Action;finish:(message?:string)=>void}) {
  const [otp,setOtp] = useState('')
  const [busy,setBusy] = useState(false)
  const [packet,setPacket] = useState<Packet>()
  const request = useRef<AbortController | null>(null)
  const claimed = useRef<Packet | null>(null)
  useLayoutEffect(() => () => {
    request.current?.abort()
    claimed.current?.clear()
  }, [])
  useLayoutEffect(() => {
    if (action.kind !== 'claim' || busy) return
    const timeout = window.setTimeout(() => {
      if (!request.current) finish('訊息已到期，已取消領取。')
    }, Math.max(0,action.row.expiresAt-Date.now()))
    return () => window.clearTimeout(timeout)
  },[action,busy,finish])
  async function confirm() {
    if (!/^\d{6}$/.test(otp) || request.current || document.hidden) return
    pending.current = null
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy(true)
    setOtp('')
    try {
      if (action.kind === 'claim') {
        if (action.row.expiresAt <= Date.now()) throw Error()
        const result = await api.claim(action.row,otp,action.deviceId,signal)
        if (signal.aborted || document.hidden) { result.clear(); return }
        claimed.current = result
        setPacket(result)
        return
      }
      if (action.kind === 'revoke') await api.revoke(action.deviceId,otp,signal)
      else if (action.kind === 'approve') await api.approve(otp,action.deviceId,signal)
      else await api.register(otp,signal)
      if (!signal.aborted) finish(verbs[action.kind]+'完成。')
    } catch {
      if (!signal.aborted) finish(action.kind === 'claim'
        ? '未取得訊息。若已領取、撤回或到期，將無法再次領取。請核對列表與驗證器代碼。'
        : '無法確認裝置操作結果。請先核對裝置狀態，再用新的驗證器代碼操作。')
    }
  }
  if (packet && action.kind === 'claim') return <Viewer packet={packet} row={action.row} finish={finish}/>
  return <AdminSectionCard title={verbs[action.kind]}>
    {action.kind === 'revoke' && <p>確認撤銷末碼 {action.deviceId.slice(-8)} 的裝置？撤銷後無法用它領取舊訊息。</p>}
    {action.kind === 'claim' && <p>領取後無法重開。{action.row.passwordRequired && '請先備妥解密密碼。'}</p>}
    <p>請輸入驗證器目前顯示的六位數，每次操作請使用新代碼。</p>
    <form autoComplete="off" onSubmit={e => { e.preventDefault(); void confirm() }}>
      <label>驗證器代碼<input className="transfer-input" type="password" inputMode="numeric" maxLength={6} autoComplete="off" disabled={busy} value={otp} onChange={e => setOtp(e.target.value)}/></label>
      <div className="transfer-actions">
        <Button variant="secondary" onPress={() => finish(busy ? '操作已中斷，請核對最新狀態。' : '')}>取消</Button>
        <Button type="submit" isDisabled={busy || !/^\d{6}$/.test(otp)}>驗證並{verbs[action.kind]}</Button>
      </div>
    </form>
  </AdminSectionCard>
}

function Viewer({packet,row,finish}: {packet:Packet;row:TransferRow;finish:(message?:string)=>void}) {
  const [text,setText] = useState<string>()
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState(false)
  const [now,setNow] = useState(() => Date.now())
  const active = useRef(false)
  const unlock = useCallback(async (secret?:string) => {
    setBusy(true)
    setPassword('')
    try {
      const value = await packet.open(secret)
      if (active.current && !document.hidden && Date.now() < packet.expiresAt) setText(value)
    } catch {
      if (active.current) setError(true)
    } finally {
      if (active.current) setBusy(false)
    }
  },[packet])
  useLayoutEffect(() => {
    active.current = true
    const timeout = window.setTimeout(() => finish('顯示時間已結束。'), Math.max(0,packet.expiresAt-Date.now()))
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    if (!row.passwordRequired) queueMicrotask(() => { if (active.current && !cancelled) void unlock() })
    let cancelled = false
    return () => {
      cancelled = true
      active.current = false
      window.clearTimeout(timeout)
      window.clearInterval(tick)
    }
  },[packet,finish,row.passwordRequired,unlock])
  return <AdminSectionCard title={row.name+'的訊息'}>
    <p>剩餘 {Math.max(0, Math.ceil((packet.expiresAt-now)/1000))} 秒。切換分頁或關閉後立即清除。</p>
    {now < packet.expiresAt && (text !== undefined
      ? <pre className="transfer-message">{text}</pre>
      : row.passwordRequired ? <form autoComplete="off" onSubmit={e => { e.preventDefault(); if (!busy && password) void unlock(password) }}>
        <label>解密密碼<input className="transfer-input" type="password" autoComplete="off" value={password} disabled={busy} onChange={e => setPassword(e.target.value)}/></label>
        {error && <p role="alert">解密失敗，請確認密碼後重試。</p>}
        <Button type="submit" isDisabled={busy || !password}>解密</Button>
      </form> : <p role="status">{error ? '無法解密，請聯絡傳送者。' : '正在解密…'}</p>)}
    <div className="transfer-actions"><Button variant="secondary" onPress={() => finish('訊息已清除。')}>關閉並清除</Button></div>
  </AdminSectionCard>
}
