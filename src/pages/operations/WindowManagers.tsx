import { useSettingsRequest } from './settings-busy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { RegistrationManagers, RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { AdminUserSummary } from '../../lib/api'
import { useAuth } from '../../auth/auth-context'
import { AdminSectionCard } from '../../components/patterns'
import type { WindowProps } from './RegistrationWindows'
import { useDeskAccess } from './useOfficeAccess'
import { registrationId } from './registration-receipts'

function identify(user: AdminUserSummary) {
  return [user.last_name, user.first_name].join('') + ' ' + (user.nickname ?? '') + ' · ' + user.email
}

export function WindowManagers({ api, event, discard }: { discard: (hidden: boolean) => void; api: WindowProps['api']; event: RegistrationWindowSummary }) {
  const { api: account } = useAuth()
  const [open, toggle] = useState(false)
  const [data, setData] = useState<RegistrationManagers>()
  const [users, show] = useState<AdminUserSummary[]>([])
  const [directory, setDirectory] = useState<AdminUserSummary[]>([])
  const [keyword, search] = useState('')
  const [confirm, choose] = useState<{ id:string; label:string; action:'add'|'remove' }>()
  const [message, notify] = useState('')
  const [busy, working] = useState(false)
  useSettingsRequest(busy)
  const active = useRef<AbortController | null>(null)
  const { eventId, eventVersion, authorityId } = event
  const access = useDeskAccess(api, open || busy ? event : undefined, discard)
  useEffect(() => () => active.current?.abort(), [])
  function close() {
    active.current?.abort()
    toggle(false); setData(undefined); show([]); search(''); choose(undefined); setDirectory([]); notify(''); working(false)
  }
  async function run(action:'list'|'search'|'update') {
    if (busy || !authorityId || document.hidden) return
    const controller = new AbortController()
    active.current = controller
    const {signal} = controller
    working(true); notify(''); show([])
    try {
      if(action==='search'){
        const result=await account.listUsers({search:keyword.trim(),perPage:10,signal})
        signal.throwIfAborted()
        show(result.users.filter(u=>u.is_active && registrationId(u.id)))
        if(!result.users.length) notify('找不到符合的帳號。')
        return
      }
      const command = action==='update' && confirm && data
        ? {action:confirm.action,revision:data.revision,accountId:confirm.id}
        : {action:'list' as const}
      const next=await api.managers({eventId,eventVersion,authorityId,...command},signal)
      signal.throwIfAborted()
      if(!registrationId(next.revision)||!next.managerIds.every(registrationId)) throw Error()
      const profiles=await Promise.all(next.managerIds.map(id=>account.getUser(id,signal).catch(()=>undefined)))
      signal.throwIfAborted()
      setDirectory(profiles.filter(u=>u!==undefined))
      setData(next); toggle(true); choose(undefined); search('')
      if(action==='update') notify('已更新本場管理員。全域管理權仍依帳號角色生效。')
    } catch {
      if(!signal.aborted){close();notify('無法確認最新管理員，請重新開啟核對。')}
    } finally { if(!signal.aborted) working(false) }
  }
  return <div className="sentry-block" data-sentry-block="">
    <Button variant="secondary" isDisabled={busy} onPress={()=>open?close():run('list')}>{open?'收起管理員':'活動設定 · 管理員'}</Button>
    {message && <p role="status">{message}</p>}
    {open && data && <AdminSectionCard title={event.title+' · 單場管理員'}>
      <p>全域管理員已可管理本場。單場指派只適用此活動，收件結束後仍可交接。</p>
      {confirm ? <>
        <p>確定{confirm.action==='add'?'加入':'移除'} {confirm.label}？</p>
        <p>{confirm.action==='add'?'可審核、移交、查驗及下載全場護照、聯絡資料與特殊需求，並辦理訂票交辦。':'立即停止這筆單場權限，保留全域角色與其他場次的權限。'}</p>
        <Button isDisabled={busy} onPress={()=>run('update')}>確認{confirm.action==='add'?'加入':'移除'}</Button>
        <Button isDisabled={busy} variant="secondary" onPress={()=>access.verify(()=>choose(undefined))}>取消</Button>
      </> : <>
        {data.managerIds.map(id=>{
          const user=directory.find(u=>u.id===id)
          const label=user?identify(user):id
          return <p key={id}>{label} {user?.roles.includes('admin')?'全域及單場管理員':'單場管理員'}
            <Button isDisabled={busy} variant="secondary" onPress={()=>choose({id,label,action:'remove'})}>移除</Button></p>
        })}
        <label className="operations-field">姓名或電子郵件<input autoComplete="off" type="search" disabled={busy} value={keyword} onChange={e=>{search(e.target.value);show([])}}/></label>
        <Button isDisabled={busy||!keyword.trim()} onPress={()=>run('search')}>搜尋帳號</Button>
        {users.map(u=><p key={u.id}>{identify(u)} {u.roles.includes('admin')?'全域管理員':''}
          {data.managerIds.includes(u.id)?'已指派':<Button isDisabled={busy} onPress={()=>choose({id:u.id,label:identify(u),action:'add'})}>加入</Button>}</p>)}
      </>}
    </AdminSectionCard>}
  </div>
}
