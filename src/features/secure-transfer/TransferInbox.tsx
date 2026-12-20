import { canReopen, firstOpened } from './retention'
import { Button } from '@hallelujahhomechurch/ui'
import type { TransferRow as Pending } from '@hallelujahhomechurch/operations-client/secure-transfer'
import { useEffect, useState } from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import './inbox.css'

// The list view never needs the ciphertext or a preview.
type Props = {
  rows: readonly Pending[]
  filtered?: boolean
  connected: boolean
  onClaim: (id: string) => void
}

const sentTime = new Intl.DateTimeFormat('zh-TW', {
  month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false,
})

export function SentTime({timestamp}: {timestamp: number}) {
  return <time dateTime={new Date(timestamp).toISOString()}>{sentTime.format(timestamp)}</time>
}

function remaining(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  if (seconds >= 86400) {
    const hours = Math.floor(seconds / 3600) % 24
    return Math.floor(seconds / 86400) + ' 天' + (hours ? ' ' + hours + ' 小時' : '')
  }
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .slice(seconds >= 3600 ? 0 : 1).map(n => String(n).padStart(2,'0')).join(':')
}

// Reconcile by ID so the server controls visibility and deadlines without
// moving an existing claim button when a more urgent message arrives.
function reconcile(rows: readonly Pending[], previous?: Map<string, number>) {
  const updatedAt = Date.now()
  const live = new Set(rows.map(row => row.id))
  const order = new Map<string, number>()
  previous?.forEach((arrival,id) => {
    if (live.has(id)) order.set(id,arrival)
  })
  const additions = rows.filter(row => !order.has(row.id))
    .sort((a,b) => a.expiresAt - b.expiresAt)
  for (const row of additions) order.set(row.id,previous ? updatedAt : 0)
  return {source:rows, order, updatedAt}
}

function PendingList({ rows, onClaim, filtered }: Omit<Props, 'connected'>) {
  const [snapshot,setSnapshot] = useState(() => reconcile(rows))
  if (rows !== snapshot.source) setSnapshot(reconcile(rows,snapshot.order))
  const [tick, setNow] = useState(() => Date.now())
  const now = Math.max(tick,snapshot.updatedAt)
  useEffect(() => {
    if (!rows.length) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [rows.length])
  const byId = new Map(rows.map(row => [row.id,row]))
  const [unopened,setUnopened] = useState(false)
  const active = Array.from(snapshot.order.keys(),id => byId.get(id)).filter((row): row is Pending => !!row && row.expiresAt > now)
  const pending = unopened ? active.filter(row => !firstOpened(row)) : active
  const count = pending.filter(row => snapshot.order.get(row.id) === snapshot.updatedAt).length
  return (
    <AdminSectionCard title={`訊息（${pending.length}）`} flush>
        {filtered === undefined && <div className="transfer-filters" role="group" aria-label="開啟狀態">
          <button type="button" aria-pressed={!unopened} onClick={() => setUnopened(false)}>全部</button>
          <button type="button" aria-pressed={unopened} onClick={() => setUnopened(true)}>尚無開啟紀錄</button>
        </div>}
        <div className="transfer-announcement" aria-live="polite" aria-atomic="true">
          {count > 0 && `收到 ${count} 筆新訊息，已加入清單末端。`}
        </div>
        {!pending.length ? <p className="transfer-empty">{(filtered ?? unopened) ? '目前沒有尚未開啟的訊息。' : '目前沒有訊息。'}</p> :
          <ul className="transfer-inbox">
            {pending.map(row => <li key={row.id}>
              <span><strong>{row.name}</strong><br/><small>#{row.id.slice(0,8).toUpperCase()} · {firstOpened(row) ? '已開啟' : '尚無開啟紀錄'}</small>
                <br/><small>{canReopen(row) ? '期限內可重開' : '限開啟一次'}</small></span>
              <span>傳送時間 <SentTime timestamp={row.sentAt}/>{!!snapshot.order.get(row.id) && <small className="transfer-arrival">{now - (snapshot.order.get(row.id) ?? 0) < 30000 ? "新訊息" : null}</small>}</span>
              <span>剩餘時間 <b data-urgent={row.expiresAt - now <= 180000}>{remaining(row.expiresAt - now)}</b></span>
              <div>
                {/* Keep the sender out of DOM attributes recorded by click telemetry. */}
                <Button variant="secondary" onPress={() => onClaim(row.id)}>
                  <span className="transfer-announcement">開啟{row.name}的訊息</span>
                  <span aria-hidden="true">{firstOpened(row) ? '再次開啟' : '開啟'}</span>
                </Button>
              </div>
            </li>)}
          </ul>}
      </AdminSectionCard>
  )
}

export function TransferInbox({ rows, connected, onClaim, filtered }: Props) {
  return (
    <section className="page-stack">
      <AdminPageHeader title="加密訊息" description="每 15 秒自動更新，每頁最多 50 則。請向傳送者取得密碼，開啟前請確認保留期限。"
        badges={<span role="status">{connected ? '已連線' : '連線中斷，請重新連線後再開啟。'}</span>}/>
      {connected && <PendingList filtered={filtered} rows={rows} onClaim={onClaim}/>}
    </section>
  )
}
