import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { KeyRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import './inbox.css'

// The list view never needs the ciphertext or a preview.
type Pending = {
  id: string
  name: string
  sentAt: number
  expiresAt: number
  passwordRequired: boolean
}
type Props = {
  rows: readonly Pending[]
  connected: boolean
  onClaim: (id: string) => void
}

function remaining(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .slice(seconds >= 3600 ? 0 : 1).map(n => String(n).padStart(2,'0')).join(':')
}

function Claim({ row, onClaim }: { row: Pending; onClaim: Props['onClaim'] }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog
      trigger={<Button variant="secondary" aria-label={`領取${row.name}的訊息`}>領取</Button>}
      title={`領取${row.name}的訊息？`}
      isOpen={open}
      onOpenChange={setOpen}
      closeLabel="關閉"
    >
      <p>領取後無法再次開啟。內容最多顯示 60 秒，到期或離開畫面會提前清除。</p>
      {row.passwordRequired && <p>請先備妥解密密碼。領取後只能在這個畫面重試。</p>}
      <div className="transfer-actions">
        <Button variant="secondary" onPress={() => setOpen(false)}>取消</Button>
        <Button onPress={() => {
          setOpen(false)
          if (Date.now() < row.expiresAt) onClaim(row.id)
        }}>確認領取</Button>
      </div>
    </Dialog>
  )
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

function PendingList({ rows, onClaim }: Omit<Props, 'connected'>) {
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
  const pending = Array.from(snapshot.order.keys(),id => byId.get(id)).filter((row): row is Pending => !!row && row.expiresAt > now)
  const count = pending.filter(row => snapshot.order.get(row.id) === snapshot.updatedAt).length
  return (
    <AdminSectionCard title={`待領取（${pending.length}）`} flush>
        <div className="transfer-announcement" aria-live="polite" aria-atomic="true">
          {count > 0 && `收到 ${count} 筆新訊息，已加入清單末端。`}
        </div>
        {!pending.length ? <p className="transfer-empty">目前沒有待領取的訊息。</p> :
          <ul className="transfer-inbox">
            {pending.map(row => <li key={row.id}>
              <strong>{row.name}{row.passwordRequired && <KeyRound size={16} aria-label="需要解密密碼"/>}</strong>
              <span>傳送時間 <time dateTime={new Date(row.sentAt).toISOString()}>{new Date(row.sentAt).toLocaleTimeString('zh-TW', { hour12:false, hour:'2-digit', minute:'2-digit' })}</time>{!!snapshot.order.get(row.id) && <small className="transfer-arrival">{now - (snapshot.order.get(row.id) ?? 0) < 30000 ? "新訊息" : null}</small>}</span>
              <span>剩餘時間 <b data-urgent={row.expiresAt - now <= 180000}>{remaining(row.expiresAt - now)}</b></span>
              <div><Claim row={row} onClaim={onClaim}/></div>
            </li>)}
          </ul>}
      </AdminSectionCard>
  )
}

export function TransferInbox({ rows, connected, onClaim }: Props) {
  return (
    <section className="page-stack">
      <AdminPageHeader title="安全傳遞" description="每 15 秒自動更新，新訊息會加在下方。每筆限領一次。"
        badges={<span role="status">{connected ? '已連線' : '連線中斷，請重新連線後再領取。'}</span>}/>
      {connected && <PendingList rows={rows} onClaim={onClaim}/>}
    </section>
  )
}
