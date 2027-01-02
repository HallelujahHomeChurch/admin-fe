import {permissionTimeout} from './office-summary'
import { StatusBadge } from '../../components/StatusBadge'
import { OperationsSearch } from './OperationsSearch'
import { useStaffCopy } from '../../preferences/staff-copy'
import { useSettingsRequest } from './settings-busy'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import type { RegistrationManagers, RegistrationWindowSummary } from '@hallelujahhomechurch/operations-client'
import type { AdminUserSummary } from '../../lib/api'
import { useAuth } from '../../auth/auth-context'
import { AdminSectionCard } from '../../components/patterns'
import type { WindowProps } from './RegistrationWindows'
import { useDeskAccess } from './useOfficeAccess'
import { readScopes, sameAccess, type Scope } from './fees/ledger'
import { registrationId } from './registration-receipts'

function identify(user: AdminUserSummary) {
  return [user.last_name, user.first_name].join('') + ' ' + (user.nickname ?? '') + ' · ' + user.email
}

type Props={discard:(hidden:boolean)=>void;api:WindowProps['api']} & (
  {event:RegistrationWindowSummary; feeScope?:never} | {event?:never; feeScope:Scope}
)
export function WindowManagers({ api, event, feeScope, discard }:Props) {
  const tr = useStaffCopy()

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
  const { eventId, eventVersion, authorityId, title } = event??feeScope
  const access = useDeskAccess(api, open || busy ? event : undefined, discard)
  useEffect(() => () => active.current?.abort(), [])
  if (feeScope && (!registrationId(authorityId) || feeScope.assignmentId)) return null
  function close() {
    active.current?.abort()
    toggle(false); setData(undefined); show([]); search(''); choose(undefined); setDirectory([]); notify(''); working(false)
  }
  async function run(action:'list'|'search'|'update') {
    if (busy || !authorityId || document.hidden ||
        feeScope && (action==='search' || action==='update'&&confirm?.action!=='remove')) return
    const controller = new AbortController()
    active.current = controller
    const {signal} = controller
    working(true); notify(''); show([])
    try {
      if(action==='search'){
        const result=await account.listUsers({search:keyword.trim(),perPage:10,signal})
        signal.throwIfAborted()
        show(result.users.filter(u=>u.is_active && registrationId(u.id)))
        if(!result.users.length) notify(tr("找不到符合的帳號。"))
        return
      }
      const command = action==='update' && confirm && data
        ? {action:confirm.action,revision:data.revision,accountId:confirm.id}
        : {action:'list' as const}
      const next=await api.managers({eventId,eventVersion,authorityId,...command},signal)
      signal.throwIfAborted()
      if(!registrationId(next.revision)||!next.managerIds.every(registrationId) ||
        command.action==='remove' && (next.revision===data?.revision || next.managerIds.includes(command.accountId))) throw Error()
      if (feeScope) {
        const items=await readScopes(api,AbortSignal.any([signal,AbortSignal.timeout(permissionTimeout)]),true)
        if(!items.some(s=>sameAccess(feeScope,s) && Date.parse(s.expiresAt)===Date.parse(feeScope.expiresAt))) {
          discard(false)
          return
        }
      }
      const profiles=await Promise.all(next.managerIds.map(id=>account.getUser(id,signal).catch(()=>undefined)))
      signal.throwIfAborted()
      setDirectory(profiles.filter(u=>u!==undefined))
      setData(next); toggle(true); choose(undefined); search('')
      if(action==='update') notify(tr("已更新本場管理員。全域管理權仍依帳號角色生效。"))
    } catch {
      if(!signal.aborted){close();notify(tr("無法確認最新管理員，請重新開啟核對。"))}
    } finally { if(!signal.aborted) working(false) }
  }
  return <div className="sentry-block" data-sentry-block="">
    <Button variant="secondary" isDisabled={busy} onPress={()=>open?close():run('list')}>{open?tr("收起管理員"):tr(feeScope?'管理單場權限':'活動設定 · 管理員')}</Button>
    {message && <p role="status">{tr(message)}</p>}
    {open && data && <AdminSectionCard title={title+' ' + tr("· 單場管理員")}>
      <p>{tr(feeScope?'只能查看或移除本場管理員。移除後將立即失去本場作業與費用權限。':'全域管理員已可管理本場。單場指派只適用此活動，收件結束後仍可交接。')}</p>
      {!data.managerIds.length&&<p>{tr('目前沒有單場管理員。')}</p>}
      {confirm ? <>
        <p>{tr("確定{0} {1}？", confirm.action==='add' ? tr("加入") : tr("移除"), confirm.label)}</p>
        <p>{confirm.action==='add'?tr("可審核、移交、查驗及下載全場護照、聯絡資料與特殊需求，並辦理訂票、費用收退及結案。"):tr("立即停止這筆單場權限，保留全域角色與其他場次的權限。")}</p>
        <Button isDisabled={busy} variant="secondary" onPress={()=>feeScope?choose(undefined):access.verify(()=>choose(undefined))}>{tr("取消")}</Button>
        <Button isDisabled={busy} onPress={()=>run('update')}>{tr("確認{0}", confirm.action==='add' ? tr("加入") : tr("移除"))}</Button>
      </> : <>
        {data.managerIds.map(id=>{
          const user=directory.find(u=>u.id===id)
          const label=user?identify(user):id
          return <div className="annual-manager-row" key={id}><span>{label}</span><StatusBadge>{user?.roles.includes('admin')?tr("全域及單場管理員"):tr("單場管理員")}</StatusBadge>
            <Button isDisabled={busy} variant="secondary" onPress={()=>choose({id,label,action:'remove'})}>{tr("移除")}</Button></div>
        })}
        {!feeScope&&<><OperationsSearch label={tr("姓名或電子郵件")} placeholder={tr("姓名或電子郵件")} disabled={busy} value={keyword} onChange={value=>{search(value);show([])}}/>
        <Button isDisabled={busy||!keyword.trim()} onPress={()=>run('search')}>{tr("搜尋帳號")}</Button>
        {users.map(u=><div className="annual-manager-row" key={u.id}><span>{identify(u)}</span>{u.roles.includes('admin')&&<StatusBadge>{tr("全域管理員")}</StatusBadge>}
          {data.managerIds.includes(u.id)?tr("已指派"):<Button isDisabled={busy} onPress={()=>choose({id:u.id,label:identify(u),action:'add'})}>{tr("加入")}</Button>}</div>)}</>}
      </>}
    </AdminSectionCard>}
  </div>
}
